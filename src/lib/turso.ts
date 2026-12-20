import { createClient, type Client } from '@libsql/client';

let cachedClient: Client | null = null;
let schemaInitialized = false;

export function isTursoConfigured(): boolean {
  return Boolean(process.env.TURSO_DATABASE_URL);
}

export function getTursoClient(): Client | null {
  const url = process.env.TURSO_DATABASE_URL;
  if (!url) return null;

  if (!cachedClient) {
    cachedClient = createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  }
  return cachedClient;
}

export async function ensureTursoSchema(client: Client): Promise<void> {
  if (schemaInitialized) return;

  await client.batch(
    [
      `CREATE TABLE IF NOT EXISTS profiles (
        username TEXT PRIMARY KEY,
        personal_room_id TEXT UNIQUE NOT NULL,
        salt TEXT NOT NULL,
        auth_hash TEXT NOT NULL,
        encrypted_blob TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS active_heartbeats (
        session_key TEXT PRIMARY KEY,
        user_mode TEXT NOT NULL,
        last_seen INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS metric_buckets (
        bucket_minute INTEGER PRIMARY KEY,
        messages_count INTEGER NOT NULL DEFAULT 0,
        photos_count INTEGER NOT NULL DEFAULT 0,
        stranger_matches INTEGER NOT NULL DEFAULT 0,
        room_calls INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS abuse_reports (
        id TEXT PRIMARY KEY,
        reporter_peer_id TEXT NOT NULL,
        reporter_ip_hash TEXT,
        reported_peer_id TEXT NOT NULL,
        reported_ip_hash TEXT,
        reason TEXT NOT NULL,
        details TEXT,
        evidence_json TEXT,
        created_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS ip_bans (
        ip_hash TEXT PRIMARY KEY,
        reason TEXT NOT NULL,
        offense_count INTEGER NOT NULL DEFAULT 1,
        banned_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS site_totals (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        total_users_created INTEGER NOT NULL DEFAULT 0,
        total_messages INTEGER NOT NULL DEFAULT 0,
        total_photos INTEGER NOT NULL DEFAULT 0,
        total_stranger_matches INTEGER NOT NULL DEFAULT 0,
        total_room_calls INTEGER NOT NULL DEFAULT 0,
        total_reports INTEGER NOT NULL DEFAULT 0
      )`,
      `INSERT OR IGNORE INTO site_totals (id) VALUES (1)`,
      `CREATE TABLE IF NOT EXISTS signal_packets (
        seq INTEGER PRIMARY KEY AUTOINCREMENT,
        channel TEXT NOT NULL,
        packet_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX IF NOT EXISTS idx_signal_channel_seq ON signal_packets (channel, seq)`,
    ],
    'write'
  );

  // Idempotent column migrations for existing abuse_reports tables
  for (const sql of [
    'ALTER TABLE abuse_reports ADD COLUMN reporter_ip_hash TEXT',
    'ALTER TABLE abuse_reports ADD COLUMN reported_ip_hash TEXT',
  ]) {
    try {
      await client.execute(sql);
    } catch {
      // Column already exists
    }
  }

  schemaInitialized = true;
}
