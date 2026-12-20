import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, inArray, lt, or, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import QRCode from 'qrcode';
import { WebSocketServer } from 'ws';
import { getDb, getPool, isDatabaseConfigured } from './src/db/index.ts';
import { getMemoryState, schedulePersistMemoryState } from './src/db/memoryStore.ts';
import { attachLiveVoiceWebSocket, issueLiveWsTicket } from './src/lib/server/liveMealAgent.ts';
import {
  impactTotals,
  incidents,
  listings,
  organizations,
  reservations,
  sessions,
  users,
} from './src/db/schema.ts';
import { ensureSeeded } from './src/db/seed.ts';
import type {
  AllergenType,
  AppBootstrapPayload,
  DietType,
  FoodListing,
  ImpactMetrics,
  IncidentLog,
  Language,
  OrganizationRecord,
  PackagingType,
  ParsedFoodDraft,
  Reservation,
  UserProfile,
  UserRole,
} from './src/types/secondserve.ts';
import {
  analyzeConversationalDonorTurn,
  buildLocalAssistantFallback,
  detectMessageLanguage,
  isDonorDonationMessage,
  isLanguageSwitchOnlyCommand,
  searchActiveMealsForAssistant,
  type DonorConversationDraft,
} from './src/utils/assistantHelpers.ts';
import { matchPickupCodeCandidates } from './src/utils/pickupCode.ts';
import {
  buildTotpUri,
  consumeBackupCode,
  generateBackupCodes,
  generateTotpSecret,
  hashPassword,
  isValidAdultDob,
  normalizeIndianPhone,
  sealTotpSecret,
  unsealTotpSecret,
  verifyPassword,
  verifyTotpCode,
} from './src/utils/authCrypto.ts';
import {
  canonicalizeIndicFoodText,
  containsIndicScript,
  inferAllergensForDish,
  parseSurplusFoodLocal,
  sanitizeText,
  sortListingsByUrgency,
} from './src/utils/foodParser.ts';
import { translateListingFallback } from './src/utils/translator.ts';
import {
  NEIGHBORHOOD_DEFAULT_COORDS,
  isValidAvatarUrl,
  isValidCoordPair,
} from './src/utils/geoDirections.ts';
import {
  ARRIVAL_WINDOW_MS,
  CHECK_IN_WINDOW_MS,
  applyAtomicClaim,
  checkReservationTimeouts,
  validateClaimRequest,
} from './src/utils/reservationEngine.ts';
import {
  canUserPerformAction,
  filterVisibleListingsForViewer,
  isAllowedDemoUserId,
  redactListingForViewer,
  redactOrganizationForViewer,
} from './src/utils/rbacGuard.ts';

const PORT = Number(process.env.PORT) || 3000;

const ai = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

const sseClients = new Set<Response>();
const rateBucket = new Map<string, { count: number; resetAt: number }>();

const EDITORIAL_IMAGE_BY_ENTITY: Record<string, string> = {
  'org-kes': '/src/assets/images/dish_veg_thali_1797407680646.jpg',
  'org-thakur': '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
  'org-borivali': '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
  'org-malad-rasoi': '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
  'org-imperial': '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
  'org-bkc': '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
  'org-roti': '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
  'org-annadaan': '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
  'org-pending-ngo': '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
  'lst-kes-thali': '/src/assets/images/dish_veg_thali_1797407680646.jpg',
  'lst-thakur-poha': '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
  'lst-malad-dal-roti': '/src/assets/images/dish_veg_thali_1797407680646.jpg',
  'lst-malad-egg-bhurji': '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
  'lst-imperial-pulao': '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
  'lst-bkc-biryani': '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
  'lst-borivali-khichdi': '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
};

const VALID_BUNDLED_IMAGES = new Set([
  '/src/assets/images/dish_veg_thali_1797407680646.jpg',
  '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
  '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
  '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
  '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
  '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
]);

function resolveEditorialImage(id: string, currentUrl: string | null | undefined): string | undefined {
  if (currentUrl && VALID_BUNDLED_IMAGES.has(currentUrl)) {
    return currentUrl;
  }
  return EDITORIAL_IMAGE_BY_ENTITY[id] ?? '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg';
}

function resolveEditorialImageForDish(
  dishName: string,
  orgId?: string,
  fallbackUrl?: string
): string {
  const lower = (dishName || '').toLowerCase();
  if (/biryani|chicken|mutton/.test(lower)) return '/src/assets/images/dish_banquet_biryani_1797407681799.jpg';
  if (/pulao|saffron|paneer|makhani/.test(lower)) return '/src/assets/images/dish_saffron_pulao_1797407681362.jpg';
  if (/khichdi|kadhi|dal|rice|jeera/.test(lower)) return '/src/assets/images/dish_moong_khichdi_1797407682618.jpg';
  if (/poha|upma|bhakri|egg|bhurji|omelette|anda/.test(lower)) return '/src/assets/images/dish_kanda_poha_1797407682040.jpg';
  if (/thali|roti|chapati|sabzi|rajma/.test(lower)) return '/src/assets/images/dish_veg_thali_1797407680646.jpg';
  return (
    resolveEditorialImage(orgId || '', fallbackUrl) ||
    '/src/assets/images/dish_veg_thali_1797407680646.jpg'
  );
}

async function ensureCanonicalEnglishBatchFields(
  rawDishName: string,
  rawGateNote: string
): Promise<{ dishName: string; gateNote: string }> {
  const dish = sanitizeText(rawDishName, 100);
  const gate = sanitizeText(rawGateNote, 140);
  if (!containsIndicScript(dish) && !containsIndicScript(gate)) {
    return { dishName: dish, gateNote: gate };
  }

  if (ai) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: 'gemini-4-hydrogen',
          input: `Translate these Indian kitchen meal fields into clean, natural canonical English (dish title & concise pickup counter instruction): ${JSON.stringify({ dishName: dish, gateNote: gate })}`,
          store: false,
          generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                dishName: { type: 'string' },
                gateNote: { type: 'string' },
              },
              required: ['dishName', 'gateNote'],
            },
          },
        }),
        4000,
        'canonicalize_en'
      );
      const parsed = JSON.parse(interaction.output_text?.trim() || '{}') as {
        dishName?: string;
        gateNote?: string;
      };
      if (parsed.dishName && !containsIndicScript(parsed.dishName)) {
        return {
          dishName: sanitizeText(parsed.dishName, 100),
          gateNote: sanitizeText(parsed.gateNote || canonicalizeIndicFoodText(gate), 140),
        };
      }
    } catch {
      // Fall back to deterministic Indic -> English canonicalizer below
    }
  }

  const parsedDish = parseSurplusFoodLocal(dish, gate);
  const cleanGateEn = sanitizeText(canonicalizeIndicFoodText(gate), 140)
    .replace(/[\u0900-\u097F\u0A80-\u0AFF]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    dishName: parsedDish.dishName,
    gateNote: cleanGateEn.length >= 4 ? cleanGateEn : 'Main Kitchen Pickup Counter',
  };
}

function resolveCorridorZone(neighborhood: string): OrganizationRecord['corridorZone'] {
  const n = neighborhood.toLowerCase();
  if (n.includes('borivali')) return 'Borivali';
  if (n.includes('malad') || n.includes('goregaon')) return 'Malad';
  if (n.includes('andheri')) return 'Andheri East';
  if (n.includes('bkc') || n.includes('bandra')) return 'BKC';
  return 'Kandivali';
}

function mapOrganizationRow(row: typeof organizations.$inferSelect): OrganizationRecord {
  const fallbackCoords = NEIGHBORHOOD_DEFAULT_COORDS[row.neighborhood];
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    neighborhood: row.neighborhood,
    corridorZone: row.corridorZone,
    darpanId: row.darpanId ?? undefined,
    hygieneCertId: row.hygieneCertId ?? undefined,
    verificationStatus: row.verificationStatus,
    reliabilityScore: row.reliabilityScore,
    coords3D: row.coords3D,
    geoLat: row.geoLat ?? fallbackCoords?.[0],
    geoLng: row.geoLng ?? fallbackCoords?.[1],
    publicLandmark: row.publicLandmark,
    privateServiceGate: row.privateServiceGate,
    maskedLineCode: row.maskedLineCode,
    imageUrl: resolveEditorialImage(row.id, row.imageUrl),
  };
}

function mapUserRow(row: typeof users.$inferSelect): UserProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    orgId: row.orgId ?? undefined,
    orgName: row.orgName ?? undefined,
    verificationStatus: row.verificationStatus,
    noShowCount: row.noShowCount,
    cooldownUntil: row.cooldownUntil ?? undefined,
    preferredLanguage: row.preferredLanguage,
    phone: row.phone ?? undefined,
    dob: row.dob ?? undefined,
    neighborhood: row.neighborhood ?? undefined,
    geoLat: row.geoLat ?? undefined,
    geoLng: row.geoLng ?? undefined,
    avatarUrl: row.avatarUrl ?? undefined,
    undertakingAcceptedAt: row.undertakingAcceptedAt ?? undefined,
    totpEnabled: Boolean(row.totpEnabled),
  };
}

function stripPasswordHash<
  T extends UserProfile & {
    passwordHash?: string | null;
    totpSecret?: string | null;
    totpPendingSecret?: string | null;
    totpBackupCodes?: string[];
  },
>(u: T): UserProfile {
  const {
    passwordHash: _pwd,
    totpSecret: _totpSec,
    totpPendingSecret: _totpPending,
    totpBackupCodes: _totpBackup,
    ...safe
  } = u;
  return { ...safe, totpEnabled: Boolean(u.totpEnabled) };
}

interface TotpLoginChallenge {
  userId: string;
  expiresAt: number;
  attempts: number;
}

const totpChallenges = new Map<string, TotpLoginChallenge>();
const TOTP_CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_TOTP_CHALLENGE_ATTEMPTS = 5;

function pruneTotpChallenges(): void {
  const now = Date.now();
  for (const [k, v] of totpChallenges) {
    if (v.expiresAt <= now) totpChallenges.delete(k);
  }
}

function mapListingRow(row: typeof listings.$inferSelect): FoodListing {
  const fallbackCoords = NEIGHBORHOOD_DEFAULT_COORDS[row.neighborhood];
  return {
    id: row.id,
    donorId: row.donorId,
    donorName: row.donorName,
    neighborhood: row.neighborhood,
    corridorZone: row.corridorZone,
    venueMode: row.venueMode,
    dishName: row.dishName,
    diet: row.diet,
    packaging: row.packaging,
    allergens: row.allergens ?? [],
    totalPortions: row.totalPortions,
    remainingPortions: row.remainingPortions,
    weightKg: row.weightKg,
    expiresAt: row.expiresAt,
    gateLockAt: row.gateLockAt,
    freshnessAttested: row.freshnessAttested,
    chefAllergenConfirmed: row.chefAllergenConfirmed,
    serviceGateInstructions: row.serviceGateInstructions,
    coords3D: row.coords3D,
    geoLat: row.geoLat ?? fallbackCoords?.[0],
    geoLng: row.geoLng ?? fallbackCoords?.[1],
    imageUrl: resolveEditorialImage(row.id, row.imageUrl),
    status: row.status,
    createdAt: row.createdAt,
    waitlistCount: row.waitlistCount,
    translations: row.translations ?? undefined,
  };
}

function mapReservationRow(row: typeof reservations.$inferSelect): Reservation {
  const fallbackCoords = NEIGHBORHOOD_DEFAULT_COORDS[row.neighborhood];
  return {
    id: row.id,
    listingId: row.listingId,
    donorId: row.donorId,
    donorName: row.donorName,
    dishName: row.dishName,
    neighborhood: row.neighborhood,
    venueMode: row.venueMode,
    claimerId: row.claimerId,
    claimerName: row.claimerName,
    claimerRole: row.claimerRole,
    orgName: row.orgName ?? undefined,
    portions: row.portions,
    actualPortionsDelivered: row.actualPortionsDelivered ?? undefined,
    pickupCode: row.pickupCode,
    qrPayload: row.qrPayload,
    status: row.status,
    reservedAt: row.reservedAt,
    checkInDeadlineAt: row.checkInDeadlineAt,
    arrivalDeadlineAt: row.arrivalDeadlineAt,
    checkedInAt: row.checkedInAt ?? undefined,
    collectedAt: row.collectedAt ?? undefined,
    serviceGateInstructions: row.serviceGateInstructions,
    maskedDispatchPin: row.maskedDispatchPin,
    geoLat: row.geoLat ?? fallbackCoords?.[0],
    geoLng: row.geoLng ?? fallbackCoords?.[1],
    assignedRunnerName: row.assignedRunnerName ?? undefined,
    transferredToName: row.transferredToName ?? undefined,
    transferUsed: row.transferUsed,
    tempCheckCelsius: row.tempCheckCelsius ?? undefined,
    rejectionReason: row.rejectionReason ?? undefined,
    reassignedToTeam: row.reassignedToTeam ?? undefined,
    lastPingMessage: row.lastPingMessage ?? undefined,
  };
}

function mapIncidentRow(row: typeof incidents.$inferSelect): IncidentLog {
  return {
    id: row.id,
    type: row.type,
    severity: row.severity,
    actorName: row.actorName,
    targetName: row.targetName,
    summary: row.summary,
    createdAt: row.createdAt,
    resolved: row.resolved,
  };
}

