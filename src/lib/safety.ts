import { createHash } from 'crypto';
import { ensureTursoSchema, getTursoClient } from '@/lib/turso';

export interface EvidenceMessage {
  sender: string;
  text: string;
  timestamp: number;
}

export interface StoredReport {
  id: string;
  reporterPeerId: string;
  reporterIpHash: string;
  reportedPeerId: string;
  reportedIpHash: string;
  reason: string;
  details: string | null;
  evidence: EvidenceMessage[];
  createdAt: number;
}

export interface IpBanRecord {
  ipHash: string;
  reason: string;
  offenseCount: number;
  bannedAt: number;
  expiresAt: number;
}

export interface SiteTotals {
  totalUsersCreated: number;
  totalMessages: number;
  totalPhotos: number;
  totalStrangerMatches: number;
  totalRoomCalls: number;
  totalReports: number;
}

const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * ONE_DAY_MS;
const AUTO_BAN_THRESHOLD = 3; // unique reporter IP hashes within 24h
const MAX_PEER_IP_ENTRIES = 5_000;
const MAX_MEMORY_REPORTS = 200;

const globalSafety = globalThis as unknown as {
  __addaSafetyState?: {
    peerIpMap: Map<string, { ipHash: string; updatedAt: number }>;
    bans: Map<string, IpBanRecord>;
    reports: StoredReport[];
    totals: SiteTotals;
    heartbeats: Map<string, { mode: 'guest' | 'profile'; lastSeen: number }>;
  };
};

function getState() {
  if (!globalSafety.__addaSafetyState) {
    globalSafety.__addaSafetyState = {
      peerIpMap: new Map(),
      bans: new Map(),
      reports: [],
      totals: {
        totalUsersCreated: 0,
        totalMessages: 0,
        totalPhotos: 0,
        totalStrangerMatches: 0,
        totalRoomCalls: 0,
        totalReports: 0,
      },
      heartbeats: new Map(),
    };
  }
  return globalSafety.__addaSafetyState;
}

export function getClientIpHash(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  const rawIp =
    forwarded?.split(',')[0]?.trim() ||
    req.headers.get('cf-connecting-ip')?.trim() ||
    req.headers.get('x-real-ip')?.trim() ||
    'local-dev';

  const salt =
    process.env.IP_HASH_SALT ||
    process.env.ADMIN_SECRET ||
    'adda-ephemeral-safety-salt';

  return createHash('sha256')
    .update(`${salt}:${rawIp}`)
    .digest('hex')
    .slice(0, 32);
}

export function registerPeerIp(peerId: string, ipHash: string): void {
  if (!peerId || !ipHash) return;
  const { peerIpMap } = getState();
  peerIpMap.set(peerId, { ipHash, updatedAt: Date.now() });
  if (peerIpMap.size > MAX_PEER_IP_ENTRIES) {
    const oldestKey = peerIpMap.keys().next().value;
    if (oldestKey) peerIpMap.delete(oldestKey);
  }
}

export function lookupPeerIp(peerId: string): string | null {
  if (!peerId) return null;
  return getState().peerIpMap.get(peerId)?.ipHash ?? null;
}

export function recordMemoryHeartbeatAndTotals(params: {
  sessionKey?: string;
  userMode?: 'guest' | 'profile';
  newUser?: boolean;
  messages?: number;
  photos?: number;
  strangerMatches?: number;
  roomCalls?: number;
}): number {
  const state = getState();
  const now = Date.now();

  if (params.sessionKey) {
    state.heartbeats.set(params.sessionKey, {
      mode: params.userMode === 'profile' ? 'profile' : 'guest',
      lastSeen: now,
    });
  }

  for (const [k, v] of state.heartbeats.entries()) {
    if (now - v.lastSeen > 300_000) state.heartbeats.delete(k);
  }

  if (params.newUser) state.totals.totalUsersCreated += 1;
  state.totals.totalMessages += params.messages ?? 0;
  state.totals.totalPhotos += params.photos ?? 0;
  state.totals.totalStrangerMatches += params.strangerMatches ?? 0;
  state.totals.totalRoomCalls += params.roomCalls ?? 0;

  let online = 0;
  for (const v of state.heartbeats.values()) {
    if (now - v.lastSeen <= 90_000) online += 1;
  }
  return online;
}

