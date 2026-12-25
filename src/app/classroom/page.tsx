'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Slide = { heading: string; body: string; translated?: string };
type Peer = { id: string; name: string; role: string; camOn: boolean; micOn: boolean; handUp: boolean };

function ClassroomRoom() {
  const router = useRouter();
  const params = useSearchParams();
  const urlRoom = (params.get('room') || '').toUpperCase();
  const [roomCode, setRoomCode] = useState(urlRoom);

  const [session, setSession] = useState<any>(null);
  const [status, setStatus] = useState('Loading invite room...');
  const [mediaBlocked, setMediaBlocked] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [myId] = useState(() => 'u-' + Math.random().toString(36).slice(2, 7));
  const [myName, setMyName] = useState('Guest Tester');
  const [peers, setPeers] = useState<Peer[]>([]);

  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [handUp, setHandUp] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<any>(null);

  useEffect(() => {
    if (urlRoom) {
      localStorage.setItem('gce_pending_room', urlRoom);
      setRoomCode(urlRoom);
    } else {
      const saved = localStorage.getItem('gce_pending_room') || '';
      if (saved) setRoomCode(saved);
    }
    const raw = localStorage.getItem('gce_user');
    const user = raw ? JSON.parse(raw) : null;
    if (user?.role === 'admin') {
      setIsHost(true);
      setMyName('Teacher (Admin)');
    } else if (user?.phone_number) {
      setMyName(`Student ${user.phone_number.slice(-4)}`);
    }
  }, [urlRoom]);
    useEffect(() => {
    if (!roomCode) {
      setStatus('Invite code required. Ask your teacher for a valid room link.');
      return;
    }

    let active = true;
    supabase
      .from('classroom_sessions')
      .select('*')
      .eq('room_code', roomCode)
      .eq('is_live', true)
      .single()
      .then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setStatus('Room not found or session has ended.');
          return;
        }
        setSession(data);
      });

    const channel = supabase.channel(`room:${roomCode}`, {
      config: { presence: { key: myId } },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const list: Peer[] = Object.values(state).map((arr: any) => arr[0]).filter(Boolean);
        setPeers(list);
      })
      .on('broadcast', { event: 'slide_sync' }, ({ payload }) => {
        setSession((prev: any) => (prev ? { ...prev, ...payload } : prev));
      })
      .subscribe(async (st) => {
        if (st === 'SUBSCRIBED') {
          await channel.track({ id: myId, name: myName, role: isHost ? 'host' : 'student', camOn, micOn, handUp });
        }
      });

    channelRef.current = channel;
    return () => {
      active = false;
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      supabase.removeChannel(channel);
    };
  }, [roomCode, myId, myName, isHost]);

  useEffect(() => {
    channelRef.current?.track({ id: myId, name: myName, role: isHost ? 'host' : 'student', camOn, micOn, handUp });
  }, [camOn, micOn, handUp, myId, myName, isHost]);

  const openInChrome = () => {
    if (typeof window === 'undefined') return;
    const hostPath = window.location.host + window.location.pathname + `?room=${roomCode}`;
    window.location.href = `intent://${hostPath}#Intent;scheme=https;package=com.android.chrome;end`;
  };
    const toggleCam = async () => {
    setMediaBlocked(false);
    try {
      if (camOn) {
        camStreamRef.current?.getTracks().forEach((t) => t.stop());
        camStreamRef.current = null;
        setCamOn(false);
        return;
      }
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      camStreamRef.current = s;
      if (videoRef.current) videoRef.current.srcObject = s;
      setCamOn(true);
    } catch {
      setMediaBlocked(true);
    }
  };

  const toggleMic = async () => {
    setMediaBlocked(false);
    try {
      if (micOn) {
        micStreamRef.current?.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        setMicOn(false);
        return;
      }
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micStreamRef.current = s;
      setMicOn(true);
    } catch {
      setMediaBlocked(true);
    }
  };

  const changeSlide = async (idx: number) => {
    if (!session || !isHost) return;
    const clamped = Math.max(0, Math.min(session.slides.length - 1, idx));
    setSession({ ...session, active_slide: clamped });
    await channelRef.current?.send({
      type: 'broadcast',
      event: 'slide_sync',
      payload: { active_slide: clamped },
    });
    await supabase.from('classroom_sessions').update({ active_slide: clamped }).eq('room_code', roomCode);
  };

  const speakSlide = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = session?.subject_mode === 'language' ? 'fr-FR' : 'en-GB';
    window.speechSynthesis.speak(u);
  };

  if (!session) {
    return (
      <main className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 text-center">
        <p className="text-sm text-amber-300 mb-4">{status}</p>
        <button onClick={() => router.push('/dashboard')} className="px-4 py-2 rounded-lg bg-slate-800 text-xs">
          ← Back to Dashboard
        </button>
      </main>
    );
  }

  const slides: Slide[] = session.slides || [];
  const current = slides[session.active_slide] || { heading: 'Welcome', body: 'Waiting for teacher...' };
    return (
    <main className="min-h-screen bg-slate-950 text-white p-3 pb-28 max-w-2xl mx-auto space-y-3">
      <div className="flex items-center justify-between bg-slate-900 px-3 py-2 rounded-xl border border-slate-800">
        <div>
          <h1 className="text-sm font-bold text-emerald-400">{session.title}</h1>
          <p className="text-[11px] text-slate-400">Room: {roomCode} • {peers.length} Online</p>
        </div>
        <button onClick={() => router.push('/dashboard')} className="text-xs px-2.5 py-1 rounded bg-rose-950 text-rose-300">
          Leave
        </button>
      </div>

      {mediaBlocked && (
        <div className="bg-amber-950/90 border border-amber-500 p-3 rounded-xl text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>In-app browser blocked camera/mic. Open in Chrome for 1-tap camera access:</span>
          <button onClick={openInChrome} className="shrink-0 px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 font-bold">
            🌐 Open Chrome
          </button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        <div className="relative bg-slate-900 rounded-lg overflow-hidden border border-emerald-500/50 aspect-video flex items-center justify-center">
          <video ref={videoRef} autoPlay muted playsInline className={`w-full h-full object-cover ${camOn ? '' : 'hidden'}`} />
          {!camOn && <span className="text-[11px] text-slate-400">📷 Cam Off</span>}
          <span className="absolute bottom-1 left-1 text-[10px] bg-black/70 px-1.5 rounded">
            You {handUp ? '✋' : ''}
          </span>
        </div>
        {peers.filter((p) => p.id !== myId).map((p) => (
          <div key={p.id} className="relative bg-slate-900 rounded-lg border border-slate-800 aspect-video flex flex-col items-center justify-center p-1 text-center">
            <span className="text-lg">{p.camOn ? '🎥' : '👤'}</span>
            <span className="text-[10px] text-slate-300 truncate w-full">{p.name} {p.handUp ? '✋' : ''}</span>
            <span className="text-[9px] text-slate-500">{p.micOn ? '🎙️ Live' : '🔇 Muted'}</span>
          </div>
        ))}
      </div>

      <div className="bg-slate-900 p-4 rounded-xl border border-amber-500/40 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-amber-400">
            SLIDE {session.active_slide + 1} OF {slides.length}
          </span>
          <button
            onClick={() => speakSlide(`${current.heading}. ${current.body}`)}
            className="text-xs px-2.5 py-1 rounded bg-slate-800 text-emerald-300"
          >
            🔊 Read Aloud
          </button>
        </div>
        <h2 className="text-base font-bold text-white">{current.heading}</h2>
        <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">{current.body}</p>
      </div>

      <div className="flex flex-wrap gap-2 justify-center bg-slate-900 p-3 rounded-xl border border-slate-800">
        <button onClick={toggleCam} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-semibold">
          {camOn ? '📷 Cam On' : '📷 Start Cam'}
        </button>
        <button onClick={toggleMic} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-semibold">
          {micOn ? '🎙️ Mic On' : '🔇 Unmute'}
        </button>
        {!isHost && (
          <button onClick={() => setHandUp(!handUp)} className="px-3 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold">
            {handUp ? '✋ Lower Hand' : '✋ Raise Hand'}
          </button>
        )}
        {isHost && (
          <>
            <button onClick={() => changeSlide(session.active_slide - 1)} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-bold">
              ◀ Prev
            </button>
            <button onClick={() => changeSlide(session.active_slide + 1)} className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">
              Next Slide ▶
            </button>
          </>
        )}
      </div>
    </main>
  );
}

export default function ClassroomPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white p-6">Loading...</div>}>
      <ClassroomRoom />
    </Suspense>
  );
}
