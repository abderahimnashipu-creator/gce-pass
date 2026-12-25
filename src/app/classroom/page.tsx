'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';
import { ClassroomWebRTC } from '@/lib/webrtcRoom';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

type SlideQuiz = { question: string; options: string[]; answer: number };
type Slide = { heading: string; body: string; quiz?: SlideQuiz };
type Peer = { id: string; name: string; role: string; camOn: boolean; micOn: boolean; handUp: boolean };
type PointerPos = { x: number; y: number; color: string; active: boolean };

function RemoteTile({
  peer,
  stream,
  isHost,
  onTogglePeerMic,
}: {
  peer: Peer;
  stream?: MediaStream;
  isHost: boolean;
  onTogglePeerMic: (peer: Peer) => void;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current && stream) ref.current.srcObject = stream;
  }, [stream]);

  return (
    <div className={`relative bg-slate-900 rounded-lg overflow-hidden border aspect-video flex flex-col items-center justify-center ${peer.handUp ? 'border-amber-400 ring-2 ring-amber-400/50' : peer.micOn ? 'border-emerald-400' : 'border-slate-800'}`}>
      <video ref={ref} autoPlay playsInline className={`w-full h-full object-cover ${stream && peer.camOn ? '' : 'hidden'}`} />
      {(!stream || !peer.camOn) && (
        <div className="text-center p-1">
          <span className="text-lg">{peer.role === 'host' ? '🎓' : '👤'}</span>
          <p className="text-[10px] text-slate-300 truncate max-w-[90px]">{peer.name}</p>
        </div>
      )}
      <div className="absolute bottom-1 left-1 right-1 flex items-center justify-between gap-1">
        <span className="text-[9px] bg-black/75 px-1.5 rounded truncate">
          {peer.name} {peer.handUp ? '✋' : ''}
        </span>
        {isHost && peer.role !== 'host' ? (
          <button
            type="button"
            onClick={() => onTogglePeerMic(peer)}
            title={peer.micOn ? 'Mute student' : 'Allow student to speak'}
            className={`text-[10px] px-1.5 py-0.5 rounded font-bold ${peer.micOn ? 'bg-emerald-500 text-slate-950' : 'bg-rose-900 text-rose-200'}`}
          >
            {peer.micOn ? '🎙️' : '🔇'}
          </button>
        ) : (
          <span className="text-[9px] bg-black/75 px-1 rounded">{peer.micOn ? '🎙️' : '🔇'}</span>
        )}
      </div>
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
  const [quizLive, setQuizLive] = useState(false);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [votes, setVotes] = useState<Record<string, number>>({});
  const [pointer, setPointer] = useState<PointerPos>({ x: 50, y: 50, color: '#ef4444', active: false });
  const [pointerColor, setPointerColor] = useState('#ef4444');
  const [endCountdown, setEndCountdown] = useState<number | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<any>(null);
  const rtcRef = useRef<ClassroomWebRTC | null>(null);
  const lastPointerSentRef = useRef<number>(0);

  const leaveRoomCleanly = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    rtcRef.current?.destroy();
    if (channelRef.current) supabase.removeChannel(channelRef.current);
    router.push('/dashboard');
  }, [router]);

  const enableMicDirect = useCallback(async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      micStreamRef.current = s;
      rtcRef.current?.setTrack('audio', s.getAudioTracks()[0]);
      setMicOn(true);
    } catch {
      setMediaBlocked(true);
    }
  }, []);

  const stopMicDirect = useCallback(() => {
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    rtcRef.current?.setTrack('audio', null);
    setMicOn(false);
  }, []);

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
      .on('broadcast', { event: 'slide_sync' }, ({ payload }) => {
        setSession((p: any) => (p ? { ...p, ...payload } : p));
        if (typeof payload.active_slide === 'number') { setQuizLive(false); setQuizRevealed(false); setVotes({}); }
      })
      .on('broadcast', { event: 'mute_all' }, () => { if (!isHost) stopMicDirect(); })
      .on('broadcast', { event: 'peer_mic' }, ({ payload }) => {
        if (payload.targetId === myId) {
          if (payload.allow) enableMicDirect();
          else stopMicDirect();
        }
      })
      .on('broadcast', { event: 'pointer_move' }, ({ payload }) => setPointer(payload))
      .on('broadcast', { event: 'quiz_state' }, ({ payload }) => {
        setQuizLive(payload.live);
        setQuizRevealed(Boolean(payload.revealed));
        if (payload.reset) setVotes({});
      })
      .on('broadcast', { event: 'quiz_vote' }, ({ payload }) => setVotes((v) => ({ ...v, [payload.id]: payload.idx })))
      .on('broadcast', { event: 'class_ending' }, () => setEndCountdown((c) => (c === null ? 180 : c)))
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
  }, [roomCode, myId, myName, isHost, enableMicDirect, stopMicDirect]);

  useEffect(() => {
    channelRef.current?.track({ id: myId, name: myName, role: isHost ? 'host' : 'student', camOn, micOn, handUp });
  }, [camOn, micOn, handUp, myId, myName, isHost]);

  useEffect(() => {
    if (endCountdown === null) return;
    if (endCountdown <= 0) { leaveRoomCleanly(); return; }
    const timer = setTimeout(() => setEndCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(timer);
  }, [endCountdown, leaveRoomCleanly]);

  useEffect(() => {
    if (!isHost) return;
    let darkTimer: ReturnType<typeof setTimeout> | null = null;
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        darkTimer = setTimeout(() => leaveRoomCleanly(), 5 * 60 * 1000);
      } else if (darkTimer) {
        clearTimeout(darkTimer);
        darkTimer = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => { document.removeEventListener('visibilitychange', onVis); if (darkTimer) clearTimeout(darkTimer); };
  }, [isHost, leaveRoomCleanly]);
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
    if (micOn) stopMicDirect();
    else await enableMicDirect();
  };

  const togglePeerMic = (peer: Peer) => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'peer_mic',
      payload: { targetId: peer.id, allow: !peer.micOn },
    });
  };

  const updateSession = async (patch: any) => {
    if (!session || !isHost) return;
    setSession({ ...session, ...patch });
    await channelRef.current?.send({ type: 'broadcast', event: 'slide_sync', payload: patch });
    await supabase.from('classroom_sessions').update(patch).eq('room_code', roomCode);
  };

  const endClassNow = async () => {
    if (!isHost || !confirm('End class for everyone? Students will auto-disconnect in 3 minutes.')) return;
    setEndCountdown(180);
    await channelRef.current?.send({ type: 'broadcast', event: 'class_ending', payload: {} });
    await supabase.from('classroom_sessions').update({ is_live: false }).eq('room_code', roomCode);
  };

  const handlePointerMove = (clientX: number, clientY: number) => {
    if (!isHost || !boardRef.current) return;
    const rect = boardRef.current.getBoundingClientRect();
    const x = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    const y = Math.max(2, Math.min(98, ((clientY - rect.top) / rect.height) * 100));
    const next: PointerPos = { x, y, color: pointerColor, active: true };
    setPointer(next);
    const now = Date.now();
    if (now - lastPointerSentRef.current > 90) {
      lastPointerSentRef.current = now;
      channelRef.current?.send({ type: 'broadcast', event: 'pointer_move', payload: next });
    }
  };

  const hidePointer = () => {
    if (!isHost) return;
    const off: PointerPos = { ...pointer, active: false };
    setPointer(off);
    channelRef.current?.send({ type: 'broadcast', event: 'pointer_move', payload: off });
  };

  const downloadStudyPack = () => {
    const list: Slide[] = session?.slides || [];
    const lines = [`SALAM CLASSROOM STUDY PACK: ${session?.title || 'Lesson'}`, `Room: ${roomCode}`, ''];
    list.forEach((s, i) => {
      lines.push(`--- SLIDE ${i + 1}: ${s.heading} ---`, s.body);
      if (s.quiz) {
        lines.push(`Q: ${s.quiz.question}`, ...s.quiz.options.map((o, oi) => `  ${['A', 'B', 'C', 'D'][oi]}. ${o}`), `Answer: ${['A', 'B', 'C', 'D'][s.quiz.answer]}`);
      }
      lines.push('');
    });
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(session?.title || 'Salam-Lesson').replace(/\s+/g, '-')}-StudyPack.txt`;
    a.click();
    URL.revokeObjectURL(url);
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
  const activeQuiz = current.quiz;

  return (
    <main className="min-h-screen bg-slate-950 text-white p-3 pb-28 max-w-2xl mx-auto space-y-3">
      <div className="flex items-center justify-between bg-slate-900 px-3 py-2 rounded-xl border border-slate-800 gap-2">
        <div className="min-w-0">
          <h1 className="text-sm font-bold text-emerald-400 truncate">{session.title}</h1>
          <p className="text-[11px] text-slate-400">Room: {roomCode} • {peers.length} Online {session.focus_locked ? '• 🔒 Focus' : ''}</p>
        </div>
        <div className="flex gap-1.5 shrink-0">
          <button onClick={downloadStudyPack} className="text-xs px-2 py-1 rounded bg-slate-800 text-cyan-300 font-semibold">📥 Notes</button>
          {isHost && endCountdown === null && (
            <button onClick={endClassNow} className="text-xs px-2.5 py-1 rounded bg-rose-600 text-white font-bold">End Class</button>
          )}
          <button onClick={leaveRoomCleanly} className="text-xs px-2.5 py-1 rounded bg-rose-950 text-rose-300">Leave</button>
        </div>
      </div>

      {endCountdown !== null && (
        <div className="bg-rose-950/90 border border-rose-500 p-3 rounded-xl text-xs text-rose-100 flex items-center justify-between gap-2">
          <span>⏳ Class ended. Auto-disconnect in <b>{Math.floor(endCountdown / 60)}:{String(endCountdown % 60).padStart(2, '0')}</b></span>
          <button onClick={downloadStudyPack} className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 font-bold">📥 Save Study Pack</button>
        </div>
      )}

      {mediaBlocked && (
        <div className="bg-amber-950/90 border border-amber-500 p-3 rounded-xl text-xs text-amber-200 flex items-center justify-between gap-2">
          <span>Browser blocked cam/mic. Open in Chrome:</span>
          <button onClick={() => { window.location.href = `intent://${window.location.host}${window.location.pathname}?room=${roomCode}#Intent;scheme=https;package=com.android.chrome;end`; }} className="shrink-0 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold">🌐 Chrome</button>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        <div className={`relative bg-slate-900 rounded-lg overflow-hidden border aspect-video flex items-center justify-center ${handUp ? 'border-amber-400' : 'border-emerald-500/50'}`}>
          <video ref={videoRef} autoPlay muted playsInline className={`w-full h-full object-cover ${camOn ? '' : 'hidden'}`} />
          {!camOn && <span className="text-[11px] text-slate-400">📷 Cam Off</span>}
          <span className="absolute bottom-1 left-1 text-[9px] bg-black/75 px-1.5 rounded">You {handUp ? '✋' : ''}</span>
        </div>
        {peers.filter((p) => p.id !== myId).map((p) => (
          <RemoteTile key={p.id} peer={p} stream={remoteStreams[p.id]} isHost={isHost} onTogglePeerMic={togglePeerMic} />
        ))}
      </div>

      {/* Interactive Slide Board with Live Laser Pointer */}
      <div
        ref={boardRef}
        onTouchMove={(e) => { const t = e.touches[0]; if (t) handlePointerMove(t.clientX, t.clientY); }}
        onTouchEnd={hidePointer}
        onMouseMove={(e) => { if (e.buttons === 1) handlePointerMove(e.clientX, e.clientY); }}
        onMouseUp={hidePointer}
        className={`relative bg-slate-900 p-4 rounded-xl border border-amber-500/40 space-y-2 select-none ${isHost ? 'touch-none cursor-crosshair' : ''}`}
      >
        {pointer.active && (
          <span
            style={{ left: `${pointer.x}%`, top: `${pointer.y}%`, backgroundColor: pointer.color, boxShadow: `0 0 14px 4px ${pointer.color}` }}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full z-20 transition-all duration-75"
          />
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold text-amber-400">SLIDE {session.active_slide + 1} OF {slides.length}</span>
          <div className="flex items-center gap-1.5">
            {isHost && ['#ef4444', '#f59e0b', '#22d3ee'].map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPointerColor(c)}
                style={{ backgroundColor: c }}
                className={`w-4 h-4 rounded-full border ${pointerColor === c ? 'border-white scale-110' : 'border-transparent opacity-60'}`}
              />
            ))}
            <button onClick={() => speakSlide(`${current.heading}. ${current.body}`)} className="text-xs px-2.5 py-1 rounded bg-slate-800 text-emerald-300">🔊 Read</button>
          </div>
        </div>
        <h2 className="text-base font-bold text-white">{current.heading}</h2>
        <p className="text-sm text-slate-200 leading-relaxed whitespace-pre-line">{current.body}</p>
        {isHost && <p className="text-[10px] text-slate-500 pt-1">💡 Drag finger anywhere on this slide to point with live laser</p>}
      </div>

      {/* Slide-Triggered Pop-Up Quiz */}
      {quizLive && activeQuiz && (
        <div className="bg-indigo-950/90 border-2 border-indigo-400 p-3.5 rounded-xl space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-200">🎯 Live Slide Question</span>
            {isHost && (
              <div className="flex gap-1.5">
                <button onClick={() => { setQuizRevealed(true); channelRef.current?.send({ type: 'broadcast', event: 'quiz_state', payload: { live: true, revealed: true } }); }} className="text-[11px] px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-bold">Reveal</button>
                <button onClick={() => { setQuizLive(false); channelRef.current?.send({ type: 'broadcast', event: 'quiz_state', payload: { live: false } }); }} className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">Close</button>
              </div>
            )}
          </div>
          <p className="text-xs font-semibold text-white">{activeQuiz.question}</p>
          <div className="space-y-1.5">
            {activeQuiz.options.map((opt, idx) => {
              const count = Object.values(votes).filter((v) => v === idx).length;
              const isCorrect = quizRevealed && idx === activeQuiz.answer;
              const isMine = votes[myId] === idx;
              return (
                <button
                  key={idx}
                  onClick={() => { setVotes((v) => ({ ...v, [myId]: idx })); channelRef.current?.send({ type: 'broadcast', event: 'quiz_vote', payload: { id: myId, idx } }); }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs border flex justify-between items-center ${isCorrect ? 'bg-emerald-600 border-emerald-300 font-bold' : isMine ? 'bg-indigo-700 border-indigo-300' : 'bg-slate-900 border-slate-700'}`}
                >
                  <span><b>{['A', 'B', 'C', 'D'][idx]}.</b> {opt}</span>
                  <span className="text-[11px] opacity-80">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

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
            {activeQuiz && (
              <button onClick={() => { setQuizLive(true); setQuizRevealed(false); setVotes({}); channelRef.current?.send({ type: 'broadcast', event: 'quiz_state', payload: { live: true, revealed: false, reset: true } }); }} className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-bold">🎯 Ask Quiz</button>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function ClassroomPage() {
  return <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white p-6">Loading...</div>}><ClassroomRoom /></Suspense>;
}