export function getMemoryTotalsAndOnline(): {
  onlineUsers: number;
  totals: SiteTotals;
} {
  const state = getState();
  const now = Date.now();
  let onlineUsers = 0;
  for (const v of state.heartbeats.values()) {
    if (now - v.lastSeen <= 90_000) onlineUsers += 1;
  }
  return { onlineUsers, totals: { ...state.totals } };
}

export async function checkIpBan(ipHash: string): Promise<{
  banned: boolean;
  reason?: string;
  expiresAt?: number;
}> {
  if (!ipHash) return { banned: false };
  const state = getState();
  const now = Date.now();

  const cached = state.bans.get(ipHash);
  if (cached) {
    if (now < cached.expiresAt) {
      return { banned: true, reason: cached.reason, expiresAt: cached.expiresAt };
    }
    state.bans.delete(ipHash);
  }

  const client = getTursoClient();
  if (!client) return { banned: false };

  try {
    await ensureTursoSchema(client);
    const res = await client.execute({
      sql: 'SELECT reason, offense_count, banned_at, expires_at FROM ip_bans WHERE ip_hash = ?',
      args: [ipHash],
    });
    const row = res.rows[0];
    if (!row) return { banned: false };
    const expiresAt = Number(row.expires_at ?? 0);
    if (now < expiresAt) {
      const rec: IpBanRecord = {
        ipHash,
        reason: String(row.reason ?? 'Safety policy violation'),
        offenseCount: Number(row.offense_count ?? 1),
        bannedAt: Number(row.banned_at ?? now),
        expiresAt,
      };
      state.bans.set(ipHash, rec);
      return { banned: true, reason: rec.reason, expiresAt: rec.expiresAt };
    }
  } catch {
    // Fail open on transient DB errors
  }
  return { banned: false };
}

