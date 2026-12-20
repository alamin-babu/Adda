import { NextRequest, NextResponse } from 'next/server';
import {
  getClientIpHash,
  recordAbuseReport,
  type EvidenceMessage,
} from '@/lib/safety';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      reporterPeerId?: unknown;
      reportedPeerId?: unknown;
      reason?: unknown;
      details?: unknown;
      evidence?: unknown;
    };

    const reporterPeerId =
      typeof body.reporterPeerId === 'string'
        ? body.reporterPeerId.trim().slice(0, 128)
        : 'anonymous';
    const reportedPeerId =
      typeof body.reportedPeerId === 'string'
        ? body.reportedPeerId.trim().slice(0, 128)
        : '';
    const reason =
      typeof body.reason === 'string' ? body.reason.trim().slice(0, 80) : '';

    if (!reportedPeerId || !reason) {
      return NextResponse.json(
        { error: 'reportedPeerId and reason are required' },
        { status: 400 }
      );
    }

    const details =
      typeof body.details === 'string' && body.details.trim()
        ? body.details.trim().slice(0, 500)
        : null;

    const evidence: EvidenceMessage[] = Array.isArray(body.evidence)
      ? body.evidence
          .slice(-20)
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) && typeof item === 'object'
          )
          .map((item) => ({
            sender:
              typeof item.sender === 'string'
                ? item.sender.slice(0, 64)
                : 'Unknown',
            text:
              typeof item.text === 'string' ? item.text.slice(0, 400) : '',
            timestamp:
              typeof item.timestamp === 'number' &&
              Number.isFinite(item.timestamp)
                ? item.timestamp
                : Date.now(),
          }))
          .filter((item) => item.text.length > 0)
      : [];

    const reportId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `rep_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;

    const reporterIpHash = getClientIpHash(req);
    const result = await recordAbuseReport({
      reportId,
      reporterPeerId,
      reporterIpHash,
      reportedPeerId,
      reason,
      details,
      evidence,
    });

    return NextResponse.json({
      ok: true,
      reportId,
      autoBanned: result.autoBanned,
    });
  } catch (err) {
    console.error('[api/report] Failed to store report:', err);
    return NextResponse.json(
      { error: 'Failed to submit report' },
      { status: 500 }
    );
  }
}
