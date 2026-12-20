import { NextRequest, NextResponse } from 'next/server';
import {
  dismissReport,
  getAdminSnapshot,
  manualBanIp,
  unbanIp,
} from '@/lib/safety';

function verifyAdmin(req: NextRequest): { ok: boolean; configured: boolean } {
  const secret = process.env.ADMIN_SECRET?.trim();
  if (!secret) {
    return { ok: false, configured: false };
  }
  const auth = req.headers.get('authorization');
  const token = auth?.startsWith('Bearer ')
    ? auth.slice(7).trim()
    : req.headers.get('x-admin-secret')?.trim() || '';
  return { ok: token === secret, configured: true };
}

export async function GET(req: NextRequest) {
  const check = verifyAdmin(req);
  if (!check.configured) {
    return NextResponse.json(
      {
        error: 'ADMIN_SECRET is not configured in environment variables.',
        configured: false,
      },
      { status: 503 }
    );
  }
  if (!check.ok) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const snapshot = await getAdminSnapshot();
    return NextResponse.json(snapshot);
  } catch (err) {
    console.error('[api/admin] GET error:', err);
    return NextResponse.json(
      { error: 'Failed to load admin snapshot' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const check = verifyAdmin(req);
  if (!check.configured) {
    return NextResponse.json(
      {
        error: 'ADMIN_SECRET is not configured in environment variables.',
        configured: false,
      },
      { status: 503 }
    );
  }
  if (!check.ok) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: 'ban' | 'unban' | 'dismiss_report';
      ipHash?: string;
      hours?: number;
      reason?: string;
      reportId?: string;
    };

    if (body.action === 'unban' && body.ipHash) {
      await unbanIp(body.ipHash);
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'ban' && body.ipHash) {
      const rec = await manualBanIp({
        ipHash: body.ipHash,
        hours: Number(body.hours ?? 24),
        reason: body.reason?.trim() || 'Moderator ban',
      });
      return NextResponse.json({ ok: true, ban: rec });
    }

    if (body.action === 'dismiss_report' && body.reportId) {
      await dismissReport(body.reportId);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err) {
    console.error('[api/admin] POST error:', err);
    return NextResponse.json({ error: 'Admin action failed' }, { status: 500 });
  }
}
