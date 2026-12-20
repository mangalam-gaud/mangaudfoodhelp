import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

export type AppDatabase = NodePgDatabase<typeof schema>;

let poolInstance: pg.Pool | null = null;
let dbInstance: AppDatabase | null = null;
let schemaPromise: Promise<void> | null = null;

export function isDatabaseConfigured(): boolean {
  const url = process.env.DATABASE_URL?.trim();
  return Boolean(url && url.startsWith('postgres'));
}

export function getPool(): pg.Pool {
  if (!poolInstance) {
    const connectionString = process.env.DATABASE_URL?.trim();
    if (!connectionString) {
      throw new Error('DATABASE_URL is not configured.');
    }

    const isLocal =
      connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

    poolInstance = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      ssl: isLocal ? false : { rejectUnauthorized: true },
    });

    poolInstance.on('error', (err) => {
      console.error('PostgreSQL pool error:', err.message);
    });
  }
  return poolInstance;
}

export async function ensureSchema(): Promise<void> {
  if (!isDatabaseConfigured()) return;
  if (!schemaPromise) {
    schemaPromise = (async () => {
      const pool = getPool();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS organizations (
          id text PRIMARY KEY,
          name text NOT NULL,
          type text NOT NULL,
          neighborhood text NOT NULL,
          corridor_zone text NOT NULL,
          darpan_id text,
          hygiene_cert_id text,
          verification_status text NOT NULL,
          reliability_score integer NOT NULL DEFAULT 95,
          coords_3d jsonb NOT NULL,
          geo_lat double precision,
          geo_lng double precision,
          public_landmark text NOT NULL,
          private_service_gate text NOT NULL,
          masked_line_code text NOT NULL,
          image_url text
        );

        CREATE TABLE IF NOT EXISTS users (
          id text PRIMARY KEY,
          name text NOT NULL,
          email text NOT NULL UNIQUE,
          password_hash text,
          role text NOT NULL,
          org_id text REFERENCES organizations(id) ON DELETE SET NULL,
          org_name text,
          verification_status text NOT NULL,
          no_show_count integer NOT NULL DEFAULT 0,
          cooldown_until bigint,
          preferred_language text NOT NULL DEFAULT 'en',
          phone text,
          dob text,
          neighborhood text,
          geo_lat double precision,
          geo_lng double precision,
          avatar_url text,
          undertaking_accepted_at bigint,
          totp_enabled boolean NOT NULL DEFAULT false,
          totp_secret text,
          totp_pending_secret text,
          totp_backup_codes jsonb NOT NULL DEFAULT '[]'::jsonb
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token text PRIMARY KEY,
          user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires_at bigint NOT NULL
        );

        CREATE TABLE IF NOT EXISTS listings (
          id text PRIMARY KEY,
          donor_id text NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
          donor_name text NOT NULL,
          neighborhood text NOT NULL,
          corridor_zone text NOT NULL,
          venue_mode text NOT NULL,
          dish_name text NOT NULL,
          diet text NOT NULL,
          packaging text NOT NULL,
          allergens jsonb NOT NULL DEFAULT '[]'::jsonb,
          total_portions integer NOT NULL,
          remaining_portions integer NOT NULL,
          weight_kg double precision NOT NULL,
          expires_at bigint NOT NULL,
          gate_lock_at bigint NOT NULL,
          freshness_attested boolean NOT NULL DEFAULT false,
          chef_allergen_confirmed boolean NOT NULL DEFAULT false,
          service_gate_instructions text NOT NULL,
          coords_3d jsonb NOT NULL,
          geo_lat double precision,
          geo_lng double precision,
          image_url text,
          status text NOT NULL DEFAULT 'active',
          created_at bigint NOT NULL,
          waitlist_count integer NOT NULL DEFAULT 0,
          translations jsonb
        );

        CREATE TABLE IF NOT EXISTS reservations (
          id text PRIMARY KEY,
          listing_id text NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
          donor_id text NOT NULL,
          donor_name text NOT NULL,
          dish_name text NOT NULL,
          neighborhood text NOT NULL,
          venue_mode text NOT NULL,
          claimer_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          claimer_name text NOT NULL,
          claimer_role text NOT NULL,
          org_name text,
          portions integer NOT NULL,
          actual_portions_delivered integer,
          pickup_code text NOT NULL,
          qr_payload text NOT NULL,
          status text NOT NULL,
          reserved_at bigint NOT NULL,
          check_in_deadline_at bigint NOT NULL,
          arrival_deadline_at bigint NOT NULL,
          checked_in_at bigint,
          collected_at bigint,
          service_gate_instructions text NOT NULL,
          masked_dispatch_pin text NOT NULL,
          geo_lat double precision,
          geo_lng double precision,
          assigned_runner_name text,
          transferred_to_name text,
          transfer_used boolean NOT NULL DEFAULT false,
          temp_check_celsius double precision,
          rejection_reason text,
          reassigned_to_team text,
          last_ping_message text
        );

        CREATE TABLE IF NOT EXISTS incidents (
          id text PRIMARY KEY,
          type text NOT NULL,
          severity text NOT NULL,
          actor_name text NOT NULL,
          target_name text NOT NULL,
          summary text NOT NULL,
          created_at bigint NOT NULL,
          resolved boolean NOT NULL DEFAULT false
        );

        CREATE TABLE IF NOT EXISTS impact_totals (
          id integer PRIMARY KEY,
          meals_saved integer NOT NULL DEFAULT 0,
          weight_rescued_kg double precision NOT NULL DEFAULT 0,
          co2_prevented_kg double precision NOT NULL DEFAULT 0
        );

        ALTER TABLE organizations ADD COLUMN IF NOT EXISTS geo_lat double precision;
        ALTER TABLE organizations ADD COLUMN IF NOT EXISTS geo_lng double precision;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS dob text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS neighborhood text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS geo_lat double precision;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS geo_lng double precision;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS undertaking_accepted_at bigint;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_enabled boolean NOT NULL DEFAULT false;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_secret text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_pending_secret text;
        ALTER TABLE users ADD COLUMN IF NOT EXISTS totp_backup_codes jsonb NOT NULL DEFAULT '[]'::jsonb;
        ALTER TABLE listings ADD COLUMN IF NOT EXISTS geo_lat double precision;
        ALTER TABLE listings ADD COLUMN IF NOT EXISTS geo_lng double precision;
        ALTER TABLE reservations ADD COLUMN IF NOT EXISTS geo_lat double precision;
        ALTER TABLE reservations ADD COLUMN IF NOT EXISTS geo_lng double precision;
      `);
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
}

export function getDb(): AppDatabase {
  if (!dbInstance) {
    dbInstance = drizzle(getPool(), { schema });
  }
  return dbInstance;
}
