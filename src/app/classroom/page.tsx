'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { ClassroomWebRTC } from '@/lib/webrtcRoom';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type Slide = { heading: string; body: string };
type Peer = { id: string; name: string; role: string; camOn: boolean; micOn: boolean; handUp: boolean };

function RemoteTile({ peer, stream, volume }: { peer: Peer; stream?: MediaStream; volume: number }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current && stream) ref.current.srcObject = stream;
  }, [stream]);
  useEffect(() => {
    if (ref.current) ref.current.volume = volume;
  }, [volume]);

  return (
    <div className={`relative bg-slate-900 rounded-lg overflow-hidden border aspect-video flex flex-col items-center justify-center ${peer.handUp ? 'border-amber-400 ring-2 ring-amber-400/50' : 'border-slate-800'}`}>
      <video ref={ref} autoPlay playsInline className={`w-full h-full object-cover ${stream && peer.camOn ? '' : 'hidden'}`} />
      {(!stream || !peer.camOn) && (
        <div className="text-center p-1">
          <span className="text-lg">{peer.role === 'host' ? '🎓' : '👤'}</span>
          <p className="text-[10px] text-slate-300 truncate max-w-[90px]">{peer.name}</p>
        </div>
      )}
      <span className="absolute bottom-1 left-1 text-[9px] bg-black/75 px-1.5 rounded truncate max-w-[95%]">
        {peer.name} {peer.handUp ? '✋' : ''} {peer.micOn ? '🎙️' : '🔇'}
      </span>
    </div>
  );
}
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
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});

  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [handUp, setHandUp] = useState(false);
  const [volume, setVolume] = useState(1);
  const [pollOpen, setPollOpen] = useState(false);
  const [votes, setVotes] = useState<Record<string, string>>({});

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<any>(null);
  const rtcRef = useRef<ClassroomWebRTC | null>(null);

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
      setMyName('Teacher');
    } else if (user?.phone_number) {
      setMyName(`Student ${user.phone_number.slice(-4)}`);
    }
  }, [urlRoom]);
    useEffect(() => {
    if (!roomCode) {
      setStatus('Invite code required. Ask your teacher for a valid room link.');
      return;
    }

    supabase.from('classroom_sessions').select('*').eq('room_code', roomCode).eq('is_live', true).single()
      .then(({ data, error }) => {
        if (error || !data) setStatus('Room not found or session has ended.');
        else setSession(data);
      });

    const channel = supabase.channel(`room:${roomCode}`, { config: { presence: { key: myId } } });
    const rtc = new ClassroomWebRTC(
      myId,
      channel,
      (peerId, stream) => setRemoteStreams((prev) => ({ ...prev, [peerId]: stream })),
      (peerId) => setRemoteStreams((prev) => { const next = { ...prev }; delete next[peerId]; return next; })
    );
    rtcRef.current = rtc;

    channel
      .on('presence', { event: 'sync' }, () => {
        const list: Peer[] = Object.values(channel.presenceState()).map((a: any) => a[0]).filter(Boolean);
        setPeers(list);
        list.forEach((p) => rtc.connectToPeer(p.id));
      })
      .on('broadcast', { event: 'webrtc_signal' }, ({ payload }) => rtc.handleSignal(payload))
      .on('broadcast', { event: 'slide_sync' }, ({ payload }) => setSession((p: any) => (p ? { ...p, ...payload } : p)))
      .on('broadcast', { event: 'mute_all' }, () => {
        if (!isHost) {
          micStreamRef.current?.getTracks().forEach((t) => t.stop());
          micStreamRef.current = null;
          rtc.setTrack('audio', null);
          setMicOn(false);
        }
      })
      .on('broadcast', { event: 'poll_state' }, ({ payload }) => { setPollOpen(payload.open); if (payload.reset) setVotes({}); })
      .on('broadcast', { event: 'poll_vote' }, ({ payload }) => setVotes((v) => ({ ...v, [payload.id]: payload.choice })))
      .subscribe(async (st) => {
        if (st === 'SUBSCRIBED') await channel.track({ id: myId, name: myName, role: isHost ? 'host' : 'student', camOn, micOn, handUp });
      });

    channelRef.current = channel;
    return () => {
      camStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      rtc.destroy();
      supabase.removeChannel(channel);
    };
  }, [roomCode, myId, myName, isHost]);

  useEffect(() => {
    channelRef.current?.track({ id: myId, name: myName, role: isHost ? 'host' : 'student', camOn, micOn, handUp });
  }, [camOn, micOn, handUp, myId, myName, isHost]);
    const toggleCam = async () => {
    setMediaBlocked(false);
    try {
      if (camOn) {
        camStreamRef.current?.getTracks().forEach((t) => t.stop());
        camStreamRef.current = null;
        rtcRef.current?.setTrack('video', null);
        setCamOn(false);
        return;
      }
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 240 }, height: { ideal: 180 }, frameRate: { ideal: 15 } }, audio: false });
      camStreamRef.current = s;
      if (videoRef.current) videoRef.current.srcObject = s;
      rtcRef.current?.setTrack('video', s.getVideoTracks()[0]);
      setCamOn(true);
    } catch { setMediaBlocked(true); }
  };

  const toggleMic = async () => {
    setMediaBlocked(false);
    try {
      if (micOn) {
        micStreamRef.current?.getTracks().forEach((t) => t.stop());
        micStreamRef.current = null;
        rtcRef.current?.setTrack('audio', null);
        setMicOn(false);
        return;
      }
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micStreamRef.current = s;
      rtcRef.current?.setTrack('audio', s.getAudioTracks()[0]);
      setMicOn(true);
    } catch { setMediaBlocked(true); }
  };

  const updateSession = async (patch: any) => {
    if (!session || !isHost) return;
    setSession({ ...session, ...patch });
    await channelRef.current?.send({ type: 'broadcast', event: 'slide_sync', payload: patch });
    await supabase.from('classroom_sessions').update(patch).eq('room_code', roomCode);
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
        <button onClick={() => router.push('/dashboard')} className="px-4 py-2 rounded-lg bg-slate-800 text-xs">← Dashboard</button>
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
          <p className="text-[11px] text-slate-400">Room: {roomCode} • {peers.length} Online {session.focus_locked ? '• 🔒 Focus Lock' : ''}</p>
        </div>
        <button onClick={() => router.push('/dashboard')} className="text-xs px-2.5 py-1 rounded bg-rose-950 text-rose-300">Leave</button>
      </div>

      {/* Individual Phone Volume Control */}
      <div className="flex items-center gap-2 bg-slate-900 px-3 py-2 rounded-xl border border-slate-800 text-xs">
        <span>{volume === 0 ? '🔇' : '🔊'} Class Volume:</span>
        <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(parseFloat(e.target.value))} className="flex-1 accent-emerald-500" />
        <span className="w-9 text-right text-slate-300">{Math.round(volume * 100)}%</span>
      </div>

      {mediaBlocked && (
        <div className="bg-amber-950/90 border border-amber-500 p-3 rounded-xl text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>Browser blocked cam/mic. Open in Chrome:</span>
          <button onClick={() => { window.location.href = `intent://${window.location.host}${window.location.pathname}?room=${roomCode}#Intent;scheme=https;package=com.android.chrome;end`; }} className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold">🌐 Chrome</button>
        </div>
      )}

      {/* Live Multi-Camera Video Grid */}
      <div className="grid grid-cols-3 gap-2">
        <div className={`relative bg-slate-900 rounded-lg overflow-hidden border aspect-video flex items-center justify-center ${handUp ? 'border-amber-400' : 'border-emerald-500/50'}`}>
          <video ref={videoRef} autoPlay muted playsInline className={`w-full h-full object-cover ${camOn ? '' : 'hidden'}`} />
          {!camOn && <span className="text-[11px] text-slate-400">📷 Cam Off</span>}
          <span className="absolute bottom-1 left-1 text-[9px] bg-black/75 px-1.5 rounded">You {handUp ? '✋' : ''}</span>
        </div>
        {peers.filter((p) => p.id !== myId).map((p) => (
          <RemoteTile key={p.id} peer={p} stream={remoteStreams[p.id]} volume={volume} />
        ))}
      </div>

      {/* Interactive Board */}
      <div className="bg-slate-900 p-4 rounded-xl border border-amber-500/40 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-amber-400">SLIDE {session.active_slide + 1} OF {slides.length}</span>
          <button onClick={() => speakSlide(`${current.heading}. ${current.body}`)} className="text-xs px-2.5 py-1 rounded bg-slate-800 text-emerald-300">🔊 Read Aloud</button>
        </div>
        <h2 className="text-base font-bold text-white">{current.heading}</h2>
        <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">{current.body}</p>
      </div>

      {/* Live Quick Poll */}
      {pollOpen && (
        <div className="bg-indigo-950/80 border border-indigo-400 p-3 rounded-xl space-y-2">
          <p className="text-xs font-bold text-indigo-200">📊 Quick Check-In Poll — Tap Your Answer:</p>
          <div className="grid grid-cols-4 gap-2">
            {['A', 'B', 'C', 'D'].map((opt) => {
              const count = Object.values(votes).filter((v) => v === opt).length;
              return (
                <button key={opt} onClick={() => { setVotes((v) => ({ ...v, [myId]: opt })); channelRef.current?.send({ type: 'broadcast', event: 'poll_vote', payload: { id: myId, choice: opt } }); }} className={`py-2 rounded-lg text-xs font-bold border ${votes[myId] === opt ? 'bg-emerald-500 text-slate-950 border-emerald-300' : 'bg-slate-900 border-slate-700'}`}>
                  {opt} ({count})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap gap-2 justify-center bg-slate-900 p-3 rounded-xl border border-slate-800">
        <button onClick={toggleCam} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-semibold">{camOn ? '📷 Cam On' : '📷 Start Cam'}</button>
        <button onClick={toggleMic} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-semibold">{micOn ? '🎙️ Mic On' : '🔇 Unmute'}</button>
        {!isHost && <button onClick={() => setHandUp(!handUp)} className="px-3 py-2 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold">{handUp ? '✋ Lower' : '✋ Raise Hand'}</button>}
        {isHost && (
          <>
            <button onClick={() => updateSession({ active_slide: Math.max(0, session.active_slide - 1) })} className="px-3 py-2 rounded-lg bg-slate-800 text-xs font-bold">◀ Prev</button>
            <button onClick={() => updateSession({ active_slide: Math.min(slides.length - 1, session.active_slide + 1) })} className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">Next ▶</button>
            <button onClick={() => channelRef.current?.send({ type: 'broadcast', event: 'mute_all', payload: {} })} className="px-3 py-2 rounded-lg bg-rose-900 text-rose-200 text-xs font-bold">🔇 Mute All</button>
            <button onClick={() => updateSession({ focus_locked: !session.focus_locked })} className="px-3 py-2 rounded-lg bg-amber-600 text-slate-950 text-xs font-bold">{session.focus_locked ? '🔓 Unlock' : '🔒 Focus'}</button>
            <button onClick={() => { const next = !pollOpen; setPollOpen(next); setVotes({}); channelRef.current?.send({ type: 'broadcast', event: 'poll_state', payload: { open: next, reset: true } }); }} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold">{pollOpen ? 'Close Poll' : '📊 Poll'}</button>
          </>
        )}
      </div>
    </main>
  );
}

export default function ClassroomPage() {
  return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white p-6">Loading...</div>}><ClassroomRoom /></Suspense>;
}
