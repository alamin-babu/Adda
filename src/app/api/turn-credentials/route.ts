import { NextResponse } from 'next/server';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/**
 * Returns free public STUN servers plus optional TURN servers (no credit card options supported):
 * 1. Metered.ca Free TURN (no card required): METERED_APP_NAME + METERED_API_KEY
 * 2. Cloudflare Realtime TURN: CLOUDFLARE_TURN_KEY_ID + CLOUDFLARE_TURN_API_TOKEN
 * 3. Custom static TURN (e.g. coturn / OpenRelay): CUSTOM_TURN_URLS + CUSTOM_TURN_USERNAME + CUSTOM_TURN_CREDENTIAL
 */
export async function GET() {
  const meteredApp = process.env.METERED_APP_NAME?.trim();
  const meteredKey = process.env.METERED_API_KEY?.trim();

  if (meteredApp && meteredKey) {
    try {
      const res = await fetch(
        `https://${meteredApp}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(meteredKey)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const turnServers = (await res.json()) as RTCIceServer[];
        if (Array.isArray(turnServers) && turnServers.length > 0) {
          return NextResponse.json({
            iceServers: [...DEFAULT_STUN_SERVERS, ...turnServers],
            hasTurn: true,
          });
        }
      }
    } catch {
      // Fall through to next provider
    }
  }

  const customUrls = process.env.CUSTOM_TURN_URLS?.trim();
  if (customUrls) {
    const urls = customUrls
      .split(',')
      .map((u) => u.trim())
      .filter(Boolean);
    if (urls.length > 0) {
      const entry: RTCIceServer = { urls };
      if (process.env.CUSTOM_TURN_USERNAME) {
        entry.username = process.env.CUSTOM_TURN_USERNAME;
      }
      if (process.env.CUSTOM_TURN_CREDENTIAL) {
        entry.credential = process.env.CUSTOM_TURN_CREDENTIAL;
      }
      return NextResponse.json({
        iceServers: [...DEFAULT_STUN_SERVERS, entry],
        hasTurn: true,
      });
    }
  }

  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN?.trim();

  if (!keyId || !apiToken) {
    return NextResponse.json({
      iceServers: DEFAULT_STUN_SERVERS,
      hasTurn: false,
    });
  }

  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ttl: 3600 }),
        cache: 'no-store',
      }
    );

    if (!res.ok) {
      return NextResponse.json({
        iceServers: DEFAULT_STUN_SERVERS,
        hasTurn: false,
      });
    }

    const data = (await res.json()) as { iceServers?: RTCIceServer[] };
    return NextResponse.json({
      iceServers: [...DEFAULT_STUN_SERVERS, ...(data.iceServers ?? [])],
      hasTurn: true,
    });
  } catch {
    return NextResponse.json({
      iceServers: DEFAULT_STUN_SERVERS,
      hasTurn: false,
    });
  }
}
