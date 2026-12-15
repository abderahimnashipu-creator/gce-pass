'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ArrowLeft, RefreshCw, Send, Radio, MessageCircle, Check } from 'lucide-react';

interface OnlineStudent {
  phone: string;
  name: string;
  department: string;
}

const DEFAULT_WA_CAMPAIGN = `🚀 *UPDATE FROM GCE PASS CAMEROON!* 🇨🇲📚

Hello candidate! Good news:
1️⃣ *Free Access Extended!* Your account is active with 12+ free days remaining—just open the app and continue revising immediately.
2️⃣ *New AI Study Partners!* You can now select *"Play with AI Partners"* in Study Group to practice 1-on-5 anytime.
3️⃣ *Direct Support:* Tap the green *Help / Support* button inside the app anytime.

⚠️ *Security Notice:* Official message from +237 6 75 55 77 52. We NEVER ask for passwords or MoMo transfers on WhatsApp.

👉 Open GCE Pass now:
https://vercel.app`;

export default function AdminStatsPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [onlineStudents, setOnlineStudents] = useState<OnlineStudent[]>([]);
  const [targetDept, setTargetDept] = useState('ALL');
  const [inviteTitle, setInviteTitle] = useState('Guided Study Group starting now — join to revise together!');
  const [inviteRoomCode, setInviteRoomCode] = useState('');
  const [broadcastSent, setBroadcastSent] = useState(false);

  const [waMessage, setWaMessage] = useState(DEFAULT_WA_CAMPAIGN);
  const [sentPhones, setSentPhones] = useState<Record<string, boolean>>({});
  const lobbyChannelRef = useRef<any>(null);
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
    try {
      const savedSent = localStorage.getItem('gce_wa_sent_v1');
      if (savedSent) setSentPhones(JSON.parse(savedSent));
    } catch {}
    loadStats(parsed.id);

    const channel = supabase.channel('gce_live_lobby');
    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const list: OnlineStudent[] = [];
        for (const entries of Object.values(state)) {
          const first = (entries as any[])?.[0];
          if (first?.phone && String(first.phone) !== String(parsed.phone_number)) {
            list.push({
              phone: String(first.phone),
              name: first.name || `Student ••${String(first.phone).slice(-4)}`,
              department: first.department || 'General',
            });
          }
        }
        setOnlineStudents(list);
      })
      .subscribe();

    lobbyChannelRef.current = channel;
    return () => {
      supabase.removeChannel(channel);
    };
  }, [router]);
    async function handleBroadcastInvite(e: React.FormEvent) {
    e.preventDefault();
    if (onlineStudents.length === 0 || !lobbyChannelRef.current || !inviteTitle.trim()) return;
    await lobbyChannelRef.current.send({
      type: 'broadcast',
      event: 'study_invite',
      payload: {
        department: targetDept,
        title: inviteTitle.trim(),
        roomCode: inviteRoomCode.trim().toUpperCase(),
      },
    });
    setBroadcastSent(true);
    setTimeout(() => setBroadcastSent(false), 3500);
  }

  function handleSendWhatsApp(phone: string, customText?: string) {
    const cleanPhone = String(phone).replace(/\D/g, '');
    const msg = encodeURIComponent(customText || waMessage);
    if (!customText) {
      const updated = { ...sentPhones, [cleanPhone]: true };
      setSentPhones(updated);
      try { localStorage.setItem('gce_wa_sent_v1', JSON.stringify(updated)); } catch {}
    }
    const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    window.location.href = isMobile
      ? `whatsapp://send?phone=${cleanPhone}&text=${msg}`
      : `https://whatsapp.com{cleanPhone}&text=${msg}`;
  }

  function handleResetSentMarks() {
    setSentPhones({});
    try { localStorage.removeItem('gce_wa_sent_v1'); } catch {}
  }

  if (!user) return null;

  const deptCounts = onlineStudents.reduce<Record<string, number>>((acc, s) => {
    acc[s.department] = (acc[s.department] || 0) + 1;
    return acc;
  }, {});
  const availableDepts = Object.keys(deptCounts);
  const allStudentsList: { phone: string; department: string; isExpired: boolean }[] = stats?.studentPhones || [];
  const sentCount = allStudentsList.filter((s) => sentPhones[String(s.phone).replace(/\D/g, '')]).length;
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

        <div className="rounded-xl bg-sky-950/30 border border-sky-500/40 p-3.5 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-emerald-400 animate-pulse" />
              Online Right Now: <span className="text-white text-sm">{onlineStudents.length} Students</span>
            </p>
            <span className="text-[10px] text-slate-400">Live Presence</span>
          </div>

          {availableDepts.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {availableDepts.map((dept) => (
                <button
                  key={dept}
                  type="button"
                  onClick={() => setTargetDept(dept)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold border transition ${
                    targetDept === dept
                      ? 'bg-teal-500 text-slate-950 border-teal-400'
                      : 'bg-slate-950 text-slate-200 border-slate-700'
                  }`}
                >
                  {dept}: {deptCounts[dept]}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={handleBroadcastInvite} className="space-y-2 pt-2 border-t border-sky-500/20">
            <p className="text-[11px] font-bold text-teal-300">📣 Send Live Study Group Banner</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={targetDept}
                onChange={(e) => setTargetDept(e.target.value)}
                disabled={onlineStudents.length === 0}
                className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white disabled:opacity-50"
              >
                <option value="ALL">All Departments ({onlineStudents.length})</option>
                {availableDepts.map((d) => (
                  <option key={d} value={d}>{d} ({deptCounts[d]} online)</option>
                ))}
              </select>
              <input
                type="text"
                value={inviteRoomCode}
                onChange={(e) => setInviteRoomCode(e.target.value)}
                placeholder="Room Code (optional)"
                maxLength={10}
                disabled={onlineStudents.length === 0}
                className="rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={onlineStudents.length === 0}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed px-3 py-2 text-xs font-extrabold text-slate-950"
              >
                <Send className="w-3.5 h-3.5" />
                {onlineStudents.length === 0
                  ? 'No Students Online'
                  : broadcastSent
                  ? 'Banner Sent!'
                  : 'Notify Students'}
              </button>
            </div>
            <input
              type="text"
              value={inviteTitle}
              onChange={(e) => setInviteTitle(e.target.value)}
              placeholder="Invite message..."
              disabled={onlineStudents.length === 0}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-2.5 py-2 text-xs text-white disabled:opacity-50"
            />
          </form>
        </div>
                      {stats && (
          <>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-indigo-950/30 border border-indigo-500/30 p-3">
                <p className="text-[11px] text-indigo-300 font-semibold">⏱️ Avg. Daily Study Time</p>
                <p className="text-lg font-extrabold text-white mt-0.5">{stats.avgDailyMinutes || 0} mins / day</p>
              </div>
              <div className="rounded-xl bg-amber-950/30 border border-amber-500/30 p-3">
                <p className="text-[11px] text-amber-300 font-semibold">🔥 Peak Study Moment</p>
                <p className="text-lg font-extrabold text-white mt-0.5">{stats.peakMoment || 'No data yet'}</p>
              </div>
            </div>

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

            {Array.isArray(stats.lowActivityStudents) && stats.lowActivityStudents.length > 0 && (
              <div className="rounded-xl bg-rose-950/20 border border-rose-500/30 p-3.5 space-y-2">
                <p className="text-xs font-extrabold text-rose-300">🆘 Low-Activity Active Students (≤ 10 mins)</p>
                <div className="divide-y divide-slate-800">
                  {stats.lowActivityStudents.map((s: any) => (
                    <div key={s.phone} className="flex items-center justify-between gap-2 py-1.5 text-xs">
                      <span className="text-white font-semibold">{s.name} <span className="text-slate-400">(+{s.phone})</span></span>
                      <div className="flex items-center gap-2">
                        <span className="text-slate-300">{s.department} • <strong className="text-rose-300">{s.minutes}m</strong></span>
                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp(s.phone, `Hello from GCE Pass Support (+237 6 75 55 77 52)! 👋 Just checking in—are you able to open your ${s.department} past questions smoothly? Let us know if you need any help!`)}
                          className="rounded-lg bg-emerald-600 hover:bg-emerald-500 px-2 py-1 text-[11px] font-bold text-white"
                        >
                          Check In
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {allStudentsList.length > 0 && (
              <div className="rounded-xl bg-emerald-950/20 border border-emerald-500/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold text-emerald-300">
                    📲 1-Tap WhatsApp Update Campaign ({sentCount}/{allStudentsList.length} Sent)
                  </p>
                  {sentCount > 0 && (
                    <button type="button" onClick={handleResetSentMarks} className="text-[11px] text-slate-400 underline">
                      Reset Sent
                    </button>
                  )}
                </div>
                <textarea
                  rows={5}
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 p-2.5 text-xs text-white focus:outline-none"
                />
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-800 rounded-lg bg-slate-950/70 border border-slate-800 px-3">
                  {allStudentsList.map((s) => {
                    const clean = String(s.phone).replace(/\D/g, '');
                    const isSent = Boolean(sentPhones[clean]);
                    return (
                      <div key={s.phone} className="flex items-center justify-between py-2 text-xs">
                        <div>
                          <span className="font-bold text-white">+{s.phone}</span>
                          <span className="ml-2 text-[11px] text-slate-400">{s.department}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSendWhatsApp(s.phone)}
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-extrabold ${
                            isSent
                              ? 'bg-slate-800 text-emerald-400 border border-emerald-500/30'
                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                          }`}
                        >
                          {isSent ? <><Check className="w-3 h-3" /> Sent</> : <><MessageCircle className="w-3 h-3" /> Send WhatsApp</>}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
