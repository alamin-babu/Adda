import {
  SimplePool,
  finalizeEvent,
  generateSecretKey,
} from 'nostr-tools';

export type SignalingBackend = 'nostr' | 'local-broadcast';

export interface PresenceEntry {
  peerId: string;
  [key: string]: unknown;
}

export interface SignalingChannel {
  backend: SignalingBackend;
  send: (event: string, payload: Record<string, unknown>) => Promise<void>;
  on: (event: string, handler: (payload: Record<string, unknown>) => void) => () => void;
  trackPresence: (state: PresenceEntry) => Promise<void>;
  onPresenceSync: (handler: (entries: PresenceEntry[]) => void) => () => void;
  close: () => Promise<void>;
}

const NOSTR_RELAYS = [
  'wss://relay.damus.io',
  'wss://nos.lol',
  'wss://relay.nostr.band',
  'wss://offchain.pub',
];

const NOSTR_EPHEMERAL_KIND = 21042;

type PollerPacketHandler = (packet: Record<string, unknown>) => void;

const signalPollerState = {
  subs: new Map<string, Set<PollerPacketHandler>>(),
  timer: null as ReturnType<typeof setTimeout> | null,
  inFlight: false,
  sinceSeq: 0,
  peerId: '',
};

function scheduleSignalPoll() {
  if (signalPollerState.timer) {
    clearTimeout(signalPollerState.timer);
    signalPollerState.timer = null;
  }
  if (signalPollerState.subs.size === 0 || typeof window === 'undefined') {
    return;
  }
  const hasActiveRoomOrLobby = Array.from(signalPollerState.subs.keys()).some(
    (ch) => !ch.startsWith('talkp2p-v1-user-')
  );
  const delay = hasActiveRoomOrLobby ? 350 : 2200;
  signalPollerState.timer = setTimeout(() => void runSignalPoll(), delay);
}

async function runSignalPoll() {
  if (signalPollerState.inFlight || signalPollerState.subs.size === 0) {
    scheduleSignalPoll();
    return;
  }
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
    scheduleSignalPoll();
    return;
  }
  signalPollerState.inFlight = true;
  try {
    const channels = Array.from(signalPollerState.subs.keys()).join(',');
    const url = `/api/signal?channels=${encodeURIComponent(channels)}&since=${signalPollerState.sinceSeq}&peerId=${encodeURIComponent(signalPollerState.peerId)}`;
    const res = await fetch(url, { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as {
        seq?: number;
        items?: { seq: number; channel: string; packet: Record<string, unknown> }[];
      };
      if (typeof data.seq === 'number' && data.seq > signalPollerState.sinceSeq) {
        signalPollerState.sinceSeq = data.seq;
      }
      if (Array.isArray(data.items)) {
        for (const item of data.items) {
          signalPollerState.subs
            .get(item.channel)
            ?.forEach((fn) => fn(item.packet));
        }
      }
    }
  } catch {
    // Ignore transient network errors
  } finally {
    signalPollerState.inFlight = false;
    scheduleSignalPoll();
  }
}

function subscribeSignalPoller(
  channelTag: string,
  selfPeerId: string,
  handler: PollerPacketHandler
): () => void {
  signalPollerState.peerId = selfPeerId;
  let set = signalPollerState.subs.get(channelTag);
  if (!set) {
    set = new Set();
    signalPollerState.subs.set(channelTag, set);
  }
  set.add(handler);
  if (signalPollerState.subs.size === 1 && !signalPollerState.inFlight) {
    void runSignalPoll();
  } else {
    scheduleSignalPoll();
  }
  return () => {
    const cur = signalPollerState.subs.get(channelTag);
    if (cur) {
      cur.delete(handler);
      if (cur.size === 0) {
        signalPollerState.subs.delete(channelTag);
      }
    }
    if (signalPollerState.subs.size === 0 && signalPollerState.timer) {
      clearTimeout(signalPollerState.timer);
      signalPollerState.timer = null;
    }
  };
}

