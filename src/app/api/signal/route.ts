import { NextResponse } from 'next/server';
import { checkIpBan, getClientIpHash, registerPeerIp } from '@/lib/safety';
import { ensureTursoSchema, getTursoClient } from '@/lib/turso';

interface BufferedSignalItem {
  seq: number;
  channel: string;
  packet: unknown;
  createdAt: number;
}

const MAX_ITEMS_PER_CHANNEL = 100;
const ITEM_TTL_MS = 40_000;

const globalForSignal = globalThis as unknown as {
  __talkSignalBuffer?: {
    nextSeq: number;
    channels: Map<string, BufferedSignalItem[]>;
  };
};

function getSignalStore() {
  if (!globalForSignal.__talkSignalBuffer) {
    globalForSignal.__talkSignalBuffer = {
      nextSeq: Date.now() * 100,
      channels: new Map(),
    };
  }
  return globalForSignal.__talkSignalBuffer;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const channelsParam =
    searchParams.get('channels') ?? searchParams.get('channel') ?? '';
  const channelList = channelsParam
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean)
    .slice(0, 20);
  const peerId = searchParams.get('peerId')?.trim();
  const since = Math.max(0, Number(searchParams.get('since') ?? '0') || 0);

  if (channelList.length === 0) {
    return NextResponse.json({ error: 'Missing channel' }, { status: 400 });
  }

  const ipHash = getClientIpHash(req);
  if (peerId) {
    registerPeerIp(peerId, ipHash);
  }
  const ban = await checkIpBan(ipHash);
  if (ban.banned) {
    return NextResponse.json(
      {
        error: 'Temporarily restricted due to multiple safety reports.',
        bannedUntil: ban.expiresAt,
      },
      { status: 403 }
    );
  }

  const now = Date.now();
  const client = getTursoClient();
  if (client) {
    try {
      await ensureTursoSchema(client);
      const placeholders = channelList.map(() => '?').join(',');
      const minCreated = since === 0 ? now - 10_000 : now - ITEM_TTL_MS;
      const res = await client.execute({
        sql: `SELECT seq, channel, packet_json
              FROM signal_packets
              WHERE channel IN (${placeholders})
                AND seq > ?
                AND created_at >= ?
              ORDER BY seq ASC
              LIMIT 100`,
        args: [...channelList, since, minCreated],
      });

      const items = res.rows
        .map((r) => {
          try {
            return {
              seq: Number(r.seq),
              channel: String(r.channel),
              packet: JSON.parse(String(r.packet_json)),
            };
          } catch {
            return null;
          }
        })
        .filter((x): x is { seq: number; channel: string; packet: unknown } => x !== null);

      const latestSeq =
        items.length > 0 ? items[items.length - 1].seq : since;

      return NextResponse.json({
        ok: true,
        seq: latestSeq,
        items,
      });
    } catch {
      // Fallback to in-memory buffer on transient DB error
    }
  }

  const store = getSignalStore();
  const items: { seq: number; channel: string; packet: unknown }[] = [];

  for (const ch of channelList) {
    const list = store.channels.get(ch);
    if (!list || list.length === 0) continue;

    while (list.length > 0 && now - list[0].createdAt > ITEM_TTL_MS) {
      list.shift();
    }
    if (list.length === 0) {
      store.channels.delete(ch);
      continue;
    }

    for (const item of list) {
      if (item.seq > since) {
        items.push({ seq: item.seq, channel: item.channel, packet: item.packet });
      }
    }
  }

  items.sort((a, b) => a.seq - b.seq);
  const latestSeq =
    items.length > 0
      ? items[items.length - 1].seq
      : Math.max(since, store.nextSeq - 1);

  return NextResponse.json({
    ok: true,
    seq: latestSeq,
    items,
  });
}

export async function POST(req: Request) {
  try {
    const ipHash = getClientIpHash(req);
    const ban = await checkIpBan(ipHash);
    if (ban.banned) {
      return NextResponse.json(
        {
          error: 'Temporarily restricted due to multiple safety reports.',
          bannedUntil: ban.expiresAt,
        },
        { status: 403 }
      );
    }

    const body = (await req.json()) as {
      channel?: string;
      packet?: Record<string, unknown>;
    };
    const channel = body.channel?.trim();
    if (!channel || !body.packet) {
      return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
    }

    const packetPeerId =
      typeof body.packet.senderId === 'string'
        ? body.packet.senderId
        : typeof body.packet.fromPeerId === 'string'
          ? body.packet.fromPeerId
          : typeof body.packet.peerId === 'string'
            ? body.packet.peerId
            : '';
    if (packetPeerId) {
      registerPeerIp(packetPeerId, ipHash);
    }

    const now = Date.now();
    const serialized = JSON.stringify(body.packet);
    const client = getTursoClient();
    if (client) {
      try {
        await ensureTursoSchema(client);
        const [insertRes] = await client.batch(
          [
            {
              sql: 'INSERT INTO signal_packets (channel, packet_json, created_at) VALUES (?, ?, ?)',
              args: [channel, serialized, now],
            },
            {
              sql: 'DELETE FROM signal_packets WHERE created_at < ?',
              args: [now - ITEM_TTL_MS],
            },
          ],
          'write'
        );
        return NextResponse.json({
          ok: true,
          seq: Number(insertRes.lastInsertRowid ?? 0),
        });
      } catch {
        // Fallback to in-memory buffer on transient DB error
      }
    }

    const store = getSignalStore();
    store.nextSeq = Math.max(store.nextSeq + 1, now * 100);
    const seq = store.nextSeq;
    let list = store.channels.get(channel);
    if (!list) {
      list = [];
      store.channels.set(channel, list);
    }
    list.push({
      seq,
      channel,
      packet: body.packet,
      createdAt: now,
    });
    if (list.length > MAX_ITEMS_PER_CHANNEL) {
      list.shift();
    }

    return NextResponse.json({ ok: true, seq });
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
}
