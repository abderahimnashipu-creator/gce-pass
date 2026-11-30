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
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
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
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">Total Users</p>
              <p className="text-xl font-extrabold text-white">{stats.totalUsers}</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">New (24h)</p>
              <p className="text-xl font-extrabold text-sky-400">+{stats.newLast24h}</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">Active Trials</p>
              <p className="text-xl font-extrabold text-amber-400">{stats.activeTrials}</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">Active Paid</p>
              <p className="text-xl font-extrabold text-emerald-400">{stats.activePaid}</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">Repeat Renewals</p>
              <p className="text-xl font-extrabold text-purple-400">{stats.repeatRenewals}</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">Expired Users</p>
              <p className="text-xl font-extrabold text-rose-400">{stats.expiredUsers}</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-emerald-900/60 p-3">
              <p className="text-[11px] text-slate-400">Total Revenue</p>
              <p className="text-base font-extrabold text-emerald-400">{Number(stats.totalRevenueXaf).toLocaleString()} XAF</p>
              <p className="text-[10px] text-slate-400 mt-0.5">{stats.monthlyPlans} Mo • {stats.annualPlans} Yr</p>
            </div>
            <div className="rounded-xl bg-slate-950 border border-slate-800 p-3">
              <p className="text-[11px] text-slate-400">Live Class Rooms</p>
              <p className="text-xl font-extrabold text-amber-300">{stats.activeClasses}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
        }
    
