'use client';

import { useState, useEffect, useRef, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { joinWebRTCRoom, PeerInfo, RoomController, RoomEvent } from '@/lib/webrtcRoom';
import { ParsedSlide } from '@/lib/pptxParser';
import {
  AttendanceRecord,
  QARecord,
  downloadAttendanceDoc,
  downloadCertificateDoc,
  downloadStudyPackDoc,
} from '@/lib/classroomDocExport';

function normPhone(p?: string) {
  return String(p || '').replace(/\D/g, '').slice(-9);
}

function MediaTile({
  stream,
  name,
  isTeacherTile,
  muted,
  videoOff,
  handRaised,
  isSpotlight,
  isLocal,
  isHostView,
  onCallToSpeak,
  onToggleMute,
}: {
  stream?: MediaStream;
  name: string;
  isTeacherTile: boolean;
  muted: boolean;
  videoOff: boolean;
  handRaised: boolean;
  isSpotlight: boolean;
  isLocal?: boolean;
  isHostView?: boolean;
  onCallToSpeak?: () => void;
  onToggleMute?: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
      videoRef.current.play().catch(() => {});
    }
  }, [stream]);

  return (
    <div
      className={`relative rounded-xl overflow-hidden bg-slate-900 border transition-all ${
        isSpotlight
          ? 'col-span-2 ring-2 ring-emerald-400 border-emerald-400 h-44'
          : handRaised
          ? 'border-amber-400 ring-2 ring-amber-400/70 h-32'
          : 'border-slate-800 h-32'
      }`}
    >
      {stream && !videoOff ? (
        <video ref={videoRef} autoPlay playsInline muted={isLocal} className="w-full h-full object-cover" />
      ) : (
        <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-800 to-slate-950">
          <div className="w-10 h-10 rounded-full bg-slate-700 flex items-center justify-center text-sm font-bold text-amber-300">
            {name.slice(0, 2).toUpperCase()}
          </div>
        </div>
      )}

      <span
        className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[9px] font-extrabold tracking-wider uppercase ${
          isSpotlight
            ? 'bg-emerald-500 text-slate-950'
            : isTeacherTile
            ? 'bg-amber-400 text-slate-950'
            : 'bg-slate-800/90 text-slate-200 border border-slate-700'
        }`}
      >
        {isSpotlight ? '🎙️ LIVE SPEAKER' : isTeacherTile ? '👨‍🏫 TEACHER' : '🎓 STUDENT'}
      </span>

      {handRaised && (
        <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-xs font-extrabold animate-bounce shadow">
          ✋
        </span>
      )}

      <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/95 via-black/70 to-transparent px-2 py-1.5 flex items-center justify-between gap-1">
        <span className="text-[11px] font-medium truncate">{name}</span>
        <div className="flex items-center gap-1">
          {isHostView && !isLocal && onCallToSpeak && (
            <button
              onClick={onCallToSpeak}
              className="px-1.5 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-bold"
            >
              {isSpotlight ? 'End' : 'Speak'}
            </button>
          )}
          {isHostView && !isLocal && onToggleMute ? (
            <button onClick={onToggleMute} className="text-xs px-1 rounded bg-slate-800">
              {muted ? '🔇' : '🎙️'}
            </button>
          ) : (
            <span className="text-[11px]">{muted ? '🔇' : '🎙️'}</span>
          )}
        </div>
      </div>
    </div>
  );
}

interface ExtendedSlide extends ParsedSlide {
  enableCertificate?: boolean;
}

function ClassroomLiveContent() {
  const params = useSearchParams();
  const router = useRouter();
  const roomCode = (params.get('room') || '').toUpperCase();

  const [session, setSession] = useState<{
    title: string;
    host_phone: string;
    slides: ExtendedSlide[];
    active_slide: number;
    is_live: boolean;
  } | null>(null);
  const [userPhone, setUserPhone] = useState('');
  const [userRole, setUserRole] = useState('');
  const [joined, setJoined] = useState(false);
  const [studentName, setStudentName] = useState('');
  const [audioOnly, setAudioOnly] = useState(false);
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [attendance, setAttendance] = useState<Record<string, AttendanceRecord>>({});
  const [muted, setMuted] = useState(false);
  const [videoOff, setVideoOff] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [speakPrompt, setSpeakPrompt] = useState(false);

  const [laser, setLaser] = useState<{ x: number; y: number; color: string; active: boolean }>({
    x: 50,
    y: 50,
    color: '#ef4444',
    active: false,
  });
  const [thumbPos, setThumbPos] = useState<{ x: number; y: number } | null>(null);
  const [boardTool, setBoardTool] = useState<'scroll' | 'laser' | 'draw'>('laser');
  const [strokes, setStrokes] = useState<{ points: { x: number; y: number }[]; color: string }[]>([]);
  const activeStrokeRef = useRef<{ x: number; y: number }[]>([]);

  const [qaList, setQaList] = useState<QARecord[]>([]);
  const [qaDraft, setQaDraft] = useState('');
  const [confusionMap, setConfusionMap] = useState<Record<string, 'clear' | 'slow' | 'repeat'>>({});
  const [quizOpen, setQuizOpen] = useState(false);
  const [quizVotes, setQuizVotes] = useState<Record<string, number>>({});
  const [myVote, setMyVote] = useState<number | null>(null);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [endedCountdown, setEndedCountdown] = useState<number | null>(null);

  const ctrlRef = useRef<RoomController | null>(null);
  const peerIdRef = useRef<string>(`p_${Math.random().toString(36).slice(2, 9)}`);
  const lastLaserSentRef = useRef<number>(0);
  const lastLaserCoordsRef = useRef<{ x: number; y: number }>({ x: 50, y: 50 });
  const boardRef = useRef<HTMLDivElement>(null);

  const isHost = Boolean(
    session &&
      (userRole === 'admin' ||
        (normPhone(userPhone) && normPhone(userPhone) === normPhone(session.host_phone)))
  );
    useEffect(() => {
    const saved = localStorage.getItem('gce_user');
    if (saved) {
      const u = JSON.parse(saved);
      setUserPhone(u.phone || '');
      setUserRole(u.role || '');
      if (u.name) setStudentName(u.name);
    }
  }, []);

  useEffect(() => {
    if (!roomCode) return;
    supabase
      .from('classroom_sessions')
      .select('title, host_phone, slides, active_slide, is_live')
      .eq('room_code', roomCode)
      .single()
      .then(({ data }) => {
        if (data) {
          setSession(data);
          if (!data.is_live) setEndedCountdown(180);
        }
      });

    const dbSub = supabase
      .channel(`db_session:${roomCode}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'classroom_sessions', filter: `room_code=eq.${roomCode}` },
        ({ new: row }) => {
          setSession((prev) => (prev ? { ...prev, active_slide: row.active_slide, is_live: row.is_live } : prev));
          setStrokes([]);
          setQuizOpen(false);
          setQuizVotes({});
          setMyVote(null);
          setQuizRevealed(false);
          if (!row.is_live) setEndedCountdown(180);
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(dbSub); };
  }, [roomCode]);

  useEffect(() => {
    if (endedCountdown === null) return;
    if (endedCountdown <= 0) {
      ctrlRef.current?.leave();
      router.push('/dashboard');
      return;
    }
    const t = setTimeout(() => setEndedCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [endedCountdown, router]);

  const handleRoomEvent = useCallback((ev: RoomEvent) => {
    if (ev.type === 'laser') {
      setLaser({ x: ev.x, y: ev.y, color: ev.color, active: ev.active });
    } else if (ev.type === 'draw') {
      setStrokes((prev) => [...prev, { points: ev.points, color: ev.color }]);
    } else if (ev.type === 'clear_draw') {
      setStrokes([]);
    } else if (ev.type === 'spotlight') {
      setSpotlightId(ev.peerId);
    } else if (ev.type === 'invite_speak' && ev.targetPeerId === peerIdRef.current) {
      setSpeakPrompt(true);
    } else if (ev.type === 'mute_all') {
      ctrlRef.current?.setMuted(true).then(() => setMuted(true));
      setSpeakPrompt(false);
    } else if (ev.type === 'mute_peer' && ev.targetPeerId === peerIdRef.current) {
      ctrlRef.current?.setMuted(ev.muted).then(() => setMuted(ev.muted));
    } else if (ev.type === 'qa') {
      setQaList((prev) => [...prev, { name: ev.name, text: ev.text, time: ev.time }]);
    } else if (ev.type === 'confusion') {
      setConfusionMap((prev) => ({ ...prev, [ev.peerId]: ev.status }));
    } else if (ev.type === 'quiz_open') {
      setQuizOpen(true);
      setQuizVotes({});
      setMyVote(null);
      setQuizRevealed(false);
    } else if (ev.type === 'quiz_vote') {
      setQuizVotes((prev) => ({ ...prev, [ev.peerId]: ev.optionIndex }));
    } else if (ev.type === 'quiz_reveal') {
      setQuizRevealed(true);
    } else if (ev.type === 'end_class') {
      setEndedCountdown(180);
    }
  }, []);

  const handleEnterRoom = async () => {
    if (!session || !studentName.trim()) return;
    const hostFlag = Boolean(
      userRole === 'admin' || (normPhone(userPhone) && normPhone(userPhone) === normPhone(session.host_phone))
    );
    const startMuted = !hostFlag;
    setMuted(startMuted);
    setVideoOff(audioOnly);

    const ctrl = await joinWebRTCRoom({
      roomCode,
      peerId: peerIdRef.current,
      name: studentName.trim(),
      isHost: hostFlag,
      audioOnly,
      startMuted,
      onPeersChange: (list) => {
        setPeers(list);
        setAttendance((prev) => {
          const next = { ...prev };
          const now = Date.now();
          list.forEach((p) => {
            if (!p.isHost) {
              next[p.peerId] = {
                peerId: p.peerId,
                name: p.name,
                joinedAt: next[p.peerId]?.joinedAt || p.joinedAt || now,
                lastSeen: now,
              };
            }
          });
          return next;
        });
      },
      onEvent: handleRoomEvent,
    });
    ctrlRef.current = ctrl;
    setJoined(true);
  };

  const getBoardCoords = (clientX: number, clientY: number, applyLaserOffset: boolean) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 50, y: 50, rawY: 50 };
    const x = Math.max(2, Math.min(98, ((clientX - rect.left) / rect.width) * 100));
    const rawY = Math.max(2, Math.min(98, ((clientY - rect.top) / rect.height) * 100));
    const y = applyLaserOffset ? Math.max(2, Math.min(96, rawY - 9)) : rawY;
    return { x, y, rawY };
  };

  const handleBoardPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isHost || boardTool === 'scroll') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getBoardCoords(e.clientX, e.clientY, boardTool === 'laser');
    if (boardTool === 'draw') {
      activeStrokeRef.current = [{ x: pt.x, y: pt.y }];
    } else {
      setThumbPos({ x: pt.x, y: pt.rawY });
      lastLaserCoordsRef.current = { x: pt.x, y: pt.y };
      setLaser((prev) => ({ ...prev, x: pt.x, y: pt.y, active: true }));
      ctrlRef.current?.broadcast({ type: 'laser', x: pt.x, y: pt.y, color: laser.color, active: true });
    }
  };

  const handleBoardPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isHost || boardTool === 'scroll' || e.buttons === 0) return;
    const pt = getBoardCoords(e.clientX, e.clientY, boardTool === 'laser');
    if (boardTool === 'draw') {
      activeStrokeRef.current.push({ x: pt.x, y: pt.y });
      setStrokes((prev) => {
        const copy = [...prev];
        if (copy.length && activeStrokeRef.current.length > 2) copy[copy.length - 1] = { points: [...activeStrokeRef.current], color: laser.color };
        else copy.push({ points: [...activeStrokeRef.current], color: laser.color });
        return copy;
      });
    } else {
      setThumbPos({ x: pt.x, y: pt.rawY });
      const dx = Math.abs(pt.x - lastLaserCoordsRef.current.x);
      const dy = Math.abs(pt.y - lastLaserCoordsRef.current.y);
      if (dx < 0.6 && dy < 0.6) return;
      lastLaserCoordsRef.current = { x: pt.x, y: pt.y };
      setLaser((prev) => ({ ...prev, x: pt.x, y: pt.y, active: true }));
      const now = Date.now();
      if (now - lastLaserSentRef.current > 85) {
        lastLaserSentRef.current = now;
        ctrlRef.current?.broadcast({ type: 'laser', x: pt.x, y: pt.y, color: laser.color, active: true });
      }
    }
  };

  const handleBoardPointerUp = () => {
    if (!isHost || boardTool === 'scroll') return;
    if (boardTool === 'draw' && activeStrokeRef.current.length > 1) {
      ctrlRef.current?.broadcast({ type: 'draw', points: activeStrokeRef.current, color: laser.color });
      activeStrokeRef.current = [];
    } else if (boardTool === 'laser') {
      setThumbPos(null);
      setLaser((prev) => ({ ...prev, active: false }));
      ctrlRef.current?.broadcast({ type: 'laser', x: lastLaserCoordsRef.current.x, y: lastLaserCoordsRef.current.y, color: laser.color, active: false });
    }
  };

  const handleCallToSpeak = async (targetPeerId: string) => {
    const nextSpot = spotlightId === targetPeerId ? null : targetPeerId;
    setSpotlightId(nextSpot);
    await ctrlRef.current?.broadcast({ type: 'spotlight', peerId: nextSpot });
    if (nextSpot) await ctrlRef.current?.broadcast({ type: 'invite_speak', targetPeerId });
  };

  const handleAcceptSpeak = async () => {
    setSpeakPrompt(false);
    const nextMuted = await ctrlRef.current?.setMuted(false);
    setMuted(Boolean(nextMuted));
    if (handRaised) {
      setHandRaised(false);
      await ctrlRef.current?.setHandRaised(false);
    }
  };

  const handleSendQA = async () => {
    if (!qaDraft.trim()) return;
    const item: QARecord = { name: studentName, text: qaDraft.trim(), time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
    setQaList((prev) => [...prev, item]);
    setQaDraft('');
    await ctrlRef.current?.broadcast({ type: 'qa', id: String(Date.now()), peerId: peerIdRef.current, ...item });
  };

  const changeSlide = async (delta: number) => {
    if (!session || !isHost) return;
    const next = Math.max(0, Math.min(session.slides.length - 1, session.active_slide + delta));
    setSession({ ...session, active_slide: next });
    setStrokes([]);
    await supabase.from('classroom_sessions').update({ active_slide: next }).eq('room_code', roomCode);
  };

  const handleEndClass = async () => {
    if (!isHost) return;
    await supabase.from('classroom_sessions').update({ is_live: false }).eq('room_code', roomCode);
    await ctrlRef.current?.broadcast({ type: 'end_class' });
    setEndedCountdown(180);
  };
    if (!session) {
    return <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">Loading room {roomCode}...</div>;
  }

  if (!joined) {
    return (
      <div className="min-h-screen bg-slate-950 text-white p-4 pb-48 flex items-center justify-center">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
          <div>
            <span className="text-[11px] uppercase tracking-wider text-amber-400 font-semibold">Room {roomCode}</span>
            <h1 className="text-lg font-bold mt-0.5">{session.title}</h1>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-slate-300 font-medium">Your Full Name (for Attendance &amp; Certificate)</label>
            <input value={studentName} onChange={(e) => setStudentName(e.target.value)} placeholder="e.g. Amina Ndi" className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm" />
          </div>
          <label className="flex items-center justify-between p-3 rounded-xl bg-slate-950 border border-slate-800 cursor-pointer">
            <div>
              <p className="text-xs font-semibold text-emerald-300">📶 3G Audio-Only Mode (Save Data)</p>
              <p className="text-[11px] text-slate-400">Uses &lt;15 KB/sec while keeping live slides &amp; voice</p>
            </div>
            <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} className="accent-emerald-500 w-4 h-4" />
          </label>
          <button onClick={handleEnterRoom} disabled={!studentName.trim()} className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm disabled:opacity-40">
            Join Live Classroom ▶
          </button>
        </div>
      </div>
    );
  }

  const slide = session.slides[session.active_slide] || { title: 'Welcome', points: [] };
  const certEnabled = Boolean(session.slides[0]?.enableCertificate);
  const raisedPeers = peers.filter((p) => p.handRaised);
  const confusionVals = Object.values(confusionMap);
  const clearPct = confusionVals.length ? Math.round((confusionVals.filter((v) => v === 'clear').length / confusionVals.length) * 100) : 100;

  return (
    <div className="min-h-screen bg-slate-950 text-white p-3 pb-48 max-w-3xl mx-auto space-y-3">
      {zoomImg && (
        <div onClick={() => setZoomImg(null)} className="fixed inset-0 z-50 bg-black/95 flex flex-col items-center justify-center p-3">
          <img src={zoomImg} alt="Zoomed Diagram" className="max-w-full max-h-[82vh] object-contain rounded-xl border border-slate-700" />
          <button onClick={() => setZoomImg(null)} className="mt-4 px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-bold">✕ Close Zoom</button>
        </div>
      )}

      <div className="flex items-center justify-between bg-slate-900/90 border border-slate-800 px-3 py-2 rounded-xl">
        <div className="min-w-0">
          <p className="text-[11px] text-amber-400 font-mono">{roomCode} • {peers.length + 1} Online</p>
          <h1 className="text-sm font-bold truncate">{session.title}</h1>
        </div>
        {isHost ? (
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] px-2 py-1 rounded bg-slate-800 text-emerald-300">🟢 {clearPct}%</span>
            <button onClick={handleEndClass} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold">End Class</button>
          </div>
        ) : (
          <button onClick={() => { ctrlRef.current?.leave(); router.push('/dashboard'); }} className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-bold">Leave</button>
        )}
      </div>

      {endedCountdown !== null && (
        <div className="p-3.5 rounded-xl bg-amber-950/80 border border-amber-500/50 space-y-2.5">
          <div className="text-xs font-bold text-amber-300">
            🏁 Class Ended — Closing room in {Math.floor(endedCountdown / 60)}:{String(endedCountdown % 60).padStart(2, '0')}
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => downloadStudyPackDoc({ title: session.title, roomCode, slides: session.slides, qaList })} className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">
              📥 Study Pack (.doc)
            </button>
            {isHost && (
              <button onClick={() => downloadAttendanceDoc({ title: session.title, roomCode, records: Object.values(attendance) })} className="px-3 py-2 rounded-lg bg-sky-400 text-slate-950 text-xs font-bold">
                📋 Attendance (.doc)
              </button>
            )}
            {!isHost && certEnabled && (
              <button onClick={() => downloadCertificateDoc({ studentName, title: session.title, roomCode })} className="px-3 py-2 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold">
                🎓 Certificate (.doc)
              </button>
            )}
          </div>
        </div>
      )}

      {speakPrompt && (
        <div className="p-3 rounded-xl bg-emerald-600 text-slate-950 flex items-center justify-between gap-2 animate-pulse">
          <span className="text-xs font-extrabold">🎙️ Teacher called you to speak!</span>
          <button onClick={handleAcceptSpeak} className="px-3 py-1.5 rounded-lg bg-slate-950 text-emerald-300 text-xs font-bold">Tap to Unmute</button>
        </div>
      )}

      {isHost && raisedPeers.length > 0 && (
        <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-400/50 flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-amber-300">✋ {raisedPeers.map((p) => p.name).join(', ')} raised hand</span>
          <button onClick={() => handleCallToSpeak(raisedPeers[0].peerId)} className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold">Call to Speak</button>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <MediaTile stream={ctrlRef.current?.localStream || undefined} name={`${studentName} (You)`} isTeacherTile={isHost} muted={muted} videoOff={videoOff} handRaised={handRaised} isSpotlight={spotlightId === peerIdRef.current} isLocal />
        {peers.map((p) => (
          <MediaTile
            key={p.peerId}
            stream={p.stream}
            name={p.name}
            isTeacherTile={p.isHost}
            muted={p.muted}
            videoOff={p.videoOff}
            handRaised={p.handRaised}
            isSpotlight={spotlightId === p.peerId}
            isHostView={isHost}
            onCallToSpeak={() => handleCallToSpeak(p.peerId)}
            onToggleMute={() => ctrlRef.current?.broadcast({ type: 'mute_peer', targetPeerId: p.peerId, muted: !p.muted })}
          />
        ))}
      </div>

      <div
        ref={boardRef}
        onPointerDown={handleBoardPointerDown}
        onPointerMove={handleBoardPointerMove}
        onPointerUp={handleBoardPointerUp}
        onPointerCancel={handleBoardPointerUp}
        className={`relative rounded-2xl bg-slate-900 border border-slate-800 p-4 pb-16 min-h-[260px] select-none overflow-hidden ${
          isHost && boardTool !== 'scroll' ? 'touch-none' : 'touch-pan-y'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-400 mb-2">
          <span>Slide {session.active_slide + 1} / {session.slides.length}</span>
          {isHost && (
            <div className="flex items-center gap-1">
              {(['#ef4444', '#f59e0b', '#22d3ee'] as const).map((c) => (
                <button key={c} onClick={() => setLaser((l) => ({ ...l, color: c }))} style={{ backgroundColor: c }} className={`w-4 h-4 rounded-full ${laser.color === c ? 'ring-2 ring-white' : ''}`} />
              ))}
              {(['scroll', 'laser', 'draw'] as const).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setBoardTool(mode)}
                  className={`px-2 py-0.5 rounded font-semibold ${boardTool === mode ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}
                >
                  {mode === 'scroll' ? '↕ Scroll' : mode === 'laser' ? '🔦 Laser' : '✏️ Draw'}
                </button>
              ))}
              {strokes.length > 0 && (
                <button onClick={() => { setStrokes([]); ctrlRef.current?.broadcast({ type: 'clear_draw' }); }} className="px-2 py-0.5 rounded bg-slate-800 text-rose-300">Clear</button>
              )}
            </div>
          )}
        </div>

        <h2 className="text-base font-bold text-amber-300 mb-2">{slide.title}</h2>
        {slide.image && (
          <div className="relative mb-3">
            <img src={slide.image} alt={slide.title} draggable={false} className="w-full h-auto max-h-80 object-contain rounded-xl bg-slate-950 border border-slate-800 pointer-events-none" />
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setZoomImg(slide.image!); }}
              className="absolute bottom-2 right-2 px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700 text-[10px] font-semibold text-amber-300"
            >
              🔍 Zoom
            </button>
          </div>
        )}
        <ul className="space-y-1.5 text-sm text-slate-200 list-disc pl-5">
          {slide.points.map((pt, i) => <li key={i}>{pt}</li>)}
        </ul>

        {isHost && boardTool === 'laser' && (
          <p className="absolute bottom-2 inset-x-0 text-center text-[10px] text-slate-500 pointer-events-none">
            👆 Touch &amp; slide here (or switch to ↕ Scroll above to scroll page)
          </p>
        )}

        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
          {strokes.map((st, idx) => (
            <polyline key={idx} fill="none" stroke={st.color} strokeWidth="0.9" strokeLinecap="round" strokeLinejoin="round" points={st.points.map((pt) => `${pt.x},${pt.y}`).join(' ')} />
          ))}
        </svg>

        {thumbPos && isHost && boardTool === 'laser' && (
          <div style={{ left: `${thumbPos.x}%`, top: `${thumbPos.y}%` }} className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full border border-white/30 pointer-events-none" />
        )}

        {laser.active && (
          <div style={{ left: `${laser.x}%`, top: `${laser.y}%`, backgroundColor: laser.color, boxShadow: `0 0 14px 4px ${laser.color}` }} className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full pointer-events-none transition-all duration-75 ease-linear" />
        )}
      </div>

      {quizOpen && slide.quiz && (
        <div className="p-3.5 rounded-2xl bg-indigo-950/80 border border-indigo-400/40 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-300">🎯 Live Slide Check ({Object.keys(quizVotes).length} votes)</span>
            {isHost && !quizRevealed && (
              <button onClick={() => { setQuizRevealed(true); ctrlRef.current?.broadcast({ type: 'quiz_reveal' }); }} className="px-2.5 py-1 rounded bg-emerald-500 text-slate-950 text-xs font-bold">Reveal Answer</button>
            )}
          </div>
          <p className="text-xs font-semibold text-white">{slide.quiz.question}</p>
          <div className="space-y-1.5">
            {slide.quiz.options.map((opt, idx) => {
              const isCorrect = quizRevealed && idx === slide.quiz!.answer;
              const isSelected = myVote === idx;
              return (
                <button
                  key={idx}
                  disabled={isHost || myVote !== null || quizRevealed}
                  onClick={() => { setMyVote(idx); ctrlRef.current?.broadcast({ type: 'quiz_vote', peerId: peerIdRef.current, optionIndex: idx }); }}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs border transition ${isCorrect ? 'bg-emerald-500/30 border-emerald-400 text-emerald-200 font-bold' : isSelected ? 'bg-indigo-600/40 border-indigo-400' : 'bg-slate-900/90 border-slate-800'}`}
                >
                  {String.fromCharCode(65 + idx)}. {opt}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-300">💬 Class Q&amp;A ({qaList.length})</span>
          {!isHost && (
            <div className="flex items-center gap-1">
              {(['clear', 'slow', 'repeat'] as const).map((st) => (
                <button key={st} onClick={() => ctrlRef.current?.broadcast({ type: 'confusion', peerId: peerIdRef.current, status: st })} className="px-2 py-0.5 rounded bg-slate-800 text-[10px]">
                  {st === 'clear' ? '🟢 Clear' : st === 'slow' ? '🟡 Slow' : '🔴 Repeat'}
                </button>
              ))}
            </div>
          )}
        </div>
        {qaList.length > 0 && (
          <div className="max-h-24 overflow-y-auto space-y-1 text-xs">
            {qaList.map((q, i) => (
              <div key={i} className="px-2 py-1 rounded bg-slate-950 text-slate-300">
                <strong className="text-amber-300">{q.name}:</strong> {q.text}
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-1.5">
          <input value={qaDraft} onChange={(e) => setQaDraft(e.target.value)} placeholder="Ask a question quietly..." className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-800 text-xs" />
          <button onClick={handleSendQA} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold">Send</button>
        </div>
      </div>

      <div className="mb-24 flex flex-wrap items-center justify-between gap-2 bg-slate-900 border border-slate-800 p-2.5 rounded-xl">
        <div className="flex items-center gap-1.5">
          <button onClick={async () => setMuted(Boolean(await ctrlRef.current?.setMuted(!muted)))} className={`px-2.5 py-2 rounded-lg text-xs font-bold ${muted ? 'bg-rose-600/80' : 'bg-slate-800'}`}>
            {muted ? '🔇 Unmute' : '🎙️ Mute'}
          </button>
          <button onClick={async () => setVideoOff(Boolean(await ctrlRef.current?.setVideoOff(!videoOff)))} className="px-2.5 py-2 rounded-lg bg-slate-800 text-xs">
            {videoOff ? '📷 Off' : '📹 On'}
          </button>
          {!isHost && (
            <button onClick={async () => { const next = !handRaised; setHandRaised(next); await ctrlRef.current?.setHandRaised(next); }} className={`px-3 py-2 rounded-lg text-xs font-bold ${handRaised ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-amber-300'}`}>
              {handRaised ? '✋ Lower' : '✋ Raise Hand'}
            </button>
          )}
        </div>

        {isHost && (
          <div className="flex items-center gap-1.5">
            <button onClick={() => ctrlRef.current?.broadcast({ type: 'mute_all' })} className="px-2.5 py-2 rounded-lg bg-slate-800 text-xs">🔇 All</button>
            <button onClick={() => downloadAttendanceDoc({ title: session.title, roomCode, records: Object.values(attendance) })} className="px-2.5 py-2 rounded-lg bg-slate-800 text-sky-300 text-xs">📋 List</button>
            {slide.quiz && (
              <button onClick={() => { setQuizOpen(true); ctrlRef.current?.broadcast({ type: 'quiz_open', slideIndex: session.active_slide }); }} className="px-2.5 py-2 rounded-lg bg-indigo-600 text-xs font-bold">🎯 Quiz</button>
            )}
            <button onClick={() => changeSlide(-1)} disabled={session.active_slide === 0} className="px-2.5 py-2 rounded-lg bg-slate-800 text-xs disabled:opacity-40">◀</button>
            <button onClick={() => changeSlide(1)} disabled={session.active_slide >= session.slides.length - 1} className="px-3 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold disabled:opacity-40">Next ▶</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function ClassroomLivePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">Loading classroom...</div>}>
      <ClassroomLiveContent />
    </Suspense>
  );
}