export function getSignalingBackend(): SignalingBackend {
  if (process.env.NEXT_PUBLIC_DISABLE_NOSTR === 'true') {
    return 'local-broadcast';
  }
  return 'nostr';
}

/**
 * Creates a signaling channel backed by Public Nostr Relays (WebSockets, $0, unlimited)
 * paired with local BroadcastChannel for zero-latency same-browser tab testing.
 */
/**
 * Lightweight fire-and-forget signal helper that sends an event to another channel
 * via BroadcastChannel + /api/signal POST without opening an EventSource listener.
 */
export async function sendOneShotSignal(
  channelName: string,
  selfPeerId: string,
  event: string,
  payload: Record<string, unknown>
): Promise<void> {
  const channelTag = `talkp2p-v1-${channelName}`;
  const packet = {
    kind: 'broadcast' as const,
    senderId: selfPeerId,
    event,
    payload,
    msgId: `${selfPeerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(`talk_sig_${channelName}`);
      bc.postMessage(packet);
      bc.close();
    } catch {
      // Ignore BroadcastChannel errors
    }
  }

  if (typeof fetch !== 'undefined') {
    try {
      await fetch('/api/signal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ channel: channelTag, packet }),
        keepalive: true,
      });
    } catch {
      // Ignore network errors for best-effort pings
    }
  }
}

export async function createSignalingChannel(
  channelName: string,
  selfPeerId: string
): Promise<SignalingChannel> {
  if (getSignalingBackend() === 'local-broadcast') {
    return createBroadcastChannel(channelName, selfPeerId);
  }
  return createNostrHybridChannel(channelName, selfPeerId);
}

async function createNostrHybridChannel(
  channelName: string,
  selfPeerId: string
): Promise<SignalingChannel> {
  const pool = new SimplePool();
  const sk = generateSecretKey();
  const channelTag = `talkp2p-v1-${channelName}`;
  const bc = new BroadcastChannel(`talk_sig_${channelName}`);

  const handlers = new Map<string, Set<(p: Record<string, unknown>) => void>>();
  const presenceHandlers = new Set<(entries: PresenceEntry[]) => void>();
  const peers = new Map<string, { entry: PresenceEntry; lastSeen: number }>();
  const seenEventIds = new Set<string>();
  let selfState: PresenceEntry | null = null;
  let closed = false;

  const emitPresence = () => {
    const now = Date.now();
    for (const [id, info] of peers.entries()) {
      if (now - info.lastSeen > 12_000) {
        peers.delete(id);
      }
    }
    const list = Array.from(peers.values()).map((v) => v.entry);
    presenceHandlers.forEach((fn) => fn(list));
  };

  const handleIncomingPacket = (msg: {
    kind: 'broadcast' | 'presence' | 'presence-leave';
    event?: string;
    payload?: Record<string, unknown>;
    senderId?: string;
    entry?: PresenceEntry;
    msgId?: string;
  }) => {
    if (closed || msg.senderId === selfPeerId) return;
    if (msg.msgId) {
      if (seenEventIds.has(msg.msgId)) return;
      seenEventIds.add(msg.msgId);
      if (seenEventIds.size > 500) {
        const first = seenEventIds.values().next().value;
        if (first) seenEventIds.delete(first);
      }
    }

    if (msg.kind === 'broadcast' && msg.event) {
      handlers.get(msg.event)?.forEach((fn) => fn(msg.payload ?? {}));
    } else if (msg.kind === 'presence' && msg.entry) {
      const isNew = !peers.has(msg.entry.peerId);
      peers.set(msg.entry.peerId, { entry: msg.entry, lastSeen: Date.now() });
      emitPresence();
      if (isNew && selfState) {
        void publishPacket({
          kind: 'presence',
          senderId: selfPeerId,
          entry: selfState,
        });
      }
    } else if (msg.kind === 'presence-leave' && msg.senderId) {
      peers.delete(msg.senderId);
      emitPresence();
    }
  };

  const publishPacket = async (packet: {
    kind: 'broadcast' | 'presence' | 'presence-leave';
    event?: string;
    payload?: Record<string, unknown>;
    senderId: string;
    entry?: PresenceEntry;
  }) => {
    if (closed) return;
    const msgWithId = {
      ...packet,
      msgId: `${selfPeerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };

    const serialized = JSON.stringify(msgWithId);

    // Always send plain JSON to local BroadcastChannel for instant same-browser testing
    bc.postMessage(JSON.parse(serialized));

    // Also relay via same-origin /api/signal SSE for cross-browser & LAN device testing
    void fetch('/api/signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: channelTag,
        packet: JSON.parse(serialized),
      }),
    }).catch(() => {});

    // Publish ephemeral event to Nostr relays in background so /api/signal & local return immediately
    try {
      const signed = finalizeEvent(
        {
          kind: NOSTR_EPHEMERAL_KIND,
          created_at: Math.floor(Date.now() / 1000),
          tags: [['t', channelTag]],
          content: serialized,
        },
        sk
      );
      void Promise.any(pool.publish(NOSTR_RELAYS, signed)).catch(() => {});
    } catch {
      // Ignore individual relay publish failures; BroadcastChannel still delivers locally
    }
  };

  bc.onmessage = (ev) => {
    handleIncomingPacket(ev.data);
  };

  const unsubPoller = subscribeSignalPoller(channelTag, selfPeerId, (pkt) => {
    handleIncomingPacket(pkt as Parameters<typeof handleIncomingPacket>[0]);
  });

  const sub = pool.subscribe(
    NOSTR_RELAYS,
    {
      kinds: [NOSTR_EPHEMERAL_KIND],
      '#t': [channelTag],
      since: Math.floor(Date.now() / 1000) - 10,
    },
    {
      onevent(event) {
        try {
          const parsed = JSON.parse(event.content);
          handleIncomingPacket(parsed);
        } catch {
          // Ignore malformed events
        }
      },
    }
  );

  const heartbeat = setInterval(() => {
    if (closed || !selfState) return;
    void publishPacket({
      kind: 'presence',
      senderId: selfPeerId,
      entry: selfState,
    });
    emitPresence();
  }, 4000);

  return {
    backend: 'nostr',
    async send(event, payload) {
      await publishPacket({
        kind: 'broadcast',
        senderId: selfPeerId,
        event,
        payload,
      });
    },
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
      return () => handlers.get(event)?.delete(handler);
    },
    async trackPresence(state) {
      selfState = state;
      peers.set(selfPeerId, { entry: state, lastSeen: Date.now() });
      await publishPacket({
        kind: 'presence',
        senderId: selfPeerId,
        entry: state,
      });
      emitPresence();
    },
    onPresenceSync(handler) {
      presenceHandlers.add(handler);
      return () => presenceHandlers.delete(handler);
    },
    async close() {
      closed = true;
      clearInterval(heartbeat);
      await publishPacket({
        kind: 'presence-leave',
        senderId: selfPeerId,
      });
      try {
        sub.close();
      } catch {
        // Ignore already-closed relay subscription
      }
      try {
        pool.close(NOSTR_RELAYS);
      } catch {
        // Ignore already-closed Nostr WebSockets
      }
      unsubPoller();
      bc.close();
    },
  };
}