export async function recordAbuseReport(params: {
  reportId: string;
  reporterPeerId: string;
  reporterIpHash: string;
  reportedPeerId: string;
  reason: string;
  details: string | null;
  evidence: EvidenceMessage[];
}): Promise<{ autoBanned: boolean; expiresAt?: number }> {
  const state = getState();
  const now = Date.now();
  const reportedIpHash =
    lookupPeerIp(params.reportedPeerId) ??
    createHash('sha256')
      .update(`peer:${params.reportedPeerId}`)
      .digest('hex')
      .slice(0, 32);

  const report: StoredReport = {
    id: params.reportId,
    reporterPeerId: params.reporterPeerId,
    reporterIpHash: params.reporterIpHash,
    reportedPeerId: params.reportedPeerId,
    reportedIpHash,
    reason: params.reason,
    details: params.details,
    evidence: params.evidence,
    createdAt: now,
  };

  state.reports.unshift(report);
  if (state.reports.length > MAX_MEMORY_REPORTS) {
    state.reports.pop();
  }
  state.totals.totalReports += 1;

  const client = getTursoClient();
  if (client) {
    await ensureTursoSchema(client);
    await client.batch(
      [
        {
          sql: `INSERT INTO abuse_reports
                (id, reporter_peer_id, reporter_ip_hash, reported_peer_id, reported_ip_hash, reason, details, evidence_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            report.id,
            report.reporterPeerId,
            report.reporterIpHash,
            report.reportedPeerId,
            report.reportedIpHash,
            report.reason,
            report.details,
            report.evidence.length > 0 ? JSON.stringify(report.evidence) : null,
            report.createdAt,
          ],
        },
        {
          sql: `UPDATE site_totals SET total_reports = total_reports + 1 WHERE id = 1`,
          args: [],
        },
      ],
      'write'
    );

    const uniqueReportersRes = await client.execute({
      sql: `SELECT COUNT(DISTINCT reporter_ip_hash) AS cnt
            FROM abuse_reports
            WHERE reported_ip_hash = ? AND created_at >= ?`,
      args: [reportedIpHash, now - ONE_DAY_MS],
    });
    const uniqueCount = Number(uniqueReportersRes.rows[0]?.cnt ?? 0);

    if (uniqueCount >= AUTO_BAN_THRESHOLD) {
      const prevBanRes = await client.execute({
        sql: 'SELECT offense_count FROM ip_bans WHERE ip_hash = ?',
        args: [reportedIpHash],
      });
      const prevOffenses = Number(prevBanRes.rows[0]?.offense_count ?? 0);
      const nextOffenses = prevOffenses + 1;
      const duration = nextOffenses > 1 ? SEVEN_DAYS_MS : ONE_DAY_MS;
      const expiresAt = now + duration;

      await client.execute({
        sql: `INSERT INTO ip_bans (ip_hash, reason, offense_count, banned_at, expires_at)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(ip_hash) DO UPDATE SET
                reason = excluded.reason,
                offense_count = excluded.offense_count,
                banned_at = excluded.banned_at,
                expires_at = excluded.expires_at`,
        args: [reportedIpHash, params.reason, nextOffenses, now, expiresAt],
      });
      state.bans.set(reportedIpHash, {
        ipHash: reportedIpHash,
        reason: params.reason,
        offenseCount: nextOffenses,
        bannedAt: now,
        expiresAt,
      });
      return { autoBanned: true, expiresAt };
    }
    return { autoBanned: false };
  }

  // In-memory threshold evaluation when Turso is not configured
  const uniqueReporters = new Set(
    state.reports
      .filter(
        (r) =>
          r.reportedIpHash === reportedIpHash && r.createdAt >= now - ONE_DAY_MS
      )
      .map((r) => r.reporterIpHash)
  );
  if (uniqueReporters.size >= AUTO_BAN_THRESHOLD) {
    const prev = state.bans.get(reportedIpHash)?.offenseCount ?? 0;
    const nextOffenses = prev + 1;
    const expiresAt = now + (nextOffenses > 1 ? SEVEN_DAYS_MS : ONE_DAY_MS);
    state.bans.set(reportedIpHash, {
      ipHash: reportedIpHash,
      reason: params.reason,
      offenseCount: nextOffenses,
      bannedAt: now,
      expiresAt,
    });
    return { autoBanned: true, expiresAt };
  }

  return { autoBanned: false };
}

export async function manualBanIp(params: {
  ipHash: string;
  hours: number;
  reason: string;
}): Promise<IpBanRecord> {
  const state = getState();
  const now = Date.now();
  const durationMs = Math.max(1, Math.min(24 * 30, params.hours)) * 3_600_000;
  const expiresAt = now + durationMs;
  const prev = state.bans.get(params.ipHash)?.offenseCount ?? 0;
  const record: IpBanRecord = {
    ipHash: params.ipHash,
    reason: params.reason || 'Moderator action',
    offenseCount: prev + 1,
    bannedAt: now,
    expiresAt,
  };
  state.bans.set(params.ipHash, record);

  const client = getTursoClient();
  if (client) {
    await ensureTursoSchema(client);
    await client.execute({
      sql: `INSERT INTO ip_bans (ip_hash, reason, offense_count, banned_at, expires_at)
            VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(ip_hash) DO UPDATE SET
              reason = excluded.reason,
              offense_count = ip_bans.offense_count + 1,
              banned_at = excluded.banned_at,
              expires_at = excluded.expires_at`,
      args: [record.ipHash, record.reason, record.offenseCount, now, expiresAt],
    });
  }

  return record;
}

export async function unbanIp(ipHash: string): Promise<void> {
  const state = getState();
  state.bans.delete(ipHash);
  const client = getTursoClient();
  if (client) {
    await ensureTursoSchema(client);
    await client.execute({
      sql: 'DELETE FROM ip_bans WHERE ip_hash = ?',
      args: [ipHash],
    });
  }
}

export async function dismissReport(reportId: string): Promise<void> {
  const state = getState();
  state.reports = state.reports.filter((r) => r.id !== reportId);
  const client = getTursoClient();
  if (client) {
    await ensureTursoSchema(client);
    await client.execute({
      sql: 'DELETE FROM abuse_reports WHERE id = ?',
      args: [reportId],
    });
  }
}

export async function getAdminSnapshot(): Promise<{
  tursoEnabled: boolean;
  onlineUsers: number;
  totals: SiteTotals;
  reports: StoredReport[];
  activeBans: IpBanRecord[];
}> {
  const state = getState();
  const now = Date.now();
  const client = getTursoClient();

  if (!client) {
    const { onlineUsers, totals } = getMemoryTotalsAndOnline();
    const activeBans = Array.from(state.bans.values()).filter(
      (b) => b.expiresAt > now
    );
    return {
      tursoEnabled: false,
      onlineUsers,
      totals,
      reports: state.reports.slice(0, 100),
      activeBans,
    };
  }

  await ensureTursoSchema(client);
  const [onlineRes, totalsRes, reportsRes, bansRes] = await client.batch(
    [
      {
        sql: 'SELECT COUNT(*) AS total FROM active_heartbeats WHERE last_seen >= ?',
        args: [now - 90_000],
      },
      {
        sql: `SELECT total_users_created, total_messages, total_photos,
                     total_stranger_matches, total_room_calls, total_reports
              FROM site_totals WHERE id = 1`,
        args: [],
      },
      {
        sql: `SELECT id, reporter_peer_id, reporter_ip_hash, reported_peer_id,
                     reported_ip_hash, reason, details, evidence_json, created_at
              FROM abuse_reports
              ORDER BY created_at DESC
              LIMIT 100`,
        args: [],
      },
      {
        sql: `SELECT ip_hash, reason, offense_count, banned_at, expires_at
              FROM ip_bans
              WHERE expires_at > ?
              ORDER BY banned_at DESC`,
        args: [now],
      },
    ],
    'read'
  );

  const tRow = totalsRes.rows[0];
  return {
    tursoEnabled: true,
    onlineUsers: Number(onlineRes.rows[0]?.total ?? 0),
    totals: {
      totalUsersCreated: Number(tRow?.total_users_created ?? 0),
      totalMessages: Number(tRow?.total_messages ?? 0),
      totalPhotos: Number(tRow?.total_photos ?? 0),
      totalStrangerMatches: Number(tRow?.total_stranger_matches ?? 0),
      totalRoomCalls: Number(tRow?.total_room_calls ?? 0),
      totalReports: Number(tRow?.total_reports ?? 0),
    },
    reports: reportsRes.rows.map((r) => {
      let evidence: EvidenceMessage[] = [];
      try {
        if (typeof r.evidence_json === 'string' && r.evidence_json) {
          evidence = JSON.parse(r.evidence_json) as EvidenceMessage[];
        }
      } catch {
        evidence = [];
      }
      return {
        id: String(r.id),
        reporterPeerId: String(r.reporter_peer_id),
        reporterIpHash: String(r.reporter_ip_hash ?? ''),
        reportedPeerId: String(r.reported_peer_id),
        reportedIpHash: String(r.reported_ip_hash ?? ''),
        reason: String(r.reason),
        details: r.details ? String(r.details) : null,
        evidence,
        createdAt: Number(r.created_at),
      };
    }),
    activeBans: bansRes.rows.map((b) => ({
      ipHash: String(b.ip_hash),
      reason: String(b.reason),
      offenseCount: Number(b.offense_count ?? 1),
      bannedAt: Number(b.banned_at),
      expiresAt: Number(b.expires_at),
    })),
  };
}
