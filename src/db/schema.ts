import {
  bigint,
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  text,
} from 'drizzle-orm/pg-core';
import type {
  AllergenType,
  DietType,
  IncidentLog,
  Language,
  ListingStatus,
  OrganizationRecord,
  PackagingType,
  ReservationStatus,
  TranslatedFields,
  UserRole,
  VenueMode,
  VerificationStatus,
} from '../types/secondserve';

export const organizations = pgTable('organizations', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  type: text('type').$type<OrganizationRecord['type']>().notNull(),
  neighborhood: text('neighborhood').notNull(),
  corridorZone: text('corridor_zone').$type<OrganizationRecord['corridorZone']>().notNull(),
  darpanId: text('darpan_id'),
  hygieneCertId: text('hygiene_cert_id'),
  verificationStatus: text('verification_status').$type<VerificationStatus>().notNull(),
  reliabilityScore: integer('reliability_score').notNull().default(95),
  coords3D: jsonb('coords_3d').$type<[number, number]>().notNull(),
  geoLat: doublePrecision('geo_lat'),
  geoLng: doublePrecision('geo_lng'),
  publicLandmark: text('public_landmark').notNull(),
  privateServiceGate: text('private_service_gate').notNull(),
  maskedLineCode: text('masked_line_code').notNull(),
  imageUrl: text('image_url'),
});

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  role: text('role').$type<UserRole>().notNull(),
  orgId: text('org_id').references(() => organizations.id, { onDelete: 'set null' }),
  orgName: text('org_name'),
  verificationStatus: text('verification_status').$type<VerificationStatus>().notNull(),
  noShowCount: integer('no_show_count').notNull().default(0),
  cooldownUntil: bigint('cooldown_until', { mode: 'number' }),
  preferredLanguage: text('preferred_language').$type<Language>().notNull().default('en'),
  phone: text('phone'),
  dob: text('dob'),
  neighborhood: text('neighborhood'),
  geoLat: doublePrecision('geo_lat'),
  geoLng: doublePrecision('geo_lng'),
  avatarUrl: text('avatar_url'),
  undertakingAcceptedAt: bigint('undertaking_accepted_at', { mode: 'number' }),
  totpEnabled: boolean('totp_enabled').notNull().default(false),
  totpSecret: text('totp_secret'),
  totpPendingSecret: text('totp_pending_secret'),
  totpBackupCodes: jsonb('totp_backup_codes').$type<string[]>().notNull().default([]),
});

export const sessions = pgTable('sessions', {
  token: text('token').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
});

export const listings = pgTable('listings', {
  id: text('id').primaryKey(),
  donorId: text('donor_id')
    .notNull()
    .references(() => organizations.id, { onDelete: 'cascade' }),
  donorName: text('donor_name').notNull(),
  neighborhood: text('neighborhood').notNull(),
  corridorZone: text('corridor_zone').$type<OrganizationRecord['corridorZone']>().notNull(),
  venueMode: text('venue_mode').$type<VenueMode>().notNull(),
  dishName: text('dish_name').notNull(),
  diet: text('diet').$type<DietType>().notNull(),
  packaging: text('packaging').$type<PackagingType>().notNull(),
  allergens: jsonb('allergens').$type<AllergenType[]>().notNull().default([]),
  totalPortions: integer('total_portions').notNull(),
  remainingPortions: integer('remaining_portions').notNull(),
  weightKg: doublePrecision('weight_kg').notNull(),
  expiresAt: bigint('expires_at', { mode: 'number' }).notNull(),
  gateLockAt: bigint('gate_lock_at', { mode: 'number' }).notNull(),
  freshnessAttested: boolean('freshness_attested').notNull().default(false),
  chefAllergenConfirmed: boolean('chef_allergen_confirmed').notNull().default(false),
  serviceGateInstructions: text('service_gate_instructions').notNull(),
  coords3D: jsonb('coords_3d').$type<[number, number]>().notNull(),
  geoLat: doublePrecision('geo_lat'),
  geoLng: doublePrecision('geo_lng'),
  imageUrl: text('image_url'),
  status: text('status').$type<ListingStatus>().notNull().default('active'),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  waitlistCount: integer('waitlist_count').notNull().default(0),
  translations: jsonb('translations').$type<Partial<Record<Language, TranslatedFields>>>(),
});

export const reservations = pgTable('reservations', {
  id: text('id').primaryKey(),
  listingId: text('listing_id')
    .notNull()
    .references(() => listings.id, { onDelete: 'cascade' }),
  donorId: text('donor_id').notNull(),
  donorName: text('donor_name').notNull(),
  dishName: text('dish_name').notNull(),
  neighborhood: text('neighborhood').notNull(),
  venueMode: text('venue_mode').$type<VenueMode>().notNull(),
  claimerId: text('claimer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  claimerName: text('claimer_name').notNull(),
  claimerRole: text('claimer_role').$type<'individual' | 'ngo'>().notNull(),
  orgName: text('org_name'),
  portions: integer('portions').notNull(),
  actualPortionsDelivered: integer('actual_portions_delivered'),
  pickupCode: text('pickup_code').notNull(),
  qrPayload: text('qr_payload').notNull(),
  status: text('status').$type<ReservationStatus>().notNull(),
  reservedAt: bigint('reserved_at', { mode: 'number' }).notNull(),
  checkInDeadlineAt: bigint('check_in_deadline_at', { mode: 'number' }).notNull(),
  arrivalDeadlineAt: bigint('arrival_deadline_at', { mode: 'number' }).notNull(),
  checkedInAt: bigint('checked_in_at', { mode: 'number' }),
  collectedAt: bigint('collected_at', { mode: 'number' }),
  serviceGateInstructions: text('service_gate_instructions').notNull(),
  maskedDispatchPin: text('masked_dispatch_pin').notNull(),
  geoLat: doublePrecision('geo_lat'),
  geoLng: doublePrecision('geo_lng'),
  assignedRunnerName: text('assigned_runner_name'),
  transferredToName: text('transferred_to_name'),
  transferUsed: boolean('transfer_used').notNull().default(false),
  tempCheckCelsius: doublePrecision('temp_check_celsius'),
  rejectionReason: text('rejection_reason'),
  reassignedToTeam: text('reassigned_to_team'),
  lastPingMessage: text('last_ping_message'),
});

export const incidents = pgTable('incidents', {
  id: text('id').primaryKey(),
  type: text('type').$type<IncidentLog['type']>().notNull(),
  severity: text('severity').$type<IncidentLog['severity']>().notNull(),
  actorName: text('actor_name').notNull(),
  targetName: text('target_name').notNull(),
  summary: text('summary').notNull(),
  createdAt: bigint('created_at', { mode: 'number' }).notNull(),
  resolved: boolean('resolved').notNull().default(false),
});

export const impactTotals = pgTable('impact_totals', {
  id: integer('id').primaryKey(),
  mealsSaved: integer('meals_saved').notNull().default(0),
  weightRescuedKg: doublePrecision('weight_rescued_kg').notNull().default(0),
  co2PreventedKg: doublePrecision('co2_prevented_kg').notNull().default(0),
});
