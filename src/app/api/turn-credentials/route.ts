import { NextResponse } from 'next/server';

const DEFAULT_STUN_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
];

/**
 * Returns free public STUN servers by default.
 * If CLOUDFLARE_TURN_KEY_ID and CLOUDFLARE_TURN_API_TOKEN are configured
 * in Vercel environment variables, also issues short-lived TURN credentials
 * (Cloudflare Realtime TURN free tier: 1,000 GB/month).
 */
export async function GET() {
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN;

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
