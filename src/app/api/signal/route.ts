import { NextResponse } from 'next/server';
import { checkIpBan, getClientIpHash, registerPeerIp } from '@/lib/safety';

interface BufferedSignalItem {
  seq: number;
  channel: string;
  packet: unknown;
  createdAt: number;
}

const MAX_ITEMS_PER_CHANNEL = 100;
const ITEM_TTL_MS = 30_000;

const globalForSignal = globalThis as unknown as {
  __talkSignalBuffer?: {
    nextSeq: number;
    channels: Map<string, BufferedSignalItem[]>;
  };
};

function getSignalStore() {
  if (!globalForSignal.__talkSignalBuffer) {
    globalForSignal.__talkSignalBuffer = {
      nextSeq: 1,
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

  const store = getSignalStore();
  const now = Date.now();
  const items: { seq: number; channel: string; packet: unknown }[] = [];

  for (const ch of channelList) {
    const list = store.channels.get(ch);
    if (!list || list.length === 0) continue;

    // Prune expired entries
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

    const store = getSignalStore();
    const seq = store.nextSeq++;
    let list = store.channels.get(channel);
    if (!list) {
      list = [];
      store.channels.set(channel, list);
    }
    list.push({
      seq,
      channel,
      packet: body.packet,
      createdAt: Date.now(),
    });
    if (list.length > MAX_ITEMS_PER_CHANNEL) {
      list.shift();
    }

    return NextResponse.json({ ok: true, seq });
  } catch {
    return NextResponse.json({ error: 'Bad request' }, { status: 400 });
  }
}