/**
 * Local BroadcastChannel + same-server /api/signal SSE relay fallback.
 * Works across tabs, different browsers, and LAN devices (e.g. localhost <-> 192.168.x.x).
 */
async function createBroadcastChannel(
  channelName: string,
  selfPeerId: string
): Promise<SignalingChannel> {
  const channelTag = `talkp2p-v1-${channelName}`;
  const bc = new BroadcastChannel(`talk_sig_${channelName}`);
  const handlers = new Map<string, Set<(p: Record<string, unknown>) => void>>();
  const presenceHandlers = new Set<(entries: PresenceEntry[]) => void>();
  const peers = new Map<string, { entry: PresenceEntry; lastSeen: number }>();
  const seenEventIds = new Set<string>();
  let selfState: PresenceEntry | null = null;
  let closed = false;

  const emitPresence = () => {
    const now = Date.now();
    for (const [id, info] of peers.entries()) {
      if (now - info.lastSeen > 8000) peers.delete(id);
    }
    const list = Array.from(peers.values()).map((v) => v.entry);
    presenceHandlers.forEach((fn) => fn(list));
  };

  const publishLocal = (packet: {
    kind: 'broadcast' | 'presence' | 'presence-leave';
    event?: string;
    payload?: Record<string, unknown>;
    senderId: string;
    entry?: PresenceEntry;
  }) => {
    if (closed) return;
    const msgWithId = JSON.parse(
      JSON.stringify({
        ...packet,
        msgId: `${selfPeerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      })
    );
    bc.postMessage(msgWithId);
    void fetch('/api/signal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channel: channelTag,
        packet: msgWithId,
      }),
    }).catch(() => {});
  };

  const handleIncoming = (msg: {
    kind: 'broadcast' | 'presence' | 'presence-leave';
    event?: string;
    payload?: Record<string, unknown>;
    senderId?: string;
    entry?: PresenceEntry;
    msgId?: string;
  }) => {
    if (closed || msg.senderId === selfPeerId) return;
    if (msg.msgId) {
      if (seenEventIds.has(msg.msgId)) return;
      seenEventIds.add(msg.msgId);
      if (seenEventIds.size > 500) {
        const first = seenEventIds.values().next().value;
        if (first) seenEventIds.delete(first);
      }
    }

    if (msg.kind === 'broadcast' && msg.event) {
      handlers.get(msg.event)?.forEach((fn) => fn(msg.payload ?? {}));
    } else if (msg.kind === 'presence' && msg.entry) {
      const isNew = !peers.has(msg.entry.peerId);
      peers.set(msg.entry.peerId, { entry: msg.entry, lastSeen: Date.now() });
      emitPresence();
      if (isNew && selfState) {
        publishLocal({
          kind: 'presence',
          senderId: selfPeerId,
          entry: selfState,
        });
      }
    } else if (msg.kind === 'presence-leave' && msg.senderId) {
      peers.delete(msg.senderId);
      emitPresence();
    }
  };

  bc.onmessage = (ev) => {
    handleIncoming(ev.data);
  };

  const unsubPoller = subscribeSignalPoller(channelTag, selfPeerId, (pkt) => {
    handleIncoming(pkt as Parameters<typeof handleIncoming>[0]);
  });

  const heartbeat = setInterval(() => {
    if (closed || !selfState) return;
    publishLocal({
      kind: 'presence',
      senderId: selfPeerId,
      entry: selfState,
    });
    emitPresence();
  }, 2500);

  return {
    backend: 'local-broadcast',
    async send(event, payload) {
      publishLocal({
        kind: 'broadcast',
        senderId: selfPeerId,
        event,
        payload,
      });
    },
    on(event, handler) {
      if (!handlers.has(event)) handlers.set(event, new Set());
      handlers.get(event)!.add(handler);
      return () => handlers.get(event)?.delete(handler);
    },
    async trackPresence(state) {
      selfState = state;
      peers.set(selfPeerId, { entry: state, lastSeen: Date.now() });
      publishLocal({
        kind: 'presence',
        senderId: selfPeerId,
        entry: state,
      });
      emitPresence();
    },
    onPresenceSync(handler) {
      presenceHandlers.add(handler);
      return () => presenceHandlers.delete(handler);
    },
    async close() {
      closed = true;
      clearInterval(heartbeat);
      publishLocal({ kind: 'presence-leave', senderId: selfPeerId });
      unsubPoller();
      bc.close();
    },
  };
}
