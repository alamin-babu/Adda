'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Ban,
  Check,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';

interface EvidenceMessage {
  sender: string;
  text: string;
  timestamp: number;
}

interface StoredReport {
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

interface IpBanRecord {
  ipHash: string;
  reason: string;
  offenseCount: number;
  bannedAt: number;
  expiresAt: number;
}

interface AdminSnapshot {
  tursoEnabled: boolean;
  onlineUsers: number;
  totals: {
    totalUsersCreated: number;
    totalMessages: number;
    totalPhotos: number;
    totalStrangerMatches: number;
    totalRoomCalls: number;
    totalReports: number;
  };
  reports: StoredReport[];
  activeBans: IpBanRecord[];
}

function formatRemaining(expiresAt: number): string {
  const diffMs = Math.max(0, expiresAt - Date.now());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `${mins}m left`;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs < 24) return `${hrs}h ${remMins}m left`;
  const days = Math.floor(hrs / 24);
  return `${days}d ${hrs % 24}h left`;
}

export default function AdminPage() {
  const [secret, setSecret] = useState('');
  const [unlocked, setUnlocked] = useState(false);
  const [snapshot, setSnapshot] = useState<AdminSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadSnapshot = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Access denied');
        setUnlocked(false);
        return;
      }
      setSnapshot(data as AdminSnapshot);
      setUnlocked(true);
      try {
        sessionStorage.setItem('adda_admin_secret', token);
      } catch {
        // Ignore storage errors
      }
    } catch {
      setError('Failed to reach /api/admin');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('adda_admin_secret');
      if (saved) {
        setSecret(saved);
        void loadSnapshot(saved);
      }
    } catch {
      // Ignore
    }
  }, [loadSnapshot]);

  const runAction = async (payload: Record<string, unknown>, id: string) => {
    setBusyId(id);
    try {
      const res = await fetch('/api/admin', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${secret}`,
        },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        await loadSnapshot(secret);
      }
    } finally {
      setBusyId(null);
    }
  };

  if (!unlocked || !snapshot) {
    return (
      <div className="min-h-screen bg-[#070f0c] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-sm rounded-3xl bg-white/5 border border-white/10 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-emerald-400" />
              <h1 className="text-base font-semibold">Adda Admin &amp; Safety</h1>
            </div>
            <Link
              href="/"
              className="text-xs text-slate-400 hover:text-white flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              App
            </Link>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Enter your <code className="text-emerald-400">ADMIN_SECRET</code> to
            view anonymous analytics, safety reports, and active IP bans.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadSnapshot(secret);
            }}
            className="space-y-3"
          >
            <input
              type="password"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="ADMIN_SECRET"
              required
              className="w-full px-3.5 py-2.5 rounded-2xl bg-black/40 border border-white/15 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
            {error && <p className="text-xs text-rose-400">{error}</p>}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white"
            >
              {loading ? 'Checking...' : 'Unlock Console'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const statCards = [
    { label: 'Live Online', value: snapshot.onlineUsers, accent: 'text-emerald-400' },
    { label: 'Users Created', value: snapshot.totals.totalUsersCreated, accent: 'text-indigo-400' },
    { label: 'Total Messages', value: snapshot.totals.totalMessages, accent: 'text-sky-400' },
    { label: 'Total Photos', value: snapshot.totals.totalPhotos, accent: 'text-violet-400' },
    { label: 'Stranger Matches', value: snapshot.totals.totalStrangerMatches, accent: 'text-amber-400' },
    { label: 'Room Calls', value: snapshot.totals.totalRoomCalls, accent: 'text-teal-400' },
    { label: 'Total Reports', value: snapshot.totals.totalReports, accent: 'text-rose-400' },
    { label: 'Active Bans', value: snapshot.activeBans.length, accent: 'text-orange-400' },
  ];

  return (
    <div className="min-h-screen bg-[#070f0c] text-slate-100 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
              Adda Admin &amp; Safety Console
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">
              Zero-PII aggregate analytics ({snapshot.tursoEnabled ? 'Turso SQL' : 'In-memory mode'})
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadSnapshot(secret)}
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              href="/"
              className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Adda
            </Link>
          </div>
        </div>

        {/* Anonymous Analytics Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {statCards.map((c) => (
            <div
              key={c.label}
              className="p-4 rounded-2xl bg-white/5 border border-white/10"
            >
              <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <Users className="w-3 h-3 opacity-70" />
                {c.label}
              </div>
              <div className={`text-2xl font-semibold mt-1 ${c.accent}`}>
                {c.value.toLocaleString()}
              </div>
            </div>
          ))}
        </div>

        {/* Active IP Bans */}
        <section className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <Ban className="w-4 h-4 text-amber-400" />
            Active Temporary Bans ({snapshot.activeBans.length})
          </h2>
          {snapshot.activeBans.length === 0 ? (
            <p className="text-xs text-slate-400">No active IP bans right now.</p>
          ) : (
            <div className="space-y-2">
              {snapshot.activeBans.map((ban) => (
                <div
                  key={ban.ipHash}
                  className="p-3 rounded-2xl bg-black/30 border border-white/10 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-mono text-slate-200">
                      Hash: {ban.ipHash.slice(0, 12)}... &bull; Offense #{ban.offenseCount}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {ban.reason} &bull;{' '}
                      <span className="text-amber-400">
                        {formatRemaining(ban.expiresAt)}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busyId === ban.ipHash}
                    onClick={() =>
                      void runAction(
                        { action: 'unban', ipHash: ban.ipHash },
                        ban.ipHash
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Unban
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Safety Reports Queue */}
        <section className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-3">
          <h2 className="text-sm font-semibold flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-rose-400" />
            Submitted Safety Reports ({snapshot.reports.length})
          </h2>
          {snapshot.reports.length === 0 ? (
            <p className="text-xs text-slate-400">
              No safety reports submitted yet.
            </p>
          ) : (
            <div className="space-y-3">
              {snapshot.reports.map((rep) => (
                <div
                  key={rep.id}
                  className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-rose-500/20 text-rose-300 text-[11px] font-semibold">
                        {rep.reason}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400">
                        Target: {rep.reportedIpHash.slice(0, 10)}...
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {new Date(rep.createdAt).toLocaleString()}
                    </span>
                  </div>

                  {rep.details && (
                    <p className="text-xs text-slate-200">{rep.details}</p>
                  )}

                  {rep.evidence.length > 0 && (
                    <div className="p-2.5 rounded-xl bg-white/5 space-y-1 max-h-36 overflow-y-auto">
                      {rep.evidence.map((ev, i) => (
                        <div key={i} className="text-[11px] text-slate-300">
                          <span className="font-semibold text-slate-400">
                            {ev.sender}:{' '}
                          </span>
                          {ev.text}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() =>
                        void runAction(
                          {
                            action: 'ban',
                            ipHash: rep.reportedIpHash,
                            hours: 24,
                            reason: rep.reason,
                          },
                          rep.id
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-xs font-semibold text-white"
                    >
                      Ban 24h
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() =>
                        void runAction(
                          {
                            action: 'ban',
                            ipHash: rep.reportedIpHash,
                            hours: 168,
                            reason: rep.reason,
                          },
                          rep.id
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-semibold text-white"
                    >
                      Ban 7d
                    </button>
                    <button
                      type="button"
                      disabled={busyId === rep.id}
                      onClick={() =>
                        void runAction(
                          { action: 'dismiss_report', reportId: rep.id },
                          rep.id
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-medium text-slate-200 flex items-center gap-1 ml-auto"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
