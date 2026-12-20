'use client';

import React, { useState } from 'react';
import { Ban, Flag, ShieldAlert, X } from 'lucide-react';

const REPORT_REASONS = [
  'Harassment or abuse',
  'Spam or scam',
  'Inappropriate content',
  'Under 18',
  'Other',
] as const;

interface ReportModalProps {
  target: { peerId: string; peerName: string } | null;
  onClose: () => void;
  onBlockOnly: (peerId: string, peerName: string) => void;
  onSubmitReport: (params: {
    peerId: string;
    peerName: string;
    reason: string;
    details: string;
    alsoBlock: boolean;
    includeEvidence: boolean;
  }) => Promise<void>;
}

export function ReportModal({
  target,
  onClose,
  onBlockOnly,
  onSubmitReport,
}: ReportModalProps) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [includeEvidence, setIncludeEvidence] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  if (!target) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSubmitReport({
        peerId: target.peerId,
        peerName: target.peerName,
        reason,
        details: details.trim(),
        alsoBlock,
        includeEvidence,
      });
      setDetails('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-modal-title"
    >
      <div className="w-full max-w-md rounded-3xl glass-panel border border-adda p-5 sm:p-6 space-y-4 animate-panel-in">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
            </div>
            <div className="min-w-0">
              <h3
                id="report-modal-title"
                className="text-sm font-semibold text-adda truncate"
              >
                Safety &amp; Report
              </h3>
              <p className="text-[11px] text-adda-muted truncate">
                Session with {target.peerName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety modal"
            className="p-1.5 rounded-xl surface-elevated text-adda-muted hover:text-adda"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-[11px] font-medium text-adda-muted">
              Reason for reporting
            </label>
            <div className="flex flex-wrap gap-1.5">
              {REPORT_REASONS.map((item) => {
                const active = reason === item;
                return (
                  <button
                    key={item}
                    type="button"
                    onClick={() => setReason(item)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition ${
                      active
                        ? 'bg-rose-600 text-white shadow-sm'
                        : 'surface-elevated text-adda-muted hover:text-adda'
                    }`}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="report-details"
              className="block text-[11px] font-medium text-adda-muted"
            >
              Details (optional)
            </label>
            <textarea
              id="report-details"
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              maxLength={300}
              rows={2}
              placeholder="Briefly describe what happened..."
              className="w-full px-3 py-2 rounded-2xl bg-adda-input border border-adda text-xs text-adda placeholder:text-adda-muted focus:outline-none focus:border-rose-500 resize-none"
            />
          </div>

          <div className="space-y-2 pt-0.5">
            <label className="flex items-center gap-2 text-xs text-adda cursor-pointer">
              <input
                type="checkbox"
                checked={alsoBlock}
                onChange={(e) => setAlsoBlock(e.target.checked)}
                className="rounded border-adda accent-rose-500"
              />
              <span>Block this person (never match again)</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-adda cursor-pointer">
              <input
                type="checkbox"
                checked={includeEvidence}
                onChange={(e) => setIncludeEvidence(e.target.checked)}
                className="rounded border-adda accent-indigo-500"
              />
              <span>Include recent text messages for safety review</span>
            </label>
          </div>

          <p className="text-[11px] text-adda-muted leading-relaxed">
            Unreported chats are never saved. Only reported text excerpts are stored for safety review.
          </p>

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="button"
              onClick={() => onBlockOnly(target.peerId, target.peerName)}
              className="btn-tactile sm:flex-1 py-2.5 px-3 rounded-2xl surface-elevated hover:opacity-90 text-xs font-semibold text-adda flex items-center justify-center gap-1.5"
            >
              <Ban className="w-3.5 h-3.5 text-amber-500" />
              Block Only
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="btn-tactile sm:flex-1 py-2.5 px-3 rounded-2xl bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
            >
              <Flag className="w-3.5 h-3.5" />
              {submitting ? 'Submitting...' : 'Submit Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
