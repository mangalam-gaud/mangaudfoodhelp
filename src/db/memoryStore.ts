import fs from 'node:fs';
import path from 'node:path';
import { buildInitialSeedData, type SeedUserRecord } from './seed.ts';
import type {
  FoodListing,
  IncidentLog,
  OrganizationRecord,
  Reservation,
} from '../types/secondserve';

export interface MemorySession {
  token: string;
  userId: string;
  expiresAt: number;
}

export interface MemoryDatabaseState {
  organizations: OrganizationRecord[];
  users: SeedUserRecord[];
  sessions: MemorySession[];
  listings: Array<FoodListing & { serviceGateInstructions: string }>;
  reservations: Reservation[];
  incidents: IncidentLog[];
  impact: {
    id: number;
    mealsSaved: number;
    weightRescuedKg: number;
    co2PreventedKg: number;
  };
}

const SNAPSHOT_DIR = path.resolve(process.cwd(), '.data');
const SNAPSHOT_PATH = path.join(SNAPSHOT_DIR, 'secondserve-state.json');

let state: MemoryDatabaseState | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

function isValidSnapshot(parsed: unknown): parsed is MemoryDatabaseState {
  if (!parsed || typeof parsed !== 'object') return false;
  const obj = parsed as Partial<MemoryDatabaseState>;
  return (
    Array.isArray(obj.organizations) &&
    Array.isArray(obj.users) &&
    Array.isArray(obj.sessions) &&
    Array.isArray(obj.listings) &&
    Array.isArray(obj.reservations) &&
    Array.isArray(obj.incidents) &&
    Boolean(obj.impact && typeof obj.impact.mealsSaved === 'number')
  );
}

function hydrateFromDisk(): MemoryDatabaseState | null {
  try {
    if (!fs.existsSync(SNAPSHOT_PATH)) return null;
    const raw = fs.readFileSync(SNAPSHOT_PATH, 'utf-8');
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidSnapshot(parsed)) return null;

    const now = Date.now();
    // Prune expired sessions and ensure at least active baseline if all demo batches expired
    parsed.sessions = parsed.sessions.filter((s) => s.expiresAt > now);
    const activeCount = parsed.listings.filter(
      (l) => l.status === 'active' && l.remainingPortions > 0 && l.expiresAt > now
    ).length;
    if (activeCount === 0) {
      const freshSeed = buildInitialSeedData(now);
      const existingIds = new Set(parsed.listings.map((l) => l.id));
      for (const item of freshSeed.listings) {
        if (!existingIds.has(item.id)) {
          parsed.listings.push(item);
        } else {
          // Refresh seeded demo batches when expired in preview mode
          const idx = parsed.listings.findIndex((l) => l.id === item.id);
          if (idx !== -1 && parsed.listings[idx].expiresAt <= now) {
            parsed.listings[idx] = item;
          }
        }
      }
    }
    const hasEgg = parsed.listings.some((l) => l.diet === 'egg' && l.status === 'active' && l.expiresAt > now);
    if (!hasEgg) {
      const freshSeed = buildInitialSeedData(now);
      const eggSeed = freshSeed.listings.find((l) => l.id === 'lst-malad-egg-bhurji');
      if (eggSeed && !parsed.listings.some((l) => l.id === eggSeed.id)) {
        parsed.listings.push(eggSeed);
      }
    }

    const seedRef = buildInitialSeedData(now);
    const seedOrgImg = new Map(seedRef.organizations.map((o) => [o.id, o.imageUrl]));
    const seedLstImg = new Map(seedRef.listings.map((l) => [l.id, l.imageUrl]));
    const validAssets = new Set([
      '/src/assets/images/dish_veg_thali_1797407680646.jpg',
      '/src/assets/images/dish_kanda_poha_1797407682040.jpg',
      '/src/assets/images/dish_moong_khichdi_1797407682618.jpg',
      '/src/assets/images/dish_saffron_pulao_1797407681362.jpg',
      '/src/assets/images/dish_banquet_biryani_1797407681799.jpg',
      '/src/assets/images/hero_mumbai_editorial_1797407682607.jpg',
    ]);
    for (const org of parsed.organizations) {
      const targetImg = seedOrgImg.get(org.id);
      if (targetImg && (!org.imageUrl || !validAssets.has(org.imageUrl))) {
        org.imageUrl = targetImg;
      }
    }
    for (const lst of parsed.listings) {
      const targetImg = seedLstImg.get(lst.id);
      if (targetImg && (!lst.imageUrl || !validAssets.has(lst.imageUrl))) {
        lst.imageUrl = targetImg;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

export function persistMemoryStateNow(): void {
  if (!state) return;
  try {
    if (!fs.existsSync(SNAPSHOT_DIR)) {
      fs.mkdirSync(SNAPSHOT_DIR, { recursive: true });
    }
    fs.writeFileSync(SNAPSHOT_PATH, JSON.stringify(state, null, 2), 'utf-8');
  } catch {
    // Non-fatal in read-only environments
  }
}

export function schedulePersistMemoryState(): void {
  if (!state) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    persistMemoryStateNow();
  }, 150);
}

export function getMemoryState(): MemoryDatabaseState {
  if (!state) {
    state = hydrateFromDisk();
  }
  if (!state) {
    const seed = buildInitialSeedData();
    state = {
      organizations: seed.organizations,
      users: seed.users,
      sessions: [],
      listings: seed.listings,
      reservations: [],
      incidents: seed.incidents,
      impact: seed.impact,
    };
    persistMemoryStateNow();
  }
  return state;
}
