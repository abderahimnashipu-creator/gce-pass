'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, RefreshCw } from 'lucide-react';

export default function AdminStatsPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadStats(adminUserId: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminUserId }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Could not load stats');
      else setStats(data);
    } catch {
      setError('Network error loading stats');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const raw = localStorage.getItem('gce_user');
    if (!raw) { router.replace('/'); return; }
    const parsed = JSON.parse(raw);
    if (parsed.role !== 'admin') { router.replace('/dashboard'); return; }
    setUser(parsed);
    loadStats(parsed.id);
  }, [router]);

  if (!user) return null;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-5">
      <div className="flex items-center justify-between">
        <button onClick={() => router.push('/admin/upload')} className="flex items-center gap-1.5 text-xs text-slate-400">
          <ArrowLeft className="w-4 h-4" /> Back to Upload
        </button>
        <button onClick={() => loadStats(user.id)} disabled={loading} className="flex items-center gap-1.5 text-xs font-bold text-emerald-400">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>
            <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <h1 className="text-lg font-extrabold text-white">GCE Pass Business &amp; Growth Stats</h1>
        {error && <p className="text-xs font-bold text-rose-400">{error}</p>}
        {stats && (
          <>
            <div className="rounded-xl bg-emerald-950/30 border border-emerald-500/30 p-3.5 space-y-2.5">
              <div className="flex items-baseline justify-between">
                <div>
                  <p className="text-[11px] text-slate-400">All-Time Revenue</p>
                  <p className="text-xl font-extrabold text-emerald-400">{Number(stats.totalRevenueXaf).toLocaleString()} XAF</p>
                </div>
                <span className="text-xs font-bold text-slate-300">{stats.monthlyPlans} Mo • {stats.annualPlans} Yr</span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-emerald-500/20 text-center">
                <div>
                  <p className="text-[10px] text-slate-400">Last 24h</p>
                  <p className="text-xs font-extrabold text-white">{Number(stats.rev24h).toLocaleString()} XAF</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Last 48h</p>
                  <p className="text-xs font-extrabold text-white">{Number(stats.rev48h).toLocaleString()} XAF</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Last 7 Days</p>
                  <p className="text-xs font-extrabold text-emerald-300">{Number(stats.rev7d).toLocaleString()} XAF</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-teal-950/30 border border-teal-500/30 p-3.5">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-extrabold text-teal-300">🏆 5-Player Evening Study Groups</p>
                <span className="text-[10px] text-slate-400">Auto-purges &gt; 7 days</span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                  <p className="text-[10px] text-slate-400">Live Now</p>
                  <p className="text-sm font-extrabold text-teal-300">{stats.activeStudyGroups || 0}/100</p>
                </div>
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                  <p className="text-[10px] text-slate-400">Last 24h</p>
                  <p className="text-sm font-extrabold text-white">{stats.studyGroups24h || 0}</p>
                </div>
                <div className="rounded-lg bg-slate-950/80 border border-slate-800 p-2">
                  <p className="text-[10px] text-slate-400">Last 7 Days</p>
                  <p className="text-sm font-extrabold text-emerald-300">{stats.studyGroups7d || 0}</p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Total Users</p>
                <p className="text-lg font-extrabold text-white">{stats.totalUsers}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">New (24h)</p>
                <p className="text-lg font-extrabold text-sky-400">+{stats.newLast24h}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Active Trials</p>
                <p className="text-lg font-extrabold text-amber-400">{stats.activeTrials}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Active Paid</p>
                <p className="text-lg font-extrabold text-emerald-400">{stats.activePaid}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Repeat Renewals</p>
                <p className="text-lg font-extrabold text-purple-400">{stats.repeatRenewals}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Trial → Paid Rate</p>
                <p className="text-lg font-extrabold text-teal-300">{stats.conversionRate}%</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Expired Users</p>
                <p className="text-lg font-extrabold text-rose-400">{stats.expiredUsers}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
                <p className="text-[11px] text-slate-400">Live Class Rooms</p>
                <p className="text-lg font-extrabold text-amber-300">{stats.activeClasses}</p>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
