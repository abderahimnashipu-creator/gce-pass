'use client';

import React, { useState, useEffect } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { X } from 'lucide-react';

export default function GlobalPresenceTracker() {
  const router = useRouter();
  const pathname = usePathname();
  const [liveInvite, setLiveInvite] = useState<{
    title: string;
    department: string;
    roomCode?: string;
  } | null>(null);

  useEffect(() => {
    if (pathname === '/' || pathname?.startsWith('/admin')) return;

    let user: any = null;
    try {
      const raw = localStorage.getItem('gce_user');
      if (raw) user = JSON.parse(raw);
    } catch {}

    if (!user?.phone_number || user.role === 'admin') return;

    const getDept = () => {
      try {
        return localStorage.getItem('gce_last_department') || 'General';
      } catch {
        return 'General';
      }
    };

    const sendPing = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      try {
        const lastPing = Number(localStorage.getItem('gce_last_ping_at') || 0);
        if (Date.now() - lastPing < 4 * 60 * 1000) return;
        localStorage.setItem('gce_last_ping_at', String(Date.now()));
      } catch {}
      fetch('/api/activity/ping', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: user.phone_number, department: getDept() }),
      }).catch(() => {});
    };

    sendPing();
    const interval = setInterval(sendPing, 5 * 60 * 1000);
        const displayName = `Student ••${String(user.phone_number).slice(-4)}`;
    const channel = supabase.channel('gce_live_lobby', {
      config: { presence: { key: String(user.phone_number) } },
    });

    channel
      .on('broadcast', { event: 'study_invite' }, ({ payload }) => {
        const targetDept = (payload?.department || 'ALL').toLowerCase();
        const myDept = getDept().toLowerCase();
        if (targetDept === 'all' || myDept.includes(targetDept) || targetDept.includes(myDept)) {
          setLiveInvite({
            title: payload?.title || 'Live Guided Study Group starting now!',
            department: payload?.department || 'All Departments',
            roomCode: payload?.roomCode || '',
          });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            phone: String(user.phone_number),
            name: displayName,
            department: getDept(),
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
  }, [pathname]);

  if (!liveInvite || pathname === '/group-battle') return null;

  return (
    <div className="max-w-3xl mx-auto px-4 pt-3">
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-teal-950 border border-teal-500/60 p-3.5 shadow-lg">
        <div className="space-y-0.5">
          <div className="text-[11px] font-bold uppercase tracking-wide text-teal-300">
            🏆 Live Study Group • {liveInvite.department}
          </div>
          <p className="text-xs font-semibold text-white">{liveInvite.title}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setLiveInvite(null);
              router.push('/group-battle');
            }}
            className="rounded-xl bg-teal-500 hover:bg-teal-400 px-3 py-1.5 text-xs font-extrabold text-slate-950"
          >
            Join{liveInvite.roomCode ? ` (${liveInvite.roomCode})` : ''}
          </button>
          <button
            type="button"
            onClick={() => setLiveInvite(null)}
            className="p-1.5 rounded-lg bg-slate-900/80 text-slate-400 hover:text-white"
            aria-label="Dismiss invite"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
            }
        
