import { NextResponse } from 'next/server';
import {
  getMemoryTotalsAndOnline,
  recordMemoryHeartbeatAndTotals,
} from '@/lib/safety';
import { ensureTursoSchema, getTursoClient } from '@/lib/turso';

/**
 * Privacy-preserving analytics backed by Turso:
 * - POST: records batched counts (messages, photos, matches, room calls) & active heartbeat
 * - GET: returns live dashboard stats (online users, msgs/min, total profiles, recent buckets)
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      sessionKey?: string;
      userMode?: 'guest' | 'profile';
      newUser?: boolean;
      messages?: number;
      photos?: number;
      strangerMatches?: number;
      roomCalls?: number;
    };

    const msgs = Math.max(0, Math.min(10_000, Math.floor(body.messages ?? 0)));
    const photos = Math.max(0, Math.min(1_000, Math.floor(body.photos ?? 0)));
    const matches = Math.max(
      0,
      Math.min(100, Math.floor(body.strangerMatches ?? 0))
    );
    const calls = Math.max(0, Math.min(100, Math.floor(body.roomCalls ?? 0)));
    const isNewUser = Boolean(body.newUser);

    const memoryOnline = recordMemoryHeartbeatAndTotals({
      sessionKey: body.sessionKey?.slice(0, 64),
      userMode: body.userMode === 'profile' ? 'profile' : 'guest',
      newUser: isNewUser,
      messages: msgs,
      photos,
      strangerMatches: matches,
      roomCalls: calls,
    });

    const client = getTursoClient();
    if (!client) {
      return NextResponse.json({
        ok: true,
        tursoEnabled: false,
        onlineUsers: memoryOnline,
      });
    }

    await ensureTursoSchema(client);
    const now = Date.now();
    const bucketMinute = Math.floor(now / 60_000);
    const stmts: { sql: string; args: (string | number)[] }[] = [];

    if (body.sessionKey) {
      stmts.push({
        sql: `INSERT INTO active_heartbeats (session_key, user_mode, last_seen)
              VALUES (?, ?, ?)
              ON CONFLICT(session_key) DO UPDATE SET
                user_mode = excluded.user_mode,
                last_seen = excluded.last_seen`,
        args: [
          body.sessionKey.slice(0, 64),
          body.userMode === 'profile' ? 'profile' : 'guest',
          now,
        ],
      });
    }

    if (msgs > 0 || photos > 0 || matches > 0 || calls > 0) {
      stmts.push({
        sql: `INSERT INTO metric_buckets (bucket_minute, messages_count, photos_count, stranger_matches, room_calls)
              VALUES (?, ?, ?, ?, ?)
              ON CONFLICT(bucket_minute) DO UPDATE SET
                messages_count = messages_count + excluded.messages_count,
                photos_count = photos_count + excluded.photos_count,
                stranger_matches = stranger_matches + excluded.stranger_matches,
                room_calls = room_calls + excluded.room_calls`,
        args: [bucketMinute, msgs, photos, matches, calls],
      });
    }

    if (isNewUser || msgs > 0 || photos > 0 || matches > 0 || calls > 0) {
      stmts.push({
        sql: `UPDATE site_totals
              SET total_users_created = total_users_created + ?,
                  total_messages = total_messages + ?,
                  total_photos = total_photos + ?,
                  total_stranger_matches = total_stranger_matches + ?,
                  total_room_calls = total_room_calls + ?
              WHERE id = 1`,
        args: [isNewUser ? 1 : 0, msgs, photos, matches, calls],
      });
    }

    if (stmts.length > 0) {
      await client.batch(stmts, 'write');
    }

    const activeRes = await client.execute({
      sql: 'SELECT COUNT(*) AS total FROM active_heartbeats WHERE last_seen >= ?',
      args: [now - 90_000],
    });
    const onlineUsers = Number(activeRes.rows[0]?.total ?? 0);

    return NextResponse.json({ ok: true, tursoEnabled: true, onlineUsers });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export async function GET() {
  const client = getTursoClient();
  if (!client) {
    const { onlineUsers, totals } = getMemoryTotalsAndOnline();
    return NextResponse.json({
      tursoEnabled: false,
      onlineUsers,
      onlineGuests: onlineUsers,
      onlineProfiles: 0,
      totalProfiles: totals.totalUsersCreated,
      totalUsersCreated: totals.totalUsersCreated,
      totalMessages: totals.totalMessages,
      totalPhotos: totals.totalPhotos,
      totalStrangerMatches: totals.totalStrangerMatches,
      totalRoomCalls: totals.totalRoomCalls,
      messagesPerMinute: 0,
      messagesLastHour: totals.totalMessages,
      photosLastHour: totals.totalPhotos,
      matchesToday: totals.totalStrangerMatches,
      roomCallsToday: totals.totalRoomCalls,
      recentBuckets: [],
    });
  }

  try {
    await ensureTursoSchema(client);
    const now = Date.now();
    const activeCutoff = now - 90_000; // active within last 90s
    const currentMinute = Math.floor(now / 60_000);
    const hourAgoMinute = currentMinute - 60;
    const dayAgoMinute = currentMinute - 1440;

    // Prune stale heartbeats older than 5 minutes
    await client.execute({
      sql: 'DELETE FROM active_heartbeats WHERE last_seen < ?',
      args: [now - 300_000],
    });

    const [onlineRes, profilesRes, hourRes, dayRes, bucketsRes, totalsRes] =
      await client.batch(
        [
          {
            sql: `SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN user_mode = 'guest' THEN 1 ELSE 0 END) AS guests,
                    SUM(CASE WHEN user_mode = 'profile' THEN 1 ELSE 0 END) AS profiles
                  FROM active_heartbeats WHERE last_seen >= ?`,
            args: [activeCutoff],
          },
          {
            sql: 'SELECT COUNT(*) AS total FROM profiles',
            args: [],
          },
          {
            sql: `SELECT
                    COALESCE(SUM(messages_count), 0) AS msgs,
                    COALESCE(SUM(photos_count), 0) AS photos
                  FROM metric_buckets WHERE bucket_minute >= ?`,
            args: [hourAgoMinute],
          },
          {
            sql: `SELECT
                    COALESCE(SUM(stranger_matches), 0) AS matches,
                    COALESCE(SUM(room_calls), 0) AS calls
                  FROM metric_buckets WHERE bucket_minute >= ?`,
            args: [dayAgoMinute],
          },
          {
            sql: `SELECT bucket_minute, messages_count, photos_count, stranger_matches, room_calls
                  FROM metric_buckets
                  WHERE bucket_minute >= ?
                  ORDER BY bucket_minute ASC`,
            args: [currentMinute - 15],
          },
          {
            sql: `SELECT total_users_created, total_messages, total_photos,
                         total_stranger_matches, total_room_calls
                  FROM site_totals WHERE id = 1`,
            args: [],
          },
        ],
        'read'
      );

    const onlineRow = onlineRes.rows[0];
    const profilesRow = profilesRes.rows[0];
    const hourRow = hourRes.rows[0];
    const dayRow = dayRes.rows[0];
    const totalsRow = totalsRes.rows[0];

    const recentBuckets = bucketsRes.rows.map((r) => ({
      minute: Number(r.bucket_minute),
      messages: Number(r.messages_count),
      photos: Number(r.photos_count),
      matches: Number(r.stranger_matches),
      calls: Number(r.room_calls),
    }));

    const latestBucket = recentBuckets.find(
      (b) => b.minute === currentMinute || b.minute === currentMinute - 1
    );

    return NextResponse.json({
      tursoEnabled: true,
      onlineUsers: Number(onlineRow?.total ?? 0),
      onlineGuests: Number(onlineRow?.guests ?? 0),
      onlineProfiles: Number(onlineRow?.profiles ?? 0),
      totalProfiles: Number(profilesRow?.total ?? 0),
      totalUsersCreated: Number(totalsRow?.total_users_created ?? 0),
      totalMessages: Number(totalsRow?.total_messages ?? 0),
      totalPhotos: Number(totalsRow?.total_photos ?? 0),
      totalStrangerMatches: Number(totalsRow?.total_stranger_matches ?? 0),
      totalRoomCalls: Number(totalsRow?.total_room_calls ?? 0),
      messagesPerMinute: latestBucket?.messages ?? 0,
      messagesLastHour: Number(hourRow?.msgs ?? 0),
      photosLastHour: Number(hourRow?.photos ?? 0),
      matchesToday: Number(dayRow?.matches ?? 0),
      roomCallsToday: Number(dayRow?.calls ?? 0),
      recentBuckets,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Metrics query error' },
      { status: 500 }
    );
  }
}
