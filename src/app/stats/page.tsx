'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Database,
  MessageSquare,
  PhoneCall,
  RefreshCw,
  Shuffle,
  UserCheck,
  Users,
} from 'lucide-react';

interface MetricBucket {
  minute: number;
  messages: number;
  photos: number;
  matches: number;
  calls: number;
}

interface StatsResponse {
  tursoEnabled: boolean;
  onlineUsers: number;
  onlineGuests: number;
  onlineProfiles: number;
  totalProfiles: number;
  messagesPerMinute: number;
  messagesLastHour: number;
  photosLastHour: number;
  matchesToday: number;
  roomCallsToday: number;
  recentBuckets: MetricBucket[];
}

export default function StatsPage() {
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string>('');

  const fetchStats = async () => {
    try {
      const res = await fetch('/api/metrics', { cache: 'no-store' });
      const data = (await res.json()) as StatsResponse;
      setStats(data);
      setLastUpdated(new Date().toLocaleTimeString());
    } catch {
      // Ignore transient fetch errors
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchStats();
    const id = setInterval(() => void fetchStats(), 10_000);
    return () => clearInterval(id);
  }, []);

  const maxMsgs = Math.max(
    1,
    ...(stats?.recentBuckets.map((b) => b.messages) ?? [1])
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-xl font-bold flex items-center gap-2">
                <Activity className="w-5 h-5 text-indigo-400" />
                Live Network & Usage Stats
              </h1>
              <p className="text-xs text-slate-400">
                Privacy-preserving counts from Turso • Auto-refreshes every 10s
                {lastUpdated ? ` • Updated ${lastUpdated}` : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void fetchStats()}
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {loading ? (
          <div className="p-12 text-center text-sm text-slate-400">
            Loading live metrics...
          </div>
        ) : !stats?.tursoEnabled ? (
          <div className="p-6 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
            <h2 className="text-sm font-semibold text-amber-300 flex items-center gap-2">
              <Database className="w-4 h-4" />
              Turso Not Connected Yet
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Add <code className="px-1.5 py-0.5 rounded bg-slate-900">TURSO_DATABASE_URL</code> and{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-900">TURSO_AUTH_TOKEN</code> to your{' '}
              <code className="px-1.5 py-0.5 rounded bg-slate-900">.env.local</code> (or Vercel Environment Variables) to enable live analytics and zero-knowledge cross-device profiles.
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <StatCard
                icon={<Users className="w-4 h-4 text-emerald-400" />}
                label="Online Users Now"
                value={stats.onlineUsers}
                sub={`${stats.onlineProfiles} Profiles • ${stats.onlineGuests} Guests`}
              />
              <StatCard
                icon={<MessageSquare className="w-4 h-4 text-indigo-400" />}
                label="Messages / Minute"
                value={stats.messagesPerMinute}
                sub={`${stats.messagesLastHour} msgs • ${stats.photosLastHour} photos (1h)`}
              />
              <StatCard
                icon={<UserCheck className="w-4 h-4 text-sky-400" />}
                label="Registered Profiles"
                value={stats.totalProfiles}
                sub="Zero-knowledge encrypted in Turso"
              />
              <StatCard
                icon={<PhoneCall className="w-4 h-4 text-pink-400" />}
                label="Matches & Calls (24h)"
                value={stats.matchesToday + stats.roomCallsToday}
                sub={`${stats.matchesToday} Stranger • ${stats.roomCallsToday} Room Calls`}
              />
            </div>

            <div className="p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold flex items-center gap-2">
                  <Shuffle className="w-4 h-4 text-indigo-400" />
                  Messages Per Minute (Last 15 Minutes)
                </h2>
                <span className="text-[11px] text-slate-400">
                  Only counts are stored — zero message content
                </span>
              </div>

              {stats.recentBuckets.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  No messages recorded in the last 15 minutes.
                </div>
              ) : (
                <div className="flex items-end gap-2 h-40 pt-4">
                  {stats.recentBuckets.map((b) => {
                    const heightPct = Math.max(
                      6,
                      Math.round((b.messages / maxMsgs) * 100)
                    );
                    const timeLabel = new Date(
                      b.minute * 60_000
                    ).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    return (
                      <div
                        key={b.minute}
                        className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end"
                      >
                        <span className="text-[10px] text-slate-400">
                          {b.messages}
                        </span>
                        <div
                          style={{ height: `${heightPct}%` }}
                          className="w-full max-w-[36px] rounded-t-lg bg-indigo-500/80 hover:bg-indigo-400 transition"
                          title={`${timeLabel}: ${b.messages} msgs, ${b.photos} photos`}
                        />
                        <span className="text-[10px] text-slate-500 truncate">
                          {timeLabel}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function StatCard({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  sub: string;
}) {
  return (
    <div className="p-4 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>{label}</span>
        {icon}
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
      <div className="text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}