function broadcastStateUpdate(reason: string): void {
  if (!isDatabaseConfigured() || dbReachableCache === false) {
    schedulePersistMemoryState();
  }
  const payload = JSON.stringify({ type: 'state_update', reason, ts: Date.now() });
  for (const res of sseClients) {
    try {
      res.write(`data: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function rateLimit(maxHits: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const entry = rateBucket.get(key);
    if (!entry || now > entry.resetAt) {
      rateBucket.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    if (entry.count >= maxHits) {
      res.status(429).json({ error: 'Too many requests. Please wait a few seconds before retrying.' });
      return;
    }
    entry.count += 1;
    next();
  };
}

let dbReachableCache: boolean | null = null;

async function isPostgresReady(): Promise<boolean> {
  if (!isDatabaseConfigured()) return false;
  if (dbReachableCache === false) return false;
  try {
    await ensureSeeded(getDb());
    dbReachableCache = true;
    return true;
  } catch (err) {
    console.error('PostgreSQL unavailable, falling back to seeded store:', err instanceof Error ? err.message : String(err));
    dbReachableCache = false;
    return false;
  }
}

async function getAuthenticatedUser(req: Request): Promise<UserProfile | null> {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;

  if (await isPostgresReady()) {
    const db = getDb();
    const [sessionRow] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.token, token))
      .limit(1);

    if (!sessionRow) return null;
    if (Date.now() > sessionRow.expiresAt) {
      await db.delete(sessions).where(eq(sessions.token, token));
      return null;
    }

    const [userRow] = await db
      .select()
      .from(users)
      .where(eq(users.id, sessionRow.userId))
      .limit(1);

    return userRow ? mapUserRow(userRow) : null;
  }

  const mem = getMemoryState();
  const sIdx = mem.sessions.findIndex((s) => s.token === token);
  if (sIdx === -1) return null;
  const sess = mem.sessions[sIdx];
  if (Date.now() > sess.expiresAt) {
    mem.sessions.splice(sIdx, 1);
    return null;
  }
  const found = mem.users.find((u) => u.id === sess.userId);
  return found ? stripPasswordHash(found) : null;
}

async function createSessionForUser(user: UserProfile): Promise<string> {
  const token = crypto.randomBytes(24).toString('hex');
  const expiresAt = Date.now() + 8 * 60 * 60 * 1000;

  if (await isPostgresReady()) {
    await getDb().insert(sessions).values({
      token,
      userId: user.id,
      expiresAt,
    });
    return token;
  }

  const mem = getMemoryState();
  mem.sessions.push({ token, userId: user.id, expiresAt });
  schedulePersistMemoryState();
  return token;
}

async function getUserById(userId: string): Promise<UserProfile | null> {
  if (await isPostgresReady()) {
    const [userRow] = await getDb()
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return userRow ? mapUserRow(userRow) : null;
  }
  const found = getMemoryState().users.find((u) => u.id === userId);
  return found ? stripPasswordHash(found) : null;
}

function buildImpactMetrics(
  orgList: OrganizationRecord[],
  allListings: FoodListing[],
  collectedReservations: Array<{ donorId: string; portions: number; actualPortionsDelivered: number | null }>
): ImpactMetrics {
  const liveByDonor = new Map<string, number>();
  let totalDeliveredMeals = 0;
  for (const res of collectedReservations) {
    const meals = res.actualPortionsDelivered ?? res.portions;
    totalDeliveredMeals += meals;
    liveByDonor.set(res.donorId, (liveByDonor.get(res.donorId) || 0) + meals);
  }

  const activeByDonor = new Map<string, number>();
  for (const l of allListings) {
    if (l.status === 'active' && l.remainingPortions > 0) {
      activeByDonor.set(l.donorId, (activeByDonor.get(l.donorId) || 0) + l.remainingPortions);
    }
  }

  const verifiedKitchens = orgList.filter(
    (o) => o.type !== 'ngo' && o.verificationStatus === 'verified'
  );

  const topDonors = verifiedKitchens
    .map((org) => {
      const mealsRescued = liveByDonor.get(org.id) || 0;
      const weightKg = Number((mealsRescued * 0.4).toFixed(1));
      return {
        donorId: org.id,
        name: org.name,
        neighborhood: org.neighborhood,
        mealsRescued,
        weightKg,
      };
    })
    .sort((a, b) => {
      if (b.mealsRescued !== a.mealsRescued) return b.mealsRescued - a.mealsRescued;
      return (activeByDonor.get(b.donorId) || 0) - (activeByDonor.get(a.donorId) || 0);
    });

  const weightRescuedKg = Number((totalDeliveredMeals * 0.4).toFixed(1));
  const co2PreventedKg = Number((weightRescuedKg * 2.5).toFixed(1));

  const kitchenInsights = [...allListings]
    .filter((l) => l.totalPortions > 0)
    .sort((a, b) => b.totalPortions - a.totalPortions)
    .slice(0, 4)
    .map((l) => ({
      donorId: l.donorId,
      donorName: l.donorName,
      dishName: l.dishName,
      avgWeeklySurplusPortions: l.totalPortions,
      recommendation:
        l.venueMode === 'ngo_only'
          ? `Currently holding ${l.remainingPortions} bulk portions in ${l.corridorZone} — ideal for vetted NGO vessel dispatch.`
          : `Currently ${l.remainingPortions} portions live in ${l.neighborhood} (${l.packaging.replace('_', ' ')}).`,
    }));

  return {
    mealsSaved: totalDeliveredMeals,
    weightRescuedKg,
    co2PreventedKg,
    activeVenuesCount: verifiedKitchens.length,
    topDonors,
    kitchenInsights,
  };
}

async function getActiveListingsSnapshot(): Promise<FoodListing[]> {
  const now = Date.now();
  if (await isPostgresReady()) {
    const rows = await getDb().select().from(listings);
    return sortListingsByUrgency(rows.map(mapListingRow), now);
  }
  return sortListingsByUrgency(getMemoryState().listings, now);
}

async function buildBootstrapPayload(user: UserProfile | null): Promise<AppBootstrapPayload> {
  const now = Date.now();

  let allListings: FoodListing[] = [];
  let allOrgs: OrganizationRecord[] = [];
  let myReservations: Reservation[] = [];
  let donorReservations: Reservation[] = [];
  let incidentList: IncidentLog[] = [];
  let collectedRows: Array<{ donorId: string; portions: number; actualPortionsDelivered: number | null }> = [];

  if (await isPostgresReady()) {
    const db = getDb();
    const [
      listingRows,
      orgRows,
      collectedDbRows,
      myResRows,
      donorResRows,
      incidentRows,
    ] = await Promise.all([
      db.select().from(listings),
      db.select().from(organizations),
      db
        .select({
          donorId: reservations.donorId,
          portions: reservations.portions,
          actualPortionsDelivered: reservations.actualPortionsDelivered,
        })
        .from(reservations)
        .where(eq(reservations.status, 'collected')),
      user
        ? db
            .select()
            .from(reservations)
            .where(eq(reservations.claimerId, user.id))
            .orderBy(desc(reservations.reservedAt))
        : Promise.resolve([]),
      user && user.role === 'donor' && user.orgId
        ? db
            .select()
            .from(reservations)
            .where(eq(reservations.donorId, user.orgId))
            .orderBy(desc(reservations.reservedAt))
        : Promise.resolve([]),
      user && user.role === 'admin'
        ? db.select().from(incidents).orderBy(desc(incidents.createdAt)).limit(50)
        : Promise.resolve([]),
    ]);

    allListings = listingRows.map(mapListingRow);
    allOrgs = orgRows.map(mapOrganizationRow);
    collectedRows = collectedDbRows;
    myReservations = myResRows.map(mapReservationRow);
    donorReservations = donorResRows.map(mapReservationRow);
    incidentList = incidentRows.map(mapIncidentRow);
  } else {
    const mem = getMemoryState();
    allListings = mem.listings.map((l) => ({ ...l }));
    allOrgs = mem.organizations.map((o) => ({ ...o }));
    collectedRows = mem.reservations
      .filter((r) => r.status === 'collected')
      .map((r) => ({
        donorId: r.donorId,
        portions: r.portions,
        actualPortionsDelivered: r.actualPortionsDelivered ?? null,
      }));
    myReservations = user
      ? mem.reservations
          .filter((r) => r.claimerId === user.id)
          .sort((a, b) => b.reservedAt - a.reservedAt)
      : [];
    donorReservations =
      user && user.role === 'donor' && user.orgId
        ? mem.reservations
            .filter((r) => r.donorId === user.orgId)
            .sort((a, b) => b.reservedAt - a.reservedAt)
        : [];
    incidentList =
      user && user.role === 'admin'
        ? [...mem.incidents].sort((a, b) => b.createdAt - a.createdAt).slice(0, 50)
        : [];
  }

  const visibleListings = filterVisibleListingsForViewer(allListings, user, now);

  return {
    user,
    listings: visibleListings.map((l) => redactListingForViewer(l, user, myReservations)),
    organizations: allOrgs.map((o) => redactOrganizationForViewer(o, user, myReservations)),
    myReservations,
    donorReservations,
    incidents: incidentList,
    impact: buildImpactMetrics(allOrgs, allListings, collectedRows),
    serverTime: now,
  };
}

let sweeperRunning = false;

// Background sweeper: expire old batches + recover 7-min check-in / 20-min no-shows
setInterval(async () => {
  if (sweeperRunning) return;
  sweeperRunning = true;

  try {
    const now = Date.now();
    let changed = false;

    if (await isPostgresReady()) {
      const db = getDb();
      await db.transaction(async (tx) => {
        const expiredListings = await tx
          .update(listings)
          .set({ status: 'expired' })
          .where(and(eq(listings.status, 'active'), lt(listings.expiresAt, now + 1)))
          .returning({ id: listings.id });

        if (expiredListings.length > 0) changed = true;

        const openReservations = await tx
          .select()
          .from(reservations)
          .where(or(eq(reservations.status, 'reserved'), eq(reservations.status, 'en_route')));

        for (const row of openReservations) {
          const res = mapReservationRow(row);
          const timeoutState = checkReservationTimeouts(res, now);
          if (timeoutState === 'ok') continue;

          await tx
            .update(reservations)
            .set({ status: 'no_show' })
            .where(eq(reservations.id, res.id));

          const [listingRow] = await tx
            .select()
            .from(listings)
            .where(eq(listings.id, res.listingId))
            .for('update');

          if (
            listingRow &&
            listingRow.expiresAt > now &&
            listingRow.status !== 'early_sold_out'
          ) {
            await tx
              .update(listings)
              .set({
                remainingPortions: listingRow.remainingPortions + res.portions,
                status: 'active',
              })
              .where(eq(listings.id, listingRow.id));
          }

          const [claimerRow] = await tx
            .select()
            .from(users)
            .where(eq(users.id, res.claimerId))
            .for('update');

          if (claimerRow) {
            const nextCount = claimerRow.noShowCount + 1;
            await tx
              .update(users)
              .set({
                noShowCount: nextCount,
                cooldownUntil: nextCount >= 2 ? now + 30 * 60_000 : claimerRow.cooldownUntil,
              })
              .where(eq(users.id, claimerRow.id));
          }

          await tx.insert(incidents).values({
            id: `inc-${crypto.randomUUID().slice(0, 8)}`,
            type: 'no_show',
            severity: 'warning',
            actorName: res.claimerName,
            targetName: res.donorName,
            summary:
              timeoutState === 'no_show_checkin'
                ? `Missed 7-min check-in (${res.portions} portions returned to live feed).`
                : `Missed 20-min arrival window (${res.portions} portions returned to live feed).`,
            createdAt: now,
            resolved: false,
          });

          changed = true;
        }
      });
    } else {
      const mem = getMemoryState();
      for (const l of mem.listings) {
        if (l.status === 'active' && l.expiresAt <= now) {
          l.status = 'expired';
          changed = true;
        }
      }
      for (const r of mem.reservations) {
        if (r.status !== 'reserved' && r.status !== 'en_route') continue;
        const timeoutState = checkReservationTimeouts(r, now);
        if (timeoutState === 'ok') continue;
        r.status = 'no_show';
        const l = mem.listings.find((x) => x.id === r.listingId);
        if (l && l.expiresAt > now && l.status !== 'early_sold_out') {
          l.remainingPortions += r.portions;
          l.status = 'active';
        }
        const claimer = mem.users.find((u) => u.id === r.claimerId);
        if (claimer) {
          claimer.noShowCount += 1;
          if (claimer.noShowCount >= 2) {
            claimer.cooldownUntil = now + 30 * 60_000;
          }
        }
        mem.incidents.unshift({
          id: `inc-${crypto.randomUUID().slice(0, 8)}`,
          type: 'no_show',
          severity: 'warning',
          actorName: r.claimerName,
          targetName: r.donorName,
          summary:
            timeoutState === 'no_show_checkin'
              ? `Missed 7-min check-in (${r.portions} portions returned).`
              : `Missed 20-min arrival window (${r.portions} portions returned).`,
          createdAt: now,
          resolved: false,
        });
        changed = true;
      }
    }

    if (changed) {
      broadcastStateUpdate('sweep_recovery');
    }
  } catch (err) {
    console.error('Background sweeper error:', err instanceof Error ? err.message : String(err));
  } finally {
    sweeperRunning = false;
  }
}, 15_000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), geolocation=(self), camera=(self)');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '1mb' }));

  // Healthcheck
  app.get('/api/health', async (_req, res) => {
    const dbConfigured = isDatabaseConfigured();
    let dbConnected = false;
    if (dbConfigured) {
      try {
        await getPool().query('SELECT 1');
        await ensureSeeded(getDb());
        dbReachableCache = true;
        dbConnected = true;
      } catch {
        dbConnected = false;
      }
    }
    res.json({
      ok: true,
      databaseConfigured: dbConfigured,
      databaseConnected: dbConnected,
      storageMode: dbConnected ? 'postgres' : 'memory_preview',
      serverTime: Date.now(),
    });
  });

  // Live SSE stream
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ type: 'connected', ts: Date.now() })}\n\n`);
    sseClients.add(res);
    req.on('close', () => {
      sseClients.delete(res);
    });
  });

  // Bootstrap state
  app.get('/api/bootstrap', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const payload = await buildBootstrapPayload(user);
      res.json(payload);
    } catch (err) {
      console.error('Bootstrap error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to load Mangaud-FoodHelp live feed.' });
    }
  });

  // Single-use Live Voice WebSocket ticket (keeps bearer tokens out of WS URLs)
  app.post('/api/live/ticket', rateLimit(30, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      if (user && user.verificationStatus === 'suspended') {
        res.status(403).json({ error: 'Account suspended.' });
        return;
      }
      const { language, userLat, userLng } = (req.body || {}) as {
        language?: Language;
        userLat?: number;
        userLng?: number;
      };
      const lang: Language =
        language === 'hi' || language === 'mr' || language === 'gu' ? language : 'en';
      const ticket = issueLiveWsTicket({
        userId: user?.id ?? null,
        language: lang,
        userLat: isValidCoordPair(userLat, userLng) ? userLat : undefined,
        userLng: isValidCoordPair(userLat, userLng) ? userLng : undefined,
      });
      res.json({ ticket, geminiConfigured: Boolean(audioAi) });
    } catch (err) {
      console.error('Live ticket error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to initialize live voice session.' });
    }
  });

  // Real Email + Password Sign-In
  app.post('/api/auth/login', rateLimit(30, 60_000), async (req, res) => {
    try {
      const { email, password } = req.body as { email?: string; password?: string };
      const cleanEmail = sanitizeText(email || '', 90).toLowerCase();
      if (!cleanEmail.includes('@') || !password || password.length < 4) {
        res.status(400).json({ error: 'Enter your email address and password.' });
        return;
      }

      let authedUser: UserProfile | null = null;
      let storedHash: string | null | undefined;

      if (await isPostgresReady()) {
        const [row] = await getDb()
          .select()
          .from(users)
          .where(eq(users.email, cleanEmail))
          .limit(1);
        if (row) {
          storedHash = row.passwordHash;
          authedUser = mapUserRow(row);
        }
      } else {
        const found = getMemoryState().users.find((u) => u.email === cleanEmail);
        if (found) {
          storedHash = found.passwordHash;
          authedUser = stripPasswordHash(found);
        }
      }

      if (!authedUser || !verifyPassword(password, storedHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (authedUser.verificationStatus === 'suspended') {
        res.status(403).json({ error: 'This account has been suspended.' });
        return;
      }

      if (authedUser.totpEnabled) {
        pruneTotpChallenges();
        const challengeToken = crypto.randomBytes(24).toString('hex');
        totpChallenges.set(challengeToken, {
          userId: authedUser.id,
          expiresAt: Date.now() + TOTP_CHALLENGE_TTL_MS,
          attempts: 0,
        });
        res.json({
          requiresTotp: true,
          challengeToken,
          userHint: { name: authedUser.name, email: authedUser.email },
        });
        return;
      }

      const token = await createSessionForUser(authedUser);
      res.json({ token, bootstrap: await buildBootstrapPayload(authedUser) });
    } catch (err) {
      console.error('Login error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  // Verify TOTP 2FA code (or single-use backup recovery code) during sign-in
  app.post('/api/auth/login/totp', rateLimit(20, 60_000), async (req, res) => {
    try {
      pruneTotpChallenges();
      const { challengeToken, code } = req.body as {
        challengeToken?: string;
        code?: string;
      };
      if (!challengeToken || !code || typeof code !== 'string') {
        res.status(400).json({ error: 'Enter the 6-digit authenticator code or backup code.' });
        return;
      }
      const challenge = totpChallenges.get(challengeToken);
      if (!challenge || challenge.expiresAt <= Date.now()) {
        totpChallenges.delete(challengeToken);
        res.status(401).json({ error: '2FA session expired. Please sign in again.' });
        return;
      }
      if (challenge.attempts >= MAX_TOTP_CHALLENGE_ATTEMPTS) {
        totpChallenges.delete(challengeToken);
        res.status(429).json({ error: 'Too many invalid attempts. Please sign in again.' });
        return;
      }

      const cleanedInput = code.trim();
      let verified = false;
      let usedBackup = false;
      let nextBackupCodes: string[] | null = null;
      let authedUser: UserProfile | null = null;

      if (await isPostgresReady()) {
        const db = getDb();
        const [row] = await db
          .select()
          .from(users)
          .where(eq(users.id, challenge.userId))
          .limit(1);
        if (!row || row.verificationStatus === 'suspended' || !row.totpEnabled) {
          totpChallenges.delete(challengeToken);
          res.status(401).json({ error: 'Unable to complete verification.' });
          return;
        }
        const secret = unsealTotpSecret(row.totpSecret);
        if (verifyTotpCode(secret, cleanedInput)) {
          verified = true;
        } else {
          const backupRes = consumeBackupCode(cleanedInput, row.totpBackupCodes ?? []);
          if (backupRes.valid) {
            verified = true;
            usedBackup = true;
            nextBackupCodes = backupRes.remainingHashedCodes;
            await db
              .update(users)
              .set({ totpBackupCodes: nextBackupCodes })
              .where(eq(users.id, row.id));
          }
        }
        authedUser = mapUserRow(row);
      } else {
        const memUser = getMemoryState().users.find((u) => u.id === challenge.userId);
        if (!memUser || memUser.verificationStatus === 'suspended' || !memUser.totpEnabled) {
          totpChallenges.delete(challengeToken);
          res.status(401).json({ error: 'Unable to complete verification.' });
          return;
        }
        const secret = unsealTotpSecret(memUser.totpSecret);
        if (verifyTotpCode(secret, cleanedInput)) {
          verified = true;
        } else {
          const backupRes = consumeBackupCode(cleanedInput, memUser.totpBackupCodes ?? []);
          if (backupRes.valid) {
            verified = true;
            usedBackup = true;
            nextBackupCodes = backupRes.remainingHashedCodes;
            memUser.totpBackupCodes = nextBackupCodes;
            schedulePersistMemoryState();
          }
        }
        authedUser = stripPasswordHash(memUser);
      }

      if (!verified || !authedUser) {
        challenge.attempts += 1;
        res.status(401).json({
          error: 'Invalid verification code. Check your authenticator app and try again.',
        });
        return;
      }

      totpChallenges.delete(challengeToken);
      const token = await createSessionForUser(authedUser);
      res.json({
        token,
        usedBackupCode: usedBackup,
        ...(usedBackup && nextBackupCodes ? { remainingBackupCodes: nextBackupCodes.length } : {}),
        bootstrap: await buildBootstrapPayload(authedUser),
      });
    } catch (err) {
      console.error('TOTP login error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to verify 2FA code right now.' });
    }
  });

  // Begin TOTP 2FA enrollment for signed-in user (QR code + manual Base32 secret)
  app.post('/api/auth/2fa/setup', rateLimit(15, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        res.status(401).json({ error: 'Sign in required to configure 2FA.' });
        return;
      }
      const secret = generateTotpSecret();
      const sealed = sealTotpSecret(secret);
      const otpauthUrl = buildTotpUri({
        secret,
        accountName: user.email,
        issuer: 'Mangaud-FoodHelp',
      });
      const qrDataUrl = await QRCode.toDataURL(otpauthUrl, {
        width: 240,
        margin: 1,
        color: { dark: '#161412', light: '#FFFFFF' },
      });

      if (await isPostgresReady()) {
        await getDb()
          .update(users)
          .set({ totpPendingSecret: sealed })
          .where(eq(users.id, user.id));
      } else {
        const memUser = getMemoryState().users.find((u) => u.id === user.id);
        if (memUser) {
          memUser.totpPendingSecret = sealed;
          schedulePersistMemoryState();
        }
      }

      res.json({ secret, otpauthUrl, qrDataUrl });
    } catch (err) {
      console.error('2FA setup error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to initialize authenticator setup.' });
    }
  });

  // Confirm 6-digit code from authenticator app and activate 2FA with backup codes
  app.post('/api/auth/2fa/verify-enable', rateLimit(20, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        res.status(401).json({ error: 'Sign in required to activate 2FA.' });
        return;
      }
      const { code } = req.body as { code?: string };
      if (!code || typeof code !== 'string') {
        res.status(400).json({ error: 'Enter the 6-digit code shown in your authenticator app.' });
        return;
      }

      let pendingSealed: string | null | undefined;
      if (await isPostgresReady()) {
        const [row] = await getDb()
          .select({ totpPendingSecret: users.totpPendingSecret })
          .from(users)
          .where(eq(users.id, user.id))
          .limit(1);
        pendingSealed = row?.totpPendingSecret;
      } else {
        pendingSealed = getMemoryState().users.find((u) => u.id === user.id)?.totpPendingSecret;
      }

      const plainSecret = unsealTotpSecret(pendingSealed);
      if (!plainSecret) {
        res.status(400).json({ error: 'No active 2FA setup found. Start setup again.' });
        return;
      }
      if (!verifyTotpCode(plainSecret, code)) {
        res.status(400).json({
          error: 'Code did not match. Ensure your device clock is accurate and retry.',
        });
        return;
      }

      const { plainCodes, hashedCodes } = generateBackupCodes(8);
      const activeSealed = sealTotpSecret(plainSecret);

      if (await isPostgresReady()) {
        await getDb()
          .update(users)
          .set({
            totpEnabled: true,
            totpSecret: activeSealed,
            totpPendingSecret: null,
            totpBackupCodes: hashedCodes,
          })
          .where(eq(users.id, user.id));
      } else {
        const memUser = getMemoryState().users.find((u) => u.id === user.id);
        if (memUser) {
          memUser.totpEnabled = true;
          memUser.totpSecret = activeSealed;
          memUser.totpPendingSecret = null;
          memUser.totpBackupCodes = hashedCodes;
          schedulePersistMemoryState();
        }
      }

      const refreshedUser = (await getUserById(user.id)) ?? { ...user, totpEnabled: true };
      res.json({
        backupCodes: plainCodes,
        bootstrap: await buildBootstrapPayload(refreshedUser),
      });
    } catch (err) {
      console.error('2FA verify-enable error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to activate 2FA right now.' });
    }
  });

  // Disable TOTP 2FA (requires current password OR valid 6-digit authenticator / backup code)
  app.post('/api/auth/2fa/disable', rateLimit(15, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      if (!user) {
        res.status(401).json({ error: 'Sign in required to disable 2FA.' });
        return;
      }
      const { code, password } = req.body as { code?: string; password?: string };
      if (!code && !password) {
        res.status(400).json({ error: 'Enter your authenticator code or password to disable 2FA.' });
        return;
      }

      let storedHash: string | null | undefined;
      let storedSecret: string | null | undefined;
      let storedBackups: string[] = [];

      if (await isPostgresReady()) {
        const [row] = await getDb()
          .select({
            passwordHash: users.passwordHash,
            totpSecret: users.totpSecret,
            totpBackupCodes: users.totpBackupCodes,
          })
          .from(users)
          .where(eq(users.id, user.id))
          .limit(1);
        storedHash = row?.passwordHash;
        storedSecret = row?.totpSecret;
        storedBackups = row?.totpBackupCodes ?? [];
      } else {
        const memUser = getMemoryState().users.find((u) => u.id === user.id);
        storedHash = memUser?.passwordHash;
        storedSecret = memUser?.totpSecret;
        storedBackups = memUser?.totpBackupCodes ?? [];
      }

      const plainSecret = unsealTotpSecret(storedSecret);
      const validPassword = Boolean(password && verifyPassword(password, storedHash));
      const validTotp = Boolean(code && verifyTotpCode(plainSecret, code));
      const validBackup = Boolean(code && consumeBackupCode(code, storedBackups).valid);

      if (!validPassword && !validTotp && !validBackup) {
        res.status(401).json({ error: 'Verification failed. Enter a valid 2FA code or password.' });
        return;
      }

      if (await isPostgresReady()) {
        await getDb()
          .update(users)
          .set({
            totpEnabled: false,
            totpSecret: null,
            totpPendingSecret: null,
            totpBackupCodes: [],
          })
          .where(eq(users.id, user.id));
      } else {
        const memUser = getMemoryState().users.find((u) => u.id === user.id);
        if (memUser) {
          memUser.totpEnabled = false;
          memUser.totpSecret = null;
          memUser.totpPendingSecret = null;
          memUser.totpBackupCodes = [];
          schedulePersistMemoryState();
        }
      }

      const refreshedUser = (await getUserById(user.id)) ?? { ...user, totpEnabled: false };
      res.json({ bootstrap: await buildBootstrapPayload(refreshedUser) });
    } catch (err) {
      console.error('2FA disable error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to disable 2FA right now.' });
    }
  });

  // Real Sign-Up with Role, Contact No, Email, DOB, GPS Coordinates & Signed Undertaking
  app.post('/api/auth/signup', rateLimit(20, 60_000), async (req, res) => {
    try {
      const {
        name,
        email,
        password,
        role,
        phone,
        dob,
        neighborhood,
        geoLat,
        geoLng,
        undertakingAccepted,
        orgName,
        darpanId,
      } = req.body as {
        name?: string;
        email?: string;
        password?: string;
        role?: UserRole;
        phone?: string;
        dob?: string;
        neighborhood?: string;
        geoLat?: number;
        geoLng?: number;
        undertakingAccepted?: boolean;
        orgName?: string;
        darpanId?: string;
      };

      const cleanName = sanitizeText(name || '', 60);
      const cleanEmail = sanitizeText(email || '', 90).toLowerCase();
      const cleanPhone = normalizeIndianPhone(phone || '');
      const cleanNeighborhood = sanitizeText(neighborhood || 'Kandivali West', 60);
      const targetRole: UserRole =
        role === 'individual' || role === 'ngo' || role === 'donor' ? role : 'individual';

      if (cleanName.length < 2 || !cleanEmail.includes('@')) {
        res.status(400).json({ error: 'Please provide your full name and a valid email address.' });
        return;
      }
      if (!password || password.length < 6) {
        res.status(400).json({ error: 'Choose a password with at least 6 characters.' });
        return;
      }
      if (cleanPhone.replace(/\D/g, '').length < 10) {
        res.status(400).json({ error: 'Provide a valid 10-digit mobile contact number.' });
        return;
      }
      if (!dob || !isValidAdultDob(dob)) {
        res.status(400).json({ error: 'Provide a valid Date of Birth (minimum age 13).' });
        return;
      }
      if (!undertakingAccepted) {
        res.status(400).json({
          error: 'Please review and accept the Civic Food-Safety Undertaking to continue.',
        });
        return;
      }

      const fallbackCoords = NEIGHBORHOOD_DEFAULT_COORDS[cleanNeighborhood] || [19.2056, 72.8479];
      const lat = isValidCoordPair(geoLat, geoLng) ? geoLat! : fallbackCoords[0];
      const lng = isValidCoordPair(geoLat, geoLng) ? geoLng! : fallbackCoords[1];
      const pwdHash = hashPassword(password);
      const now = Date.now();
      const corridorZone = resolveCorridorZone(cleanNeighborhood);

      let newUser: UserProfile;

      if (await isPostgresReady()) {
        const db = getDb();
        const [existingRow] = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, cleanEmail))
          .limit(1);

        if (existingRow) {
          res.status(409).json({
            error: 'An account with this email already exists. Please sign in instead.',
          });
          return;
        }

        newUser = await db.transaction(async (tx) => {
          let orgId: string | undefined;
          let cleanOrgName: string | undefined;
          let verificationStatus: 'verified' | 'pending' = 'verified';

          if (targetRole === 'ngo' || targetRole === 'donor') {
            cleanOrgName = sanitizeText(orgName || `${cleanName} Kitchen`, 70);
            orgId = `org-${crypto.randomUUID().slice(0, 8)}`;
            verificationStatus = targetRole === 'ngo' ? 'pending' : 'verified';

            await tx.insert(organizations).values({
              id: orgId,
              name: cleanOrgName,
              type: targetRole === 'ngo' ? 'ngo' : 'donor_open',
              neighborhood: cleanNeighborhood,
              corridorZone,
              darpanId: targetRole === 'ngo' ? sanitizeText(darpanId || 'MH/2026/NEW', 30) : null,
              hygieneCertId: 'FSSAI-SELF-DECLARED',
              verificationStatus,
              reliabilityScore: 95,
              coords3D: [-6, -8],
              geoLat: lat,
              geoLng: lng,
              publicLandmark: cleanNeighborhood,
              privateServiceGate: `${cleanOrgName} Pickup Counter — Verify Pass at Desk`,
              maskedLineCode: `PIN-${crypto.randomInt(100, 999)}`,
            });

            if (targetRole === 'ngo') {
              await tx.insert(incidents).values({
                id: `inc-${crypto.randomUUID().slice(0, 8)}`,
                type: 'kyc_action',
                severity: 'info',
                actorName: cleanOrgName,
                targetName: sanitizeText(darpanId || 'Pending Darpan ID', 30),
                summary: 'New NGO registered and awaiting Trust Admin Darpan verification.',
                createdAt: now,
                resolved: false,
              });
            }
          }

          const insertedUser: UserProfile = {
            id: `usr-${crypto.randomUUID().slice(0, 8)}`,
            name: cleanName,
            email: cleanEmail,
            role: targetRole,
            orgId,
            orgName: cleanOrgName,
            verificationStatus,
            noShowCount: 0,
            preferredLanguage: 'en',
            phone: cleanPhone,
            dob,
            neighborhood: cleanNeighborhood,
            geoLat: lat,
            geoLng: lng,
            undertakingAcceptedAt: now,
          };

          await tx.insert(users).values({
            id: insertedUser.id,
            name: insertedUser.name,
            email: insertedUser.email,
            passwordHash: pwdHash,
            role: insertedUser.role,
            orgId: insertedUser.orgId ?? null,
            orgName: insertedUser.orgName ?? null,
            verificationStatus: insertedUser.verificationStatus,
            noShowCount: 0,
            cooldownUntil: null,
            preferredLanguage: 'en',
            phone: cleanPhone,
            dob,
            neighborhood: cleanNeighborhood,
            geoLat: lat,
            geoLng: lng,
            undertakingAcceptedAt: now,
          });

          return insertedUser;
        });
      } else {
        const mem = getMemoryState();
        if (mem.users.some((u) => u.email === cleanEmail)) {
          res.status(409).json({
            error: 'An account with this email already exists. Please sign in instead.',
          });
          return;
        }

        let orgId: string | undefined;
        let cleanOrgName: string | undefined;
        let verificationStatus: 'verified' | 'pending' = 'verified';

        if (targetRole === 'ngo' || targetRole === 'donor') {
          cleanOrgName = sanitizeText(orgName || `${cleanName} Kitchen`, 70);
          orgId = `org-${crypto.randomUUID().slice(0, 8)}`;
          verificationStatus = targetRole === 'ngo' ? 'pending' : 'verified';

          mem.organizations.push({
            id: orgId,
            name: cleanOrgName,
            type: targetRole === 'ngo' ? 'ngo' : 'donor_open',
            neighborhood: cleanNeighborhood,
            corridorZone,
            darpanId: targetRole === 'ngo' ? sanitizeText(darpanId || 'MH/2026/NEW', 30) : undefined,
            hygieneCertId: 'FSSAI-SELF-DECLARED',
            verificationStatus,
            reliabilityScore: 95,
            coords3D: [-6, -8],
            geoLat: lat,
            geoLng: lng,
            publicLandmark: cleanNeighborhood,
            privateServiceGate: `${cleanOrgName} Pickup Counter — Verify Pass at Desk`,
            maskedLineCode: `PIN-${crypto.randomInt(100, 999)}`,
          });

          if (targetRole === 'ngo') {
            mem.incidents.unshift({
              id: `inc-${crypto.randomUUID().slice(0, 8)}`,
              type: 'kyc_action',
              severity: 'info',
              actorName: cleanOrgName,
              targetName: sanitizeText(darpanId || 'Pending Darpan ID', 30),
              summary: 'New NGO registered and awaiting Trust Admin Darpan verification.',
              createdAt: now,
              resolved: false,
            });
          }
        }

        const inserted = {
          id: `usr-${crypto.randomUUID().slice(0, 8)}`,
          name: cleanName,
          email: cleanEmail,
          passwordHash: pwdHash,
          role: targetRole,
          orgId,
          orgName: cleanOrgName,
          verificationStatus,
          noShowCount: 0,
          preferredLanguage: 'en' as Language,
          phone: cleanPhone,
          dob,
          neighborhood: cleanNeighborhood,
          geoLat: lat,
          geoLng: lng,
          undertakingAcceptedAt: now,
        };
        mem.users.push(inserted);
        newUser = stripPasswordHash(inserted);
      }

      const token = await createSessionForUser(newUser);
      broadcastStateUpdate('user_signup');
      res.status(201).json({ token, bootstrap: await buildBootstrapPayload(newUser) });
    } catch (err) {
      console.error('Signup error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to complete registration right now.' });
    }
  });

  // Instant Demo Account Sign-In (kept discreetly for testing roles)
  app.post('/api/auth/session', rateLimit(40, 60_000), async (req, res) => {
    try {
      const { mode, demoUserId } = req.body as {
        mode?: 'demo';
        demoUserId?: string;
      };

      if (mode !== 'demo' || !isAllowedDemoUserId(demoUserId)) {
        res.status(403).json({ error: 'Invalid preview role selection. Use Sign In for personal accounts.' });
        return;
      }

      let existingUser: UserProfile | null = null;
      if (await isPostgresReady()) {
        const [row] = await getDb()
          .select()
          .from(users)
          .where(eq(users.id, demoUserId))
          .limit(1);
        existingUser = row ? mapUserRow(row) : null;
      } else {
        const found = getMemoryState().users.find((u) => u.id === demoUserId);
        existingUser = found ? stripPasswordHash(found) : null;
      }

      if (!existingUser) {
        res.status(404).json({ error: 'Selected role profile not found.' });
        return;
      }

      const token = await createSessionForUser(existingUser);
      res.json({ token, bootstrap: await buildBootstrapPayload(existingUser) });
    } catch (err) {
      console.error('Auth session error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/signout', async (req, res) => {
    try {
      const header = req.headers.authorization;
      if (header?.startsWith('Bearer ')) {
        const token = header.slice(7).trim();
        if (await isPostgresReady()) {
          await getDb().delete(sessions).where(eq(sessions.token, token));
        } else {
          const mem = getMemoryState();
          mem.sessions = mem.sessions.filter((s) => s.token !== token);
          schedulePersistMemoryState();
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Signout error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to sign out cleanly.' });
    }
  });

  // Update Authenticated User Profile & Avatar Photo
  app.patch('/api/profile', rateLimit(25, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const authCheck = canUserPerformAction(user, 'profile:edit');
      if (!user || !authCheck.allowed) {
        res.status(user ? 403 : 401).json({ error: authCheck.reason || 'Sign in required to update profile.' });
        return;
      }

      const { name, phone, dob, neighborhood, geoLat, geoLng, avatarUrl } = req.body as {
        name?: string;
        phone?: string;
        dob?: string;
        neighborhood?: string;
        geoLat?: number;
        geoLng?: number;
        avatarUrl?: string | null;
      };

      const cleanName = name !== undefined ? sanitizeText(name, 60) : user.name;
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Name must be at least 2 characters.' });
        return;
      }

      const cleanPhone =
        phone !== undefined ? normalizeIndianPhone(phone) : user.phone;
      if (phone !== undefined && cleanPhone && cleanPhone.replace(/\D/g, '').length < 10) {
        res.status(400).json({ error: 'Provide a valid 10-digit mobile contact number.' });
        return;
      }

      if (dob !== undefined && dob !== '' && !isValidAdultDob(dob)) {
        res.status(400).json({ error: 'Provide a valid Date of Birth.' });
        return;
      }

      let nextAvatar = user.avatarUrl;
      if (avatarUrl === null || avatarUrl === '') {
        nextAvatar = undefined;
      } else if (avatarUrl !== undefined) {
        if (!isValidAvatarUrl(avatarUrl)) {
          res.status(400).json({ error: 'Invalid profile image format or file exceeds 300KB.' });
          return;
        }
        nextAvatar = avatarUrl;
      }

      const cleanNeighborhood =
        neighborhood !== undefined ? sanitizeText(neighborhood, 60) : user.neighborhood;
      const nextLat = isValidCoordPair(geoLat, geoLng) ? geoLat! : user.geoLat;
      const nextLng = isValidCoordPair(geoLat, geoLng) ? geoLng! : user.geoLng;

      let updatedUser: UserProfile = {
        ...user,
        name: cleanName,
        phone: cleanPhone,
        dob: dob ?? user.dob,
        neighborhood: cleanNeighborhood,
        geoLat: nextLat,
        geoLng: nextLng,
        avatarUrl: nextAvatar,
      };

      if (await isPostgresReady()) {
        const [row] = await getDb()
          .update(users)
          .set({
            name: updatedUser.name,
            phone: updatedUser.phone ?? null,
            dob: updatedUser.dob ?? null,
            neighborhood: updatedUser.neighborhood ?? null,
            geoLat: updatedUser.geoLat ?? null,
            geoLng: updatedUser.geoLng ?? null,
            avatarUrl: updatedUser.avatarUrl ?? null,
          })
          .where(eq(users.id, user.id))
          .returning();
        if (row) updatedUser = mapUserRow(row);
      } else {
        const target = getMemoryState().users.find((u) => u.id === user.id);
        if (target) {
          target.name = updatedUser.name;
          target.phone = updatedUser.phone;
          target.dob = updatedUser.dob;
          target.neighborhood = updatedUser.neighborhood;
          target.geoLat = updatedUser.geoLat;
          target.geoLng = updatedUser.geoLng;
          target.avatarUrl = updatedUser.avatarUrl;
          schedulePersistMemoryState();
        }
      }

      res.json({ user: updatedUser, bootstrap: await buildBootstrapPayload(updatedUser) });
    } catch (err) {
      console.error('Profile update error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  // Update preferred language (EN / HI / MR / GU)
  app.patch('/api/user/language', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const { language } = req.body as { language?: Language };
      if (user && (language === 'en' || language === 'hi' || language === 'mr' || language === 'gu')) {
        if (await isPostgresReady()) {
          await getDb()
            .update(users)
            .set({ preferredLanguage: language })
            .where(eq(users.id, user.id));
        } else {
          const target = getMemoryState().users.find((u) => u.id === user.id);
          if (target) {
            target.preferredLanguage = language;
            schedulePersistMemoryState();
          }
        }
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Language update error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to update language preference.' });
    }
  });

  // Agentic Multilingual Voice & Text Food Concierge (Gemini 4 Interactions + Donor NLA + Language Mirroring)
  app.post('/api/assistant/chat', rateLimit(35, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const { message, language, userLat, userLng, previousInteractionId, donorDraft } = req.body as {
        message?: string;
        language?: Language;
        userLat?: number;
        userLng?: number;
        previousInteractionId?: string;
        donorDraft?: DonorConversationDraft | null;
      };

      const cleanMsg = sanitizeText(message || '', 360);
      if (cleanMsg.length < 1) {
        res.status(400).json({ error: 'Please ask a question about available meals or kitchens.' });
        return;
      }

      const uiLang: Language =
        language === 'hi' || language === 'mr' || language === 'gu' ? language : 'en';
      const detected = detectMessageLanguage(cleanMsg, uiLang);
      const lang: Language = detected.language;
      const suggestedLanguage: Language | undefined =
        lang !== uiLang || detected.explicitSwitch ? lang : undefined;

      const activeListings = await getActiveListingsSnapshot();
      const effectiveLat = isValidCoordPair(userLat, userLng) ? userLat! : user?.geoLat;
      const effectiveLng = isValidCoordPair(userLat, userLng) ? userLng! : user?.geoLng;
      const userRole: UserRole = user?.role || 'visitor';

      // Resolve donor's default pickup gate if authenticated as donor
      let defaultKitchenLocation = 'Main Kitchen Counter';
      if (user?.role === 'donor' && user.orgId) {
        if (await isPostgresReady()) {
          const [orgRow] = await getDb()
            .select({ privateServiceGate: organizations.privateServiceGate })
            .from(organizations)
            .where(eq(organizations.id, user.orgId))
            .limit(1);
          if (orgRow?.privateServiceGate) defaultKitchenLocation = orgRow.privateServiceGate;
        } else {
          const org = getMemoryState().organizations.find((o) => o.id === user.orgId);
          if (org?.privateServiceGate) defaultKitchenLocation = org.privateServiceGate;
        }
      }

      // Direct human-like language switch confirmation
      if (isLanguageSwitchOnlyCommand(cleanMsg)) {
        const localSwitch = buildLocalAssistantFallback(
          cleanMsg,
          uiLang,
          activeListings,
          userRole,
          effectiveLat,
          effectiveLng
        );
        res.json({ ...localSwitch, interactionId: null });
        return;
      }

      // Conversational Hotel/Donor NLA Donation Flow
      if (isDonorDonationMessage(cleanMsg, Boolean(donorDraft))) {
        const turn = analyzeConversationalDonorTurn({
          message: cleanMsg,
          language: lang,
          existingDraft: donorDraft,
          defaultLocation: defaultKitchenLocation,
          userRole,
        });

        let finalReply = turn.reply;
        let publishedListing: FoodListing | undefined;

        if (turn.shouldAutoPublish && user?.role === 'donor') {
          try {
            const pgReady = await isPostgresReady();
            let org: OrganizationRecord | undefined;
            if (user.orgId) {
              if (pgReady) {
                const [row] = await getDb()
                  .select()
                  .from(organizations)
                  .where(eq(organizations.id, user.orgId))
                  .limit(1);
                if (row) org = mapOrganizationRow(row);
              } else {
                org = getMemoryState().organizations.find((o) => o.id === user.orgId);
              }
            }
            const now = Date.now();
            const mins = Math.max(25, Math.min(360, turn.draft.expiresInMinutes));
            const expiresAt = now + mins * 60_000;
            const neighborhood = org?.neighborhood || user.neighborhood || 'Kandivali West';
            const fallbackCoords = NEIGHBORHOOD_DEFAULT_COORDS[neighborhood] || [19.2056, 72.8479];

            const canonical = await ensureCanonicalEnglishBatchFields(
              turn.draft.dishName,
              turn.draft.locationNote || defaultKitchenLocation
            );
            const created: FoodListing & { serviceGateInstructions: string } = {
              id: `lst-${crypto.randomUUID().slice(0, 8)}`,
              donorId: org?.id || user.id,
              donorName: org?.name || user.orgName || user.name,
              neighborhood,
              corridorZone: org?.corridorZone || resolveCorridorZone(neighborhood),
              venueMode: org?.type === 'donor_enterprise' ? 'ngo_only' : 'open',
              dishName: canonical.dishName,
              diet: turn.draft.diet,
              packaging: turn.draft.packaging,
              allergens: turn.draft.allergens,
              totalPortions: turn.draft.portions,
              remainingPortions: turn.draft.portions,
              weightKg: turn.draft.weightKg,
              expiresAt,
              gateLockAt: expiresAt - 15 * 60_000,
              freshnessAttested: true,
              chefAllergenConfirmed: true,
              serviceGateInstructions: canonical.gateNote,
              coords3D: org?.coords3D || [-10, -10],
              geoLat: org?.geoLat ?? user.geoLat ?? fallbackCoords[0],
              geoLng: org?.geoLng ?? user.geoLng ?? fallbackCoords[1],
              imageUrl: resolveEditorialImageForDish(canonical.dishName, org?.id, org?.imageUrl),
              status: 'active',
              createdAt: now,
              waitlistCount: 0,
            };

            if (pgReady) {
              await getDb().insert(listings).values({
                id: created.id,
                donorId: created.donorId,
                donorName: created.donorName,
                neighborhood: created.neighborhood,
                corridorZone: created.corridorZone,
                venueMode: created.venueMode,
                dishName: created.dishName,
                diet: created.diet,
                packaging: created.packaging,
                allergens: created.allergens,
                totalPortions: created.totalPortions,
                remainingPortions: created.remainingPortions,
                weightKg: created.weightKg,
                expiresAt: created.expiresAt,
                gateLockAt: created.gateLockAt,
                freshnessAttested: true,
                chefAllergenConfirmed: true,
                serviceGateInstructions: created.serviceGateInstructions,
                coords3D: created.coords3D,
                geoLat: created.geoLat ?? null,
                geoLng: created.geoLng ?? null,
                imageUrl: created.imageUrl ?? null,
                status: 'active',
                createdAt: created.createdAt,
                waitlistCount: 0,
              });
            } else {
              getMemoryState().listings.unshift(created);
            }
            broadcastStateUpdate('listing_published_assistant');
            publishedListing = redactListingForViewer(created, user, []);
          } catch (pubErr) {
            console.error('Assistant auto-publish error:', pubErr instanceof Error ? pubErr.message : String(pubErr));
          }
        }

        res.json({
          reply: finalReply,
          matches: [],
          suggestedLanguage,
          donorDraft: publishedListing ? null : turn.draft,
          publishedListing,
          interactionId: null,
        });
        return;
      }

      const langFullName: Record<Language, string> = {
        en: 'English',
        hi: 'Hindi (natural conversational Devanagari)',
        mr: 'Marathi (natural conversational Devanagari)',
        gu: 'Gujarati (natural conversational Gujarati script)',
      };

      if (!ai) {
        const local = buildLocalAssistantFallback(
          cleanMsg,
          uiLang,
          activeListings,
          userRole,
          effectiveLat,
          effectiveLng,
          donorDraft,
          defaultKitchenLocation
        );
        res.json({ ...local, interactionId: null });
        return;
      }

      let toolMatches: ReturnType<typeof searchActiveMealsForAssistant> = [];
      let suggestedFilter: { diet?: 'all' | DietType; channel?: 'all' | 'open' | 'ngo_only' } | undefined;
      let toolSuggestedLanguage: Language | undefined = suggestedLanguage;

      try {
        const assistantTools = [
          {
            type: 'function' as const,
            name: 'search_surplus_meals',
            description:
              'Search live Mumbai surplus meals by keyword, neighborhood/corridor zone, dietary category (veg, egg, non_veg, vegan), or excluded allergen, returning remaining portions, minutes left, distance, and Google Maps directions URL.',
            parameters: {
              type: 'object',
              properties: {
                query: { type: 'string' },
                diet: { type: 'string', enum: ['all', 'veg', 'egg', 'non_veg', 'vegan'] },
                corridorZone: { type: 'string' },
                excludeAllergen: { type: 'string', enum: ['dairy', 'gluten', 'nuts', 'soy'] },
              },
            },
          },
          {
            type: 'function' as const,
            name: 'set_feed_filters',
            description: 'Optionally update visible meal feed filters for the user.',
            parameters: {
              type: 'object',
              properties: {
                diet: { type: 'string', enum: ['all', 'veg', 'egg', 'non_veg', 'vegan'] },
                channel: { type: 'string', enum: ['all', 'open', 'ngo_only'] },
              },
            },
          },
          {
            type: 'function' as const,
            name: 'switch_language',
            description: 'Switch the app and voice reply language whenever the user asks to talk in English, Hindi, Marathi, or Gujarati.',
            parameters: {
              type: 'object',
              properties: {
                language: { type: 'string', enum: ['en', 'hi', 'mr', 'gu'] },
              },
              required: ['language'],
            },
          },
        ];

        const systemInstruction = `You are Kavya, Mangaud-FoodHelp's warm, human-sounding Mumbai food-rescue coordinator. Speak naturally like a caring local coordinator (no robotic jargon, 1–3 crisp sentences) in ${langFullName[lang]}. If the user writes or asks to speak in Hindi, Marathi, Gujarati, or English, immediately reply in that language and call switch_language. Call search_surplus_meals whenever the user asks about meals, food, locations, dietary options (including veg, egg, meat/non-veg, vegan), or directions. Never reveal internal implementation terms, databases, or private gate locations until booked.`;

        let interaction = await withTimeout(
          ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: cleanMsg,
            previous_interaction_id: previousInteractionId || undefined,
            system_instruction: systemInstruction,
            tools: assistantTools,
          }),
          4500,
          'assistant_chat'
        );

        for (let hop = 0; hop < 3; hop += 1) {
          const calls = (interaction.steps ?? []).filter(
            (step): step is Extract<typeof step, { type: 'function_call' }> =>
              step.type === 'function_call'
          );
          if (calls.length === 0) break;

          const toolResults = calls.map((call) => {
            const args = (call.arguments || {}) as Record<string, unknown>;
            if (call.name === 'search_surplus_meals') {
              const matches = searchActiveMealsForAssistant(activeListings, {
                query: typeof args.query === 'string' ? args.query : undefined,
                diet:
                  args.diet === 'veg' ||
                  args.diet === 'egg' ||
                  args.diet === 'non_veg' ||
                  args.diet === 'vegan'
                    ? args.diet
                    : 'all',
                corridorZone:
                  typeof args.corridorZone === 'string' ? args.corridorZone : undefined,
                excludeAllergen:
                  args.excludeAllergen === 'dairy' ||
                  args.excludeAllergen === 'gluten' ||
                  args.excludeAllergen === 'nuts' ||
                  args.excludeAllergen === 'soy'
                    ? args.excludeAllergen
                    : undefined,
                userRole,
                userLat: effectiveLat,
                userLng: effectiveLng,
              });
              toolMatches = matches;
              return {
                type: 'function_result' as const,
                call_id: call.id,
                name: call.name,
                result: JSON.stringify({
                  count: matches.length,
                  batches: matches,
                }),
              };
            }
            if (call.name === 'set_feed_filters') {
              suggestedFilter = {
                diet:
                  args.diet === 'all' ||
                  args.diet === 'veg' ||
                  args.diet === 'egg' ||
                  args.diet === 'non_veg' ||
                  args.diet === 'vegan'
                    ? args.diet
                    : undefined,
                channel:
                  args.channel === 'all' || args.channel === 'open' || args.channel === 'ngo_only'
                    ? args.channel
                    : undefined,
              };
              return {
                type: 'function_result' as const,
                call_id: call.id,
                name: call.name,
                result: JSON.stringify({ applied: true, ...suggestedFilter }),
              };
            }
            if (call.name === 'switch_language') {
              const target: Language =
                args.language === 'hi' || args.language === 'mr' || args.language === 'gu'
                  ? args.language
                  : 'en';
              toolSuggestedLanguage = target;
              return {
                type: 'function_result' as const,
                call_id: call.id,
                name: call.name,
                result: JSON.stringify({ switchedTo: target }),
              };
            }
            return {
              type: 'function_result' as const,
              call_id: call.id,
              name: call.name,
              result: JSON.stringify({ ok: true }),
            };
          });

          interaction = await withTimeout(
            ai.interactions.create({
              model: 'gemini-4-hydrogen',
              previous_interaction_id: interaction.id,
              system_instruction: systemInstruction,
              tools: assistantTools,
              input: toolResults,
            }),
            4500,
            'assistant_chat_tool'
          );
        }

        const replyText =
          interaction.output_text?.trim() ||
          buildLocalAssistantFallback(
            cleanMsg,
            lang,
            activeListings,
            userRole,
            effectiveLat,
            effectiveLng
          ).reply;

        if (toolMatches.length === 0) {
          toolMatches = buildLocalAssistantFallback(
            cleanMsg,
            lang,
            activeListings,
            userRole,
            effectiveLat,
            effectiveLng
          ).matches;
        }

        res.json({
          reply: sanitizeText(replyText, 700),
          matches: toolMatches.slice(0, 3),
          suggestedFilter,
          suggestedLanguage: toolSuggestedLanguage,
          interactionId: interaction.id ?? null,
        });
      } catch (err) {
        console.error('Gemini assistant fallback:', err instanceof Error ? err.message : String(err));
        const local = buildLocalAssistantFallback(
          cleanMsg,
          uiLang,
          activeListings,
          userRole,
          effectiveLat,
          effectiveLng,
          donorDraft,
          defaultKitchenLocation
        );
        res.json({ ...local, interactionId: null });
      }
    } catch (err) {
      console.error('Assistant chat error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to reach assistant right now.' });
    }
  });

  // Multilingual Voice Read-Aloud Synthesis (Gemini 3.8 TTS via v1beta, graceful browser speech fallback)
  app.post('/api/assistant/tts', rateLimit(25, 60_000), async (req, res) => {
    try {
      const { text, language } = req.body as { text?: string; language?: Language };
      const cleanText = sanitizeText(text || '', 450);
      if (!cleanText) {
        res.status(400).json({ error: 'Text required for speech synthesis.' });
        return;
      }

      if (!audioAi) {
        res.json({ fallbackToBrowserSpeech: true });
        return;
      }

      const bcp47: Record<Language, string> = {
        en: 'en-IN',
        hi: 'hi-IN',
        mr: 'mr-IN',
        gu: 'gu-IN',
      };
      const lang: Language =
        language === 'hi' || language === 'mr' || language === 'gu' ? language : 'en';

      try {
        const interaction = await withTimeout(
          audioAi.interactions.create({
            model: 'gemini-3.8-flash-lite-tts',
            input: [{ type: 'text', text: cleanText }],
            store: false,
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [{ voice: 'Kore', language: bcp47[lang] }],
            },
          }),
          3000,
          'assistant_tts'
        );

        const audioBlock = interaction.output_audio;

        if (audioBlock?.data) {
          res.json({
            audioBase64: audioBlock.data,
            mimeType: audioBlock.mime_type || 'audio/wav',
            fallbackToBrowserSpeech: false,
          });
          return;
        }
        res.json({ fallbackToBrowserSpeech: true });
      } catch {
        res.json({ fallbackToBrowserSpeech: true });
      }
    } catch {
      res.json({ fallbackToBrowserSpeech: true });
    }
  });

  // Server-side Smart Surplus Food Extraction (FR-4, FR-5)
  app.post('/api/gemini/extract-food', rateLimit(30, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const perm = canUserPerformAction(user, 'gemini:extract_food');
      if (!user || !perm.allowed) {
        res.status(user ? 403 : 401).json({ error: perm.reason || 'Verified Food Donors only.' });
        return;
      }

      const { text, manualMode } = req.body as { text?: string; manualMode?: boolean };
      const cleanInput = sanitizeText(text || '', 320);
      if (cleanInput.length < 3) {
        res.status(400).json({ error: 'Please type or speak a short surplus food description first.' });
        return;
      }

      let defaultLoc = 'Main Canteen Counter';
      if (user.orgId) {
        if (await isPostgresReady()) {
          const [org] = await getDb()
            .select({ privateServiceGate: organizations.privateServiceGate })
            .from(organizations)
            .where(eq(organizations.id, user.orgId))
            .limit(1);
          if (org?.privateServiceGate) defaultLoc = org.privateServiceGate;
        } else {
          const org = getMemoryState().organizations.find((o) => o.id === user.orgId);
          if (org?.privateServiceGate) defaultLoc = org.privateServiceGate;
        }
      }

      if (manualMode || !ai) {
        const localDraft = parseSurplusFoodLocal(cleanInput, defaultLoc);
        res.json({ draft: localDraft, fallbackUsed: true });
        return;
      }

      try {
        const interaction = await withTimeout(
          ai.interactions.create({
            model: 'gemini-4-hydrogen',
            input: `Extract structured surplus food batch metadata from this Mumbai kitchen update (English, Hindi, Marathi, Gujarati, or Hinglish) and translate dishName + locationNote cleanly into canonical English: "${cleanInput}"`,
            system_instruction:
              'You extract surplus Indian hospitality/canteen food details cleanly. ALWAYS output dishName and locationNote in clear canonical English (translating any Marathi, Hindi, Gujarati, or Hinglish words like "वरण भात" -> "Dal & Rice", "पोळी" -> "Chapati / Roti", "तांदूळ" -> "Steamed Rice", "गेट २" -> "Gate 2"). Never invent unsafe facts; infer standard allergens (dairy, gluten, nuts, soy) from traditional Indian dishes like paneer, roti, biryani, poha.',
            store: false,
            generation_config: { thinking_level: 'low' },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                dishName: { type: 'string' },
                portions: { type: 'integer' },
                weightKg: { type: 'number' },
                diet: { type: 'string', enum: ['veg', 'egg', 'non_veg', 'vegan'] },
                packaging: { type: 'string', enum: ['pre_packed', 'dabba', 'bulk_vessels'] },
                locationNote: { type: 'string' },
                expiresInMinutes: { type: 'integer' },
                allergens: {
                  type: 'array',
                  items: { type: 'string', enum: ['dairy', 'gluten', 'nuts', 'soy'] },
                },
              },
              required: [
                'dishName',
                'portions',
                'weightKg',
                'diet',
                'packaging',
                'locationNote',
                'expiresInMinutes',
                'allergens',
              ],
            },
          },
          }),
          4500,
          'extract_food'
        );

        const parsedJson = JSON.parse(interaction.output_text?.trim() || '{}') as Partial<ParsedFoodDraft>;
        const validAllergens = (Array.isArray(parsedJson.allergens) ? parsedJson.allergens : []).filter(
          (a): a is AllergenType => a === 'dairy' || a === 'gluten' || a === 'nuts' || a === 'soy'
        );
        const mergedAllergens = Array.from(
          new Set([...validAllergens, ...inferAllergensForDish(parsedJson.dishName || cleanInput)])
        );

        const draft: ParsedFoodDraft = {
          dishName: sanitizeText(parsedJson.dishName || cleanInput, 90),
          portions: Math.max(1, Math.min(500, Math.round(Number(parsedJson.portions) || 25))),
          weightKg: Math.max(0.5, Math.min(300, Number(parsedJson.weightKg) || 10)),
          diet:
            parsedJson.diet === 'egg' ||
            parsedJson.diet === 'non_veg' ||
            parsedJson.diet === 'vegan' ||
            parsedJson.diet === 'veg'
              ? parsedJson.diet
              : 'veg',
          packaging:
            parsedJson.packaging === 'dabba' ||
            parsedJson.packaging === 'bulk_vessels' ||
            parsedJson.packaging === 'pre_packed'
              ? parsedJson.packaging
              : 'pre_packed',
          locationNote: sanitizeText(parsedJson.locationNote || defaultLoc, 100),
          expiresInMinutes: Math.max(
            25,
            Math.min(360, Math.round(Number(parsedJson.expiresInMinutes) || 120))
          ),
          allergens: mergedAllergens,
          confidence: 'gemini',
          sanitizedSource: cleanInput,
        };
        res.json({ draft, fallbackUsed: false });
      } catch {
        const localDraft = parseSurplusFoodLocal(cleanInput, defaultLoc);
        res.json({ draft: localDraft, fallbackUsed: true });
      }
    } catch (err) {
      console.error('Extract food error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to process surplus food entry.' });
    }
  });

  // Multilingual Listing Auto-Translation
  app.post('/api/gemini/translate', rateLimit(30, 60_000), async (req, res) => {
    try {
      const { listingIds, targetLanguage } = req.body as {
        listingIds?: string[];
        targetLanguage?: Language;
      };
      if (
        !targetLanguage ||
        targetLanguage === 'en' ||
        !Array.isArray(listingIds) ||
        listingIds.length === 0
      ) {
        res.json({ translations: {} });
        return;
      }

      const safeIds = listingIds.filter((id): id is string => typeof id === 'string').slice(0, 30);
      if (safeIds.length === 0) {
        res.json({ translations: {} });
        return;
      }

      const pgReady = await isPostgresReady();
      const targets = pgReady
        ? await getDb().select().from(listings).where(inArray(listings.id, safeIds))
        : getMemoryState().listings.filter((l) => safeIds.includes(l.id));

      const missing = targets.filter((l) => !l.translations?.[targetLanguage]);
      const result: Record<string, { dishName: string; neighborhood: string; pickupNote: string }> = {};

      for (const l of targets) {
        const cached = l.translations?.[targetLanguage];
        if (cached) result[l.id] = cached;
      }

      if (missing.length > 0 && ai) {
        const langNames: Record<Exclude<Language, 'en'>, string> = {
          hi: 'Hindi (Devanagari)',
          mr: 'Marathi (Devanagari)',
          gu: 'Gujarati',
        };
        try {
          const itemsPayload = missing.slice(0, 15).map((l) => ({
            id: l.id,
            dishName: l.dishName,
            neighborhood: l.neighborhood,
            pickupNote: l.serviceGateInstructions,
          }));
          const interaction = await withTimeout(
            ai.interactions.create({
              model: 'gemini-4-hydrogen',
              input: `Translate these Mumbai surplus food listings naturally into ${langNames[targetLanguage]}: ${JSON.stringify(itemsPayload)}`,
              store: false,
              generation_config: { thinking_level: 'low' },
              response_format: {
                type: 'text',
                mime_type: 'application/json',
                schema: {
                  type: 'object',
                  properties: {
                    items: {
                      type: 'array',
                      items: {
                        type: 'object',
                        properties: {
                          id: { type: 'string' },
                          dishName: { type: 'string' },
                          neighborhood: { type: 'string' },
                          pickupNote: { type: 'string' },
                        },
                        required: ['id', 'dishName', 'neighborhood', 'pickupNote'],
                      },
                    },
                  },
                  required: ['items'],
                },
              },
            }),
            4500,
            'translate'
          );
          const parsed = JSON.parse(interaction.output_text?.trim() || '{"items":[]}') as {
            items?: Array<{ id: string; dishName: string; neighborhood: string; pickupNote: string }>;
          };
          for (const tr of parsed.items || []) {
            const targetRow = targets.find((l) => l.id === tr.id);
            if (targetRow) {
              const translatedEntry = {
                dishName: sanitizeText(tr.dishName, 120),
                neighborhood: sanitizeText(tr.neighborhood, 60),
                pickupNote: sanitizeText(tr.pickupNote, 120),
              };
              const nextTranslations = {
                ...(targetRow.translations || {}),
                [targetLanguage]: translatedEntry,
              };
              if (pgReady) {
                await getDb()
                  .update(listings)
                  .set({ translations: nextTranslations })
                  .where(eq(listings.id, targetRow.id));
              } else {
                targetRow.translations = nextTranslations;
              }
              result[tr.id] = translatedEntry;
            }
          }
        } catch {
          // Deterministic translator fills any remaining items cleanly below
        }
      }

      // Guarantee every requested listing has a translation even if offline or rate-limited
      let dirtyMemory = false;
      for (const l of targets) {
        if (!result[l.id]) {
          const fallbackEntry = translateListingFallback(l, targetLanguage);
          result[l.id] = fallbackEntry;
          const nextTranslations = {
            ...(l.translations || {}),
            [targetLanguage]: fallbackEntry,
          };
          if (pgReady) {
            await getDb()
              .update(listings)
              .set({ translations: nextTranslations })
              .where(eq(listings.id, l.id))
              .catch(() => undefined);
          } else {
            l.translations = nextTranslations;
            dirtyMemory = true;
          }
        }
      }
      if (dirtyMemory) schedulePersistMemoryState();

      res.json({ translations: result });
    } catch (err) {
      console.error('Translation error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Translation service temporarily unavailable.' });
    }
  });

  // Publish Donor Listing
  app.post('/api/listings', rateLimit(25, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const perm = canUserPerformAction(user, 'listing:publish');
      if (!user || !perm.allowed) {
        res.status(user ? 403 : 401).json({
          error: perm.reason || 'Donor authentication required to publish surplus batches.',
        });
        return;
      }

      const {
        dishName,
        portions,
        weightKg,
        diet,
        packaging,
        allergens,
        expiresInMinutes,
        venueMode,
        serviceGateInstructions,
        freshnessAttested,
        chefAllergenConfirmed,
      } = req.body as {
        dishName?: string;
        portions?: number;
        weightKg?: number;
        diet?: DietType;
        packaging?: PackagingType;
        allergens?: AllergenType[];
        expiresInMinutes?: number;
        venueMode?: 'open' | 'ngo_only';
        serviceGateInstructions?: string;
        freshnessAttested?: boolean;
        chefAllergenConfirmed?: boolean;
      };

      if (!freshnessAttested || !chefAllergenConfirmed) {
        res.status(400).json({
          error: 'Chef Allergen and Freshness sign-off is required before publishing.',
        });
        return;
      }

      const cleanDishRaw = sanitizeText(dishName || '', 100);
      const cleanGateRaw = sanitizeText(serviceGateInstructions || '', 140);
      const count = Math.round(Number(portions) || 0);
      const mins = Math.max(25, Math.min(360, Math.round(Number(expiresInMinutes) || 120)));

      if (cleanDishRaw.length < 3 || count < 1 || count > 500) {
        res.status(400).json({ error: 'Provide a valid dish name and portion count (1–500).' });
        return;
      }

      const pgReady = await isPostgresReady();
      let org: OrganizationRecord | undefined;
      if (user.orgId) {
        if (pgReady) {
          const [row] = await getDb()
            .select()
            .from(organizations)
            .where(eq(organizations.id, user.orgId))
            .limit(1);
          if (row) org = mapOrganizationRow(row);
        } else {
          org = getMemoryState().organizations.find((o) => o.id === user.orgId);
        }
      }

      // Normalize Marathi/Hindi/Gujarati submissions into canonical English for DB persistence
      const canonical = await ensureCanonicalEnglishBatchFields(
        cleanDishRaw,
        cleanGateRaw || org?.privateServiceGate || 'Kitchen Pickup Counter'
      );
      const cleanDish = canonical.dishName;
      const cleanGate = canonical.gateNote;

      const now = Date.now();
      const expiresAt = now + mins * 60_000;
      const gateLockAt = expiresAt - 15 * 60_000;
      const neighborhood = org?.neighborhood || user.neighborhood || 'Kandivali West';
      const fallbackCoords = NEIGHBORHOOD_DEFAULT_COORDS[neighborhood] || [19.2056, 72.8479];

      const newListing: FoodListing & { serviceGateInstructions: string } = {
        id: `lst-${crypto.randomUUID().slice(0, 8)}`,
        donorId: org?.id || user.id,
        donorName: org?.name || user.orgName || user.name,
        neighborhood,
        corridorZone: org?.corridorZone || resolveCorridorZone(neighborhood),
        venueMode:
          venueMode === 'ngo_only' || org?.type === 'donor_enterprise' ? 'ngo_only' : 'open',
        dishName: cleanDish,
        diet:
          diet === 'egg' || diet === 'non_veg' || diet === 'vegan'
            ? diet
            : 'veg',
        packaging:
          packaging === 'dabba' || packaging === 'bulk_vessels' ? packaging : 'pre_packed',
        allergens: Array.isArray(allergens)
          ? allergens.filter((a): a is AllergenType => ['dairy', 'gluten', 'nuts', 'soy'].includes(a))
          : [],
        totalPortions: count,
        remainingPortions: count,
        weightKg: Number((Number(weightKg) || count * 0.4).toFixed(1)),
        expiresAt,
        gateLockAt,
        freshnessAttested: true,
        chefAllergenConfirmed: true,
        serviceGateInstructions: cleanGate || org?.privateServiceGate || 'Kitchen Pickup Counter',
        coords3D: org?.coords3D || [-10, -10],
        geoLat: org?.geoLat ?? user.geoLat ?? fallbackCoords[0],
        geoLng: org?.geoLng ?? user.geoLng ?? fallbackCoords[1],
        imageUrl: resolveEditorialImageForDish(cleanDish, org?.id, org?.imageUrl),
        status: 'active',
        createdAt: now,
        waitlistCount: 0,
      };

      if (pgReady) {
        await getDb().insert(listings).values({
          id: newListing.id,
          donorId: newListing.donorId,
          donorName: newListing.donorName,
          neighborhood: newListing.neighborhood,
          corridorZone: newListing.corridorZone,
          venueMode: newListing.venueMode,
          dishName: newListing.dishName,
          diet: newListing.diet,
          packaging: newListing.packaging,
          allergens: newListing.allergens,
          totalPortions: newListing.totalPortions,
          remainingPortions: newListing.remainingPortions,
          weightKg: newListing.weightKg,
          expiresAt: newListing.expiresAt,
          gateLockAt: newListing.gateLockAt,
          freshnessAttested: true,
          chefAllergenConfirmed: true,
          serviceGateInstructions: newListing.serviceGateInstructions,
          coords3D: newListing.coords3D,
          geoLat: newListing.geoLat ?? null,
          geoLng: newListing.geoLng ?? null,
          imageUrl: newListing.imageUrl ?? null,
          status: 'active',
          createdAt: newListing.createdAt,
          waitlistCount: 0,
        });
      } else {
        getMemoryState().listings.unshift(newListing);
      }

      broadcastStateUpdate('listing_published');
      res.status(201).json({ listing: redactListingForViewer(newListing, user, []) });
    } catch (err) {
      console.error('Publish listing error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to publish surplus listing.' });
    }
  });

  // Donor Early Sold-Out Alert
  app.post('/api/listings/:id/sold-out', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const perm = canUserPerformAction(user, 'listing:sold_out');
      if (!user || !perm.allowed) {
        res.status(user ? 403 : 401).json({ error: perm.reason || 'Donor authentication required.' });
        return;
      }

      if (await isPostgresReady()) {
        const db = getDb();
        const [listing] = await db
          .select()
          .from(listings)
          .where(eq(listings.id, req.params.id))
          .limit(1);

        if (!listing || listing.donorId !== user.orgId) {
          res.status(404).json({ error: 'Listing not found for your kitchen.' });
          return;
        }

        await db.transaction(async (tx) => {
          await tx
            .update(listings)
            .set({ status: 'early_sold_out', remainingPortions: 0 })
            .where(eq(listings.id, listing.id));

          await tx
            .update(reservations)
            .set({
              lastPingMessage:
                'Kitchen Early Sold-Out Alert: Pot ran out early; please check live feed for nearest meal.',
            })
            .where(
              and(
                eq(reservations.listingId, listing.id),
                or(eq(reservations.status, 'reserved'), eq(reservations.status, 'en_route'))
              )
            );
        });
      } else {
        const mem = getMemoryState();
        const listing = mem.listings.find((l) => l.id === req.params.id);
        if (!listing || listing.donorId !== user.orgId) {
          res.status(404).json({ error: 'Listing not found for your kitchen.' });
          return;
        }
        listing.status = 'early_sold_out';
        listing.remainingPortions = 0;
        for (const r of mem.reservations) {
          if (r.listingId === listing.id && (r.status === 'reserved' || r.status === 'en_route')) {
            r.lastPingMessage =
              'Kitchen Early Sold-Out Alert: Pot ran out early; please check live feed for nearest meal.';
          }
        }
      }

      broadcastStateUpdate('early_sold_out');
      res.json({ ok: true });
    } catch (err) {
      console.error('Sold out error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to trigger early sold-out alert.' });
    }
  });

  // Fair Atomic Claim Locking Endpoint
  app.post('/api/claims', rateLimit(35, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const claimPerm = canUserPerformAction(user, 'claim:create');
      if (!user || !claimPerm.allowed) {
        res.status(user ? 403 : 401).json({
          error: claimPerm.reason || 'Please sign in as a Receiver or Verified NGO first.',
        });
        return;
      }

      const { listingId, portions, runnerName } = req.body as {
        listingId?: string;
        portions?: number;
        runnerName?: string;
      };
      if (!listingId) {
        res.status(400).json({ error: 'Meal listing ID is required.' });
        return;
      }

      const requested = Math.round(Number(portions) || 0);
      const pgReady = await isPostgresReady();

      let result: { status: number; body: Record<string, unknown> };

      if (pgReady) {
        const db = getDb();
        result = await db.transaction(async (tx) => {
          const now = Date.now();
          const [listingRow] = await tx
            .select()
            .from(listings)
            .where(eq(listings.id, listingId))
            .for('update');

          if (!listingRow) {
            return { status: 404, body: { error: 'Meal listing not found.' } };
          }

          const [freshUserRow] = await tx
            .select()
            .from(users)
            .where(eq(users.id, user.id))
            .limit(1);
          const currentUser = freshUserRow ? mapUserRow(freshUserRow) : user;

          const listing = mapListingRow(listingRow);
          const validation = validateClaimRequest(currentUser, listing, requested, now);
          if (!validation.allowed) {
            return { status: 400, body: { error: validation.reason } };
          }

          const atomic = applyAtomicClaim(listing, requested);
          if (!atomic.ok) {
            return { status: 409, body: { error: atomic.reason } };
          }

          await tx
            .update(listings)
            .set({
              remainingPortions: atomic.updatedListing.remainingPortions,
              status: atomic.updatedListing.status,
            })
            .where(eq(listings.id, listing.id));

          const [orgRow] = await tx
            .select()
            .from(organizations)
            .where(eq(organizations.id, listing.donorId))
            .limit(1);

          const codeSuffix = crypto.randomInt(1000, 9999);
          const pickupCode = `MFH-${codeSuffix}`;
          const resId = `res-${crypto.randomUUID().slice(0, 8)}`;

          const reservation: Reservation = {
            id: resId,
            listingId: listing.id,
            donorId: listing.donorId,
            donorName: listing.donorName,
            dishName: listing.dishName,
            neighborhood: listing.neighborhood,
            venueMode: listing.venueMode,
            claimerId: currentUser.id,
            claimerName: currentUser.name,
            claimerRole: currentUser.role === 'ngo' ? 'ngo' : 'individual',
            orgName: currentUser.orgName,
            portions: requested,
            pickupCode,
            qrPayload: `MANGAUD-FOODHELP|${resId}|${pickupCode}|${listing.donorId}|${requested}`,
            status: 'reserved',
            reservedAt: now,
            checkInDeadlineAt: now + CHECK_IN_WINDOW_MS,
            arrivalDeadlineAt: now + ARRIVAL_WINDOW_MS,
            serviceGateInstructions:
              listing.serviceGateInstructions || orgRow?.privateServiceGate || 'Main Counter',
            maskedDispatchPin: orgRow?.maskedLineCode || 'MFH-GATE',
            geoLat: listing.geoLat ?? orgRow?.geoLat ?? undefined,
            geoLng: listing.geoLng ?? orgRow?.geoLng ?? undefined,
            assignedRunnerName:
              currentUser.role === 'ngo'
                ? sanitizeText(runnerName || 'Field Runner Team A', 50)
                : undefined,
            transferUsed: false,
          };

          await tx.insert(reservations).values({
            id: reservation.id,
            listingId: reservation.listingId,
            donorId: reservation.donorId,
            donorName: reservation.donorName,
            dishName: reservation.dishName,
            neighborhood: reservation.neighborhood,
            venueMode: reservation.venueMode,
            claimerId: reservation.claimerId,
            claimerName: reservation.claimerName,
            claimerRole: reservation.claimerRole,
            orgName: reservation.orgName ?? null,
            portions: reservation.portions,
            pickupCode: reservation.pickupCode,
            qrPayload: reservation.qrPayload,
            status: reservation.status,
            reservedAt: reservation.reservedAt,
            checkInDeadlineAt: reservation.checkInDeadlineAt,
            arrivalDeadlineAt: reservation.arrivalDeadlineAt,
            serviceGateInstructions: reservation.serviceGateInstructions,
            maskedDispatchPin: reservation.maskedDispatchPin,
            geoLat: reservation.geoLat ?? null,
            geoLng: reservation.geoLng ?? null,
            assignedRunnerName: reservation.assignedRunnerName ?? null,
            transferUsed: false,
          });

          return { status: 201, body: { reservation } };
        });
      } else {
        const mem = getMemoryState();
        const now = Date.now();
        const listing = mem.listings.find((l) => l.id === listingId);
        if (!listing) {
          res.status(404).json({ error: 'Meal listing not found.' });
          return;
        }
        const currentUserRecord = mem.users.find((u) => u.id === user.id);
        const currentUser = currentUserRecord ? stripPasswordHash(currentUserRecord) : user;

        const validation = validateClaimRequest(currentUser, listing, requested, now);
        if (!validation.allowed) {
          res.status(400).json({ error: validation.reason });
          return;
        }

        const atomic = applyAtomicClaim(listing, requested);
        if (!atomic.ok) {
          res.status(409).json({ error: atomic.reason });
          return;
        }
        listing.remainingPortions = atomic.updatedListing.remainingPortions;
        listing.status = atomic.updatedListing.status;

        const org = mem.organizations.find((o) => o.id === listing.donorId);
        const codeSuffix = crypto.randomInt(1000, 9999);
        const pickupCode = `MFH-${codeSuffix}`;
        const resId = `res-${crypto.randomUUID().slice(0, 8)}`;

        const reservation: Reservation = {
          id: resId,
          listingId: listing.id,
          donorId: listing.donorId,
          donorName: listing.donorName,
          dishName: listing.dishName,
          neighborhood: listing.neighborhood,
          venueMode: listing.venueMode,
          claimerId: currentUser.id,
          claimerName: currentUser.name,
          claimerRole: currentUser.role === 'ngo' ? 'ngo' : 'individual',
          orgName: currentUser.orgName,
          portions: requested,
          pickupCode,
          qrPayload: `MANGAUD-FOODHELP|${resId}|${pickupCode}|${listing.donorId}|${requested}`,
          status: 'reserved',
          reservedAt: now,
          checkInDeadlineAt: now + CHECK_IN_WINDOW_MS,
          arrivalDeadlineAt: now + ARRIVAL_WINDOW_MS,
          serviceGateInstructions:
            listing.serviceGateInstructions || org?.privateServiceGate || 'Main Counter',
          maskedDispatchPin: org?.maskedLineCode || 'MFH-GATE',
          geoLat: listing.geoLat ?? org?.geoLat,
          geoLng: listing.geoLng ?? org?.geoLng,
          assignedRunnerName:
            currentUser.role === 'ngo'
              ? sanitizeText(runnerName || 'Field Runner Team A', 50)
              : undefined,
          transferUsed: false,
        };
        mem.reservations.unshift(reservation);
        result = { status: 201, body: { reservation } };
      }

      if (result.status === 201) {
        broadcastStateUpdate('claim_created');
      }
      res.status(result.status).json(result.body);
    } catch (err) {
      console.error('Claim creation error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to lock portions right now.' });
    }
  });

  // Waitlist join
  app.post('/api/listings/:id/waitlist', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const wlPerm = canUserPerformAction(user, 'waitlist:join');
      if (!user || !wlPerm.allowed) {
        res.status(user ? 403 : 401).json({
          error: wlPerm.reason || 'Sign in as Receiver or Verified NGO to join waitlist.',
        });
        return;
      }

      if (await isPostgresReady()) {
        const [updated] = await getDb()
          .update(listings)
          .set({ waitlistCount: sql`${listings.waitlistCount} + 1` })
          .where(eq(listings.id, req.params.id))
          .returning({ waitlistCount: listings.waitlistCount });

        if (!updated) {
          res.status(404).json({ error: 'Listing not found.' });
          return;
        }
        broadcastStateUpdate('waitlist_joined');
        res.json({ ok: true, waitlistCount: updated.waitlistCount });
        return;
      }

      const listing = getMemoryState().listings.find((l) => l.id === req.params.id);
      if (!listing) {
        res.status(404).json({ error: 'Listing not found.' });
        return;
      }
      listing.waitlistCount += 1;
      broadcastStateUpdate('waitlist_joined');
      res.json({ ok: true, waitlistCount: listing.waitlistCount });
    } catch (err) {
      console.error('Waitlist error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to join waitlist.' });
    }
  });

  // Pass Actions (Check-In, Cancel, Transfer, Temp Reject, Breakdown Reassign)
  app.post('/api/claims/:id/action', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      if (!user || user.verificationStatus === 'suspended') {
        res.status(user ? 403 : 401).json({ error: 'Authorized account required.' });
        return;
      }

      const { action, targetName, tempCelsius, reason } = req.body as {
        action?: 'checkin' | 'cancel' | 'transfer' | 'reject_temp' | 'breakdown_reassign';
        targetName?: string;
        tempCelsius?: number;
        reason?: string;
      };

      const pgReady = await isPostgresReady();
      let outcome: { status: number; body: Record<string, unknown> };

      if (pgReady) {
        const db = getDb();
        outcome = await db.transaction(async (tx) => {
          const [row] = await tx
            .select()
            .from(reservations)
            .where(eq(reservations.id, req.params.id))
            .for('update');

          if (!row) {
            return { status: 404, body: { error: 'Pickup pass not found.' } };
          }
          if (row.claimerId !== user.id && user.role !== 'admin') {
            return { status: 403, body: { error: 'Not authorized to modify this pickup pass.' } };
          }
          if (row.status === 'collected' || row.status === 'cancelled' || row.status === 'no_show') {
            return { status: 400, body: { error: 'This pickup pass is already closed.' } };
          }

          const reservation = mapReservationRow(row);
          const now = Date.now();

          if (action === 'checkin') {
            reservation.status = 'en_route';
            reservation.checkedInAt = now;
            reservation.lastPingMessage = 'Checked in: On the way to service gate.';

            await tx
              .update(reservations)
              .set({
                status: 'en_route',
                checkedInAt: now,
                lastPingMessage: reservation.lastPingMessage,
              })
              .where(eq(reservations.id, reservation.id));
          } else if (action === 'cancel') {
            reservation.status = 'cancelled';
            reservation.lastPingMessage =
              'Cancelled early without penalty. Portions returned to live feed.';

            await tx
              .update(reservations)
              .set({
                status: 'cancelled',
                lastPingMessage: reservation.lastPingMessage,
              })
              .where(eq(reservations.id, reservation.id));

            const [listingRow] = await tx
              .select()
              .from(listings)
              .where(eq(listings.id, reservation.listingId))
              .for('update');

            if (
              listingRow &&
              listingRow.expiresAt > now &&
              listingRow.status !== 'early_sold_out'
            ) {
              await tx
                .update(listings)
                .set({
                  remainingPortions: listingRow.remainingPortions + reservation.portions,
                  status: 'active',
                })
                .where(eq(listings.id, listingRow.id));
            }
          } else if (action === 'transfer') {
            const cleanTarget = sanitizeText(targetName || '', 50);
            if (cleanTarget.length < 2) {
              return {
                status: 400,
                body: { error: 'Provide recipient name or NGO volunteer name.' },
              };
            }
            if (reservation.claimerRole === 'individual') {
              if (reservation.transferUsed) {
                return { status: 400, body: { error: 'Individual passes can only be transferred once.' } };
              }
              reservation.transferUsed = true;
              reservation.transferredToName = cleanTarget;
              reservation.lastPingMessage = `Transferred once to ${cleanTarget}.`;

              await tx
                .update(reservations)
                .set({
                  transferUsed: true,
                  transferredToName: cleanTarget,
                  lastPingMessage: reservation.lastPingMessage,
                })
                .where(eq(reservations.id, reservation.id));
            } else {
              reservation.assignedRunnerName = `${cleanTarget} (${reservation.orgName || 'NGO'})`;
              reservation.lastPingMessage = `Reassigned internally to ${cleanTarget}.`;

              await tx
                .update(reservations)
                .set({
                  assignedRunnerName: reservation.assignedRunnerName,
                  lastPingMessage: reservation.lastPingMessage,
                })
                .where(eq(reservations.id, reservation.id));
            }
          } else if (action === 'reject_temp') {
            const safetyPerm = canUserPerformAction(user, 'pass:reject_temp');
            if (!safetyPerm.allowed) {
              return { status: 403, body: { error: safetyPerm.reason || 'Gate temperature rejection is for Verified NGOs.' } };
            }
            const tempVal = Number(tempCelsius);
            if (!Number.isFinite(tempVal) || tempVal < -20 || tempVal > 120) {
              return { status: 400, body: { error: 'Provide a valid temperature reading between -20°C and 120°C.' } };
            }
            reservation.status = 'rejected_temp';
            reservation.tempCheckCelsius = Number(tempVal.toFixed(1));
            reservation.rejectionReason = sanitizeText(
              reason || `Unsafe arrival temperature logged (${reservation.tempCheckCelsius}°C)`,
              140
            );

            await tx
              .update(reservations)
              .set({
                status: 'rejected_temp',
                tempCheckCelsius: reservation.tempCheckCelsius,
                rejectionReason: reservation.rejectionReason,
              })
              .where(eq(reservations.id, reservation.id));

            await tx.insert(incidents).values({
              id: `inc-${crypto.randomUUID().slice(0, 8)}`,
              type: 'temp_rejection',
              severity: 'critical',
              actorName: reservation.orgName || reservation.claimerName,
              targetName: reservation.donorName,
              summary: `${reservation.rejectionReason} — Zero reliability penalty to NGO.`,
              createdAt: now,
              resolved: false,
            });
          } else if (action === 'breakdown_reassign') {
            const safetyPerm = canUserPerformAction(user, 'pass:breakdown_reassign');
            if (!safetyPerm.allowed) {
              return { status: 403, body: { error: safetyPerm.reason || 'Transit breakdown handoff is for Verified NGO teams.' } };
            }
            if (reservation.status === 'reassigned') {
              return { status: 400, body: { error: 'This pickup has already been reassigned to a backup van.' } };
            }
            const backupTeam = reservation.orgName?.includes('Roti Bank')
              ? 'Mumbai Annadaan Foundation (Backup Van #2)'
              : 'Roti Bank Kandivali Chapter (Rapid Van #1)';
            reservation.status = 'reassigned';
            reservation.reassignedToTeam = backupTeam;
            reservation.assignedRunnerName = backupTeam;
            reservation.lastPingMessage = `Vehicle breakdown alert routed immediately to ${backupTeam}.`;

            await tx
              .update(reservations)
              .set({
                status: 'reassigned',
                reassignedToTeam: backupTeam,
                assignedRunnerName: backupTeam,
                lastPingMessage: reservation.lastPingMessage,
              })
              .where(eq(reservations.id, reservation.id));

            await tx.insert(incidents).values({
              id: `inc-${crypto.randomUUID().slice(0, 8)}`,
              type: 'breakdown_handoff',
              severity: 'warning',
              actorName: reservation.orgName || reservation.claimerName,
              targetName: backupTeam,
              summary: `Transit vehicle breakdown triggered immediate handoff for ${reservation.portions} portions from ${reservation.donorName}.`,
              createdAt: now,
              resolved: true,
            });
          } else {
            return { status: 400, body: { error: 'Unsupported pass action.' } };
          }

          return { status: 200, body: { reservation } };
        });
      } else {
        const mem = getMemoryState();
        const reservation = mem.reservations.find((r) => r.id === req.params.id);
        if (!reservation) {
          res.status(404).json({ error: 'Pickup pass not found.' });
          return;
        }
        if (reservation.claimerId !== user.id && user.role !== 'admin') {
          res.status(403).json({ error: 'Not authorized to modify this pickup pass.' });
          return;
        }
        if (
          reservation.status === 'collected' ||
          reservation.status === 'cancelled' ||
          reservation.status === 'no_show'
        ) {
          res.status(400).json({ error: 'This pickup pass is already closed.' });
          return;
        }

        const now = Date.now();
        if (action === 'checkin') {
          reservation.status = 'en_route';
          reservation.checkedInAt = now;
          reservation.lastPingMessage = 'Checked in: On the way to service gate.';
        } else if (action === 'cancel') {
          reservation.status = 'cancelled';
          reservation.lastPingMessage =
            'Cancelled early without penalty. Portions returned to live feed.';
          const l = mem.listings.find((x) => x.id === reservation.listingId);
          if (l && l.expiresAt > now && l.status !== 'early_sold_out') {
            l.remainingPortions += reservation.portions;
            l.status = 'active';
          }
        } else if (action === 'transfer') {
          const cleanTarget = sanitizeText(targetName || '', 50);
          if (cleanTarget.length < 2) {
            res.status(400).json({ error: 'Provide recipient name or NGO volunteer name.' });
            return;
          }
          if (reservation.claimerRole === 'individual') {
            if (reservation.transferUsed) {
              res.status(400).json({ error: 'Individual passes can only be transferred once.' });
              return;
            }
            reservation.transferUsed = true;
            reservation.transferredToName = cleanTarget;
            reservation.lastPingMessage = `Transferred once to ${cleanTarget}.`;
          } else {
            reservation.assignedRunnerName = `${cleanTarget} (${reservation.orgName || 'NGO'})`;
            reservation.lastPingMessage = `Reassigned internally to ${cleanTarget}.`;
          }
        } else if (action === 'reject_temp') {
          const safetyPerm = canUserPerformAction(user, 'pass:reject_temp');
          if (!safetyPerm.allowed) {
            res.status(403).json({ error: safetyPerm.reason || 'Gate temperature rejection is for Verified NGOs.' });
            return;
          }
          const tempVal = Number(tempCelsius);
          if (!Number.isFinite(tempVal) || tempVal < -20 || tempVal > 120) {
            res.status(400).json({ error: 'Provide a valid temperature reading between -20°C and 120°C.' });
            return;
          }
          reservation.status = 'rejected_temp';
          reservation.tempCheckCelsius = Number(tempVal.toFixed(1));
          reservation.rejectionReason = sanitizeText(
            reason || `Unsafe arrival temperature logged (${reservation.tempCheckCelsius}°C)`,
            140
          );
          mem.incidents.unshift({
            id: `inc-${crypto.randomUUID().slice(0, 8)}`,
            type: 'temp_rejection',
            severity: 'critical',
            actorName: reservation.orgName || reservation.claimerName,
            targetName: reservation.donorName,
            summary: `${reservation.rejectionReason} — Zero reliability penalty to NGO.`,
            createdAt: now,
            resolved: false,
          });
        } else if (action === 'breakdown_reassign') {
          const safetyPerm = canUserPerformAction(user, 'pass:breakdown_reassign');
          if (!safetyPerm.allowed) {
            res.status(403).json({ error: safetyPerm.reason || 'Transit breakdown handoff is for Verified NGO teams.' });
            return;
          }
          if (reservation.status === 'reassigned') {
            res.status(400).json({ error: 'This pickup has already been reassigned to a backup van.' });
            return;
          }
          const backupTeam = reservation.orgName?.includes('Roti Bank')
            ? 'Mumbai Annadaan Foundation (Backup Van #2)'
            : 'Roti Bank Kandivali Chapter (Rapid Van #1)';
          reservation.status = 'reassigned';
          reservation.reassignedToTeam = backupTeam;
          reservation.assignedRunnerName = backupTeam;
          reservation.lastPingMessage = `Vehicle breakdown alert routed immediately to ${backupTeam}.`;
          mem.incidents.unshift({
            id: `inc-${crypto.randomUUID().slice(0, 8)}`,
            type: 'breakdown_handoff',
            severity: 'warning',
            actorName: reservation.orgName || reservation.claimerName,
            targetName: backupTeam,
            summary: `Transit vehicle breakdown triggered immediate handoff for ${reservation.portions} portions from ${reservation.donorName}.`,
            createdAt: now,
            resolved: true,
          });
        } else {
          res.status(400).json({ error: 'Unsupported pass action.' });
          return;
        }
        outcome = { status: 200, body: { reservation } };
      }

      if (outcome.status === 200) {
        broadcastStateUpdate(`pass_${action}`);
      }
      res.status(outcome.status).json(outcome.body);
    } catch (err) {
      console.error('Pass action error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to update pickup pass.' });
    }
  });

  // Donor Handoff Verification
  app.post('/api/donor/verify-handoff', rateLimit(30, 60_000), async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const handoffPerm = canUserPerformAction(user, 'donor:verify_handoff');
      if (!user || !handoffPerm.allowed) {
        res.status(user ? 403 : 401).json({ error: handoffPerm.reason || 'Food Donor verification required.' });
        return;
      }

      const { pickupCode, actualPortions } = req.body as {
        pickupCode?: string;
        actualPortions?: number;
      };
      const rawInput = sanitizeText(pickupCode || '', 120);
      if (!rawInput) {
        res.status(400).json({ error: 'Enter the 4-digit PIN or scan the QR pass first.' });
        return;
      }

      if (await isPostgresReady()) {
        const db = getDb();
        const result = await db.transaction(async (tx) => {
          const openRows = await tx
            .select()
            .from(reservations)
            .where(
              and(
                eq(reservations.donorId, user.orgId!),
                or(
                  eq(reservations.status, 'reserved'),
                  eq(reservations.status, 'en_route'),
                  eq(reservations.status, 'reassigned')
                )
              )
            )
            .for('update');

          const mappedOpen = openRows.map(mapReservationRow);
          const matchResult = matchPickupCodeCandidates(rawInput, mappedOpen);

          if (matchResult.status === 'ambiguous') {
            return {
              status: 409,
              body: {
                error:
                  'Multiple active passes share those 4 digits — please include the prefix (e.g. MFH-2021) or scan the QR.',
              },
            };
          }
          if (matchResult.status === 'not_found') {
            return {
              status: 404,
              body: { error: 'Active pickup pass not found for this code at your kitchen.' },
            };
          }

          const reservation = matchResult.reservation;
          const finalCount = Math.max(
            1,
            Math.min(500, Math.round(Number(actualPortions) || reservation.portions))
          );
          const collectedAt = Date.now();
          reservation.status = 'collected';
          reservation.collectedAt = collectedAt;
          reservation.actualPortionsDelivered = finalCount;
          reservation.lastPingMessage = `Handoff verified (${finalCount} portions collected).`;

          await tx
            .update(reservations)
            .set({
              status: 'collected',
              collectedAt,
              actualPortionsDelivered: finalCount,
              lastPingMessage: reservation.lastPingMessage,
            })
            .where(eq(reservations.id, reservation.id));

          const kgSaved = Number((finalCount * 0.4).toFixed(1));
          const co2Saved = Number((kgSaved * 2.5).toFixed(1));

          await tx
            .update(impactTotals)
            .set({
              mealsSaved: sql`${impactTotals.mealsSaved} + ${finalCount}`,
              weightRescuedKg: sql`${impactTotals.weightRescuedKg} + ${kgSaved}`,
              co2PreventedKg: sql`${impactTotals.co2PreventedKg} + ${co2Saved}`,
            })
            .where(eq(impactTotals.id, 1));

          return { status: 200, body: { reservation } };
        });

        if (result.status !== 200) {
          res.status(result.status).json(result.body);
          return;
        }

        const [listingRows, orgRows, collectedRows] = await Promise.all([
          db.select().from(listings),
          db.select().from(organizations),
          db
            .select({
              donorId: reservations.donorId,
              portions: reservations.portions,
              actualPortionsDelivered: reservations.actualPortionsDelivered,
            })
            .from(reservations)
            .where(eq(reservations.status, 'collected')),
        ]);

        broadcastStateUpdate('handoff_collected');
        res.json({
          reservation: result.body.reservation,
          impact: buildImpactMetrics(
            orgRows.map(mapOrganizationRow),
            listingRows.map(mapListingRow),
            collectedRows
          ),
        });
        return;
      }

      const mem = getMemoryState();
      const openMem = mem.reservations.filter(
        (r) =>
          r.donorId === user.orgId &&
          (r.status === 'reserved' || r.status === 'en_route' || r.status === 'reassigned')
      );
      const memMatch = matchPickupCodeCandidates(rawInput, openMem);
      if (memMatch.status === 'ambiguous') {
        res.status(409).json({
          error:
            'Multiple active passes share those 4 digits — please include the prefix or scan the QR.',
        });
        return;
      }
      if (memMatch.status === 'not_found') {
        res.status(404).json({ error: 'Active pickup pass not found for this code at your kitchen.' });
        return;
      }
      const reservation = memMatch.reservation;
      const finalCount = Math.max(
        1,
        Math.min(500, Math.round(Number(actualPortions) || reservation.portions))
      );
      reservation.status = 'collected';
      reservation.collectedAt = Date.now();
      reservation.actualPortionsDelivered = finalCount;
      reservation.lastPingMessage = `Handoff verified (${finalCount} portions collected).`;

      const kgSaved = Number((finalCount * 0.4).toFixed(1));
      const co2Saved = Number((kgSaved * 2.5).toFixed(1));
      mem.impact.mealsSaved += finalCount;
      mem.impact.weightRescuedKg = Number((mem.impact.weightRescuedKg + kgSaved).toFixed(1));
      mem.impact.co2PreventedKg = Number((mem.impact.co2PreventedKg + co2Saved).toFixed(1));

      broadcastStateUpdate('handoff_collected');
      res.json({
        reservation,
        impact: buildImpactMetrics(
          mem.organizations,
          mem.listings,
          mem.reservations
            .filter((r) => r.status === 'collected')
            .map((r) => ({
              donorId: r.donorId,
              portions: r.portions,
              actualPortionsDelivered: r.actualPortionsDelivered ?? null,
            }))
        ),
      });
    } catch (err) {
      console.error('Verify handoff error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to verify handoff code.' });
    }
  });

  // Trust Admin Governance
  app.post('/api/admin/organizations/:id/status', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const adminPerm = canUserPerformAction(user, 'admin:org_status');
      if (!user || !adminPerm.allowed) {
        res.status(user ? 403 : 401).json({ error: adminPerm.reason || 'Trust Admin clearance required.' });
        return;
      }

      const { status } = req.body as { status?: 'verified' | 'pending' | 'suspended' };
      if (status !== 'verified' && status !== 'pending' && status !== 'suspended') {
        res.status(400).json({ error: 'Invalid verification status.' });
        return;
      }

      let updatedOrg: OrganizationRecord | null = null;

      if (await isPostgresReady()) {
        const db = getDb();
        updatedOrg = await db.transaction(async (tx) => {
          const [orgRow] = await tx
            .update(organizations)
            .set({ verificationStatus: status })
            .where(eq(organizations.id, req.params.id))
            .returning();

          if (!orgRow) return null;

          await tx
            .update(users)
            .set({ verificationStatus: status })
            .where(eq(users.orgId, orgRow.id));

          await tx.insert(incidents).values({
            id: `inc-${crypto.randomUUID().slice(0, 8)}`,
            type: status === 'suspended' ? 'abuse_flag' : 'kyc_action',
            severity: status === 'suspended' ? 'critical' : 'info',
            actorName: user.name,
            targetName: orgRow.name,
            summary:
              status === 'verified'
                ? `Approved registration & hygiene verification for ${orgRow.name}.`
                : status === 'suspended'
                ? `Suspended ${orgRow.name} under anti-reselling & safety governance.`
                : `Set ${orgRow.name} back to pending review.`,
            createdAt: Date.now(),
            resolved: true,
          });

          return mapOrganizationRow(orgRow);
        });
      } else {
        const mem = getMemoryState();
        const org = mem.organizations.find((o) => o.id === req.params.id);
        if (org) {
          org.verificationStatus = status;
          for (const u of mem.users) {
            if (u.orgId === org.id) u.verificationStatus = status;
          }
          mem.incidents.unshift({
            id: `inc-${crypto.randomUUID().slice(0, 8)}`,
            type: status === 'suspended' ? 'abuse_flag' : 'kyc_action',
            severity: status === 'suspended' ? 'critical' : 'info',
            actorName: user.name,
            targetName: org.name,
            summary:
              status === 'verified'
                ? `Approved registration & hygiene verification for ${org.name}.`
                : status === 'suspended'
                ? `Suspended ${org.name} under anti-reselling & safety governance.`
                : `Set ${org.name} back to pending review.`,
            createdAt: Date.now(),
            resolved: true,
          });
          updatedOrg = org;
        }
      }

      if (!updatedOrg) {
        res.status(404).json({ error: 'Organization not found.' });
        return;
      }

      broadcastStateUpdate('admin_org_status');
      res.json({ organization: updatedOrg });
    } catch (err) {
      console.error('Admin org status error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to update organization status.' });
    }
  });

  app.post('/api/admin/incidents/:id/resolve', async (req, res) => {
    try {
      const user = await getAuthenticatedUser(req);
      const adminPerm = canUserPerformAction(user, 'admin:incident_resolve');
      if (!user || !adminPerm.allowed) {
        res.status(user ? 403 : 401).json({ error: adminPerm.reason || 'Admin clearance required.' });
        return;
      }

      if (await isPostgresReady()) {
        const [updated] = await getDb()
          .update(incidents)
          .set({ resolved: true })
          .where(eq(incidents.id, req.params.id))
          .returning();

        if (!updated) {
          res.status(404).json({ error: 'Incident log not found.' });
          return;
        }
        broadcastStateUpdate('admin_incident_resolved');
        res.json({ incident: mapIncidentRow(updated) });
        return;
      }

      const inc = getMemoryState().incidents.find((i) => i.id === req.params.id);
      if (!inc) {
        res.status(404).json({ error: 'Incident log not found.' });
        return;
      }
      inc.resolved = true;
      broadcastStateUpdate('admin_incident_resolved');
      res.json({ incident: inc });
    } catch (err) {
      console.error('Resolve incident error:', err instanceof Error ? err.message : String(err));
      res.status(500).json({ error: 'Unable to resolve incident log.' });
    }
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/api/live/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  attachLiveVoiceWebSocket(wss, {
    liveAi: audioAi,
    getActiveListings: getActiveListingsSnapshot,
    resolveUserById: getUserById,
  });

  // Mount Vite middleware in development, static dist in production
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: {
          server: httpServer,
          path: '/__vite_hmr',
        },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Mangaud-FoodHelp listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Mangaud-FoodHelp server:', err);
  process.exit(1);
});
