'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ParsedSlide } from '@/lib/pptxParser';
import {
  AttendanceRecord,
  downloadAttendanceRegisterDoc,
  downloadCertificateDoc,
  downloadStudyPackDoc,
} from '@/lib/classroomDocExport';
import { SlideLang, translateSlideContent } from '@/lib/classroomTranslate';

type BoardMode = 'scroll' | 'laser' | 'draw';
type Pt = { x: number; y: number };
type Stroke = { points: Pt[]; color: string; width?: number };

function pointsToSmoothPath(pts: Pt[]): string {
  if (pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x * 100} ${pts[0].y * 100} l 0.1 0.1`;
  let d = `M ${pts[0].x * 100} ${pts[0].y * 100}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const midX = ((pts[i].x + pts[i + 1].x) / 2) * 100;
    const midY = ((pts[i].y + pts[i + 1].y) / 2) * 100;
    d += ` Q ${pts[i].x * 100} ${pts[i].y * 100}, ${midX} ${midY}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x * 100} ${last.y * 100}`;
  return d;
}

function snapToCleanShape(pts: Pt[]): Pt[] {
  if (pts.length < 5) return pts;
  const first = pts[0];
  const last = pts[pts.length - 1];
  let minX = 1, maxX = 0, minY = 1, maxY = 0, pathLen = 0;
  for (let i = 0; i < pts.length; i++) {
    minX = Math.min(minX, pts[i].x);
    maxX = Math.max(maxX, pts[i].x);
    minY = Math.min(minY, pts[i].y);
    maxY = Math.max(maxY, pts[i].y);
    if (i > 0) pathLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  const chord = Math.hypot(last.x - first.x, last.y - first.y);
  if (chord > 0.04 && pathLen / chord < 1.16) return [first, last];
  if (chord < 0.08 && maxX - minX > 0.04 && maxY - minY > 0.04) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = (maxX - minX) / 2;
    const ry = (maxY - minY) / 2;
    const aspect = rx / Math.max(ry, 0.001);
    if (aspect > 0.7 && aspect < 1.35) {
      return Array.from({ length: 25 }, (_, i) => {
        const a = (i / 24) * Math.PI * 2;
        return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * ry };
      });
    }
    return [
      { x: minX, y: minY },
      { x: maxX, y: minY },
      { x: maxX, y: maxY },
      { x: minX, y: maxY },
      { x: minX, y: minY },
    ];
  }
  return pts;
}
function ClassroomInner() {
  const router = useRouter();
  const params = useSearchParams();
  const roomCode = (params.get('code') || '').toUpperCase();
  const isHostParam = params.get('host') === '1';

  const [session, setSession] = useState<any>(null);
  const [slides, setSlides] = useState<ParsedSlide[]>([]);
  const [enableCertificate, setEnableCertificate] = useState(true);
  const [activeSlide, setActiveSlide] = useState(0);
  const [joined, setJoined] = useState(false);
  const [userName, setUserName] = useState('');
  const [isHost, setIsHost] = useState(isHostParam);
  const [audioOnly, setAudioOnly] = useState(true);
  const [micMuted, setMicMuted] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [peers, setPeers] = useState<{ name: string; role: string; handRaised?: boolean }[]>([]);

  const [boardMode, setBoardMode] = useState<BoardMode>('scroll');
  const [blankBoard, setBlankBoard] = useState(false);
  const [penColor, setPenColor] = useState('#ef4444');
  const [shapeSnap, setShapeSnap] = useState(false);
  const [zoomWriteOpen, setZoomWriteOpen] = useState(false);
  const [zwCursor, setZwCursor] = useState({ x: 0.04, y: 0.14 });
  const [slideStrokes, setSlideStrokes] = useState<Stroke[]>([]);
  const [blankPages, setBlankPages] = useState<Stroke[][]>([[]]);
  const [blankPageIdx, setBlankPageIdx] = useState(0);
  const [laserPos, setLaserPos] = useState<Pt | null>(null);

  const [quizOpen, setQuizOpen] = useState(false);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [translateLang, setTranslateLang] = useState<SlideLang>('off');
  const [translatedSlide, setTranslatedSlide] = useState<{ title: string; bullets: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);

  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(2);
  const [zoomOffset, setZoomOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinchRef = useRef<number | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const zwRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<any>(null);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
    useEffect(() => {
    const raw = JSON.parse(localStorage.getItem('gce_user') || '{}');
    if (raw.full_name || raw.name) setUserName(raw.full_name || raw.name);
    if (raw.role === 'admin') setIsHost(true);
    if (!roomCode) return;

    supabase
      .from('classroom_sessions')
      .select('*')
      .eq('room_code', roomCode)
      .single()
      .then(({ data }) => {
        if (!data) return;
        setSession(data);
        const rawSlides = data.slides;
        const list = Array.isArray(rawSlides) ? rawSlides : rawSlides?.items || [];
        setSlides(list);
        setEnableCertificate(Array.isArray(rawSlides) ? true : rawSlides?.enableCertificate !== false);
        setActiveSlide(data.active_slide || 0);
        if (data.subject_mode === 'language') {
          const tl = String(data.target_lang || '').toLowerCase();
          if (tl.includes('arab')) setTranslateLang('ar');
          else if (tl.includes('french')) setTranslateLang('fr');
        }
        const host9 = String(data.host_phone || '').replace(/\D/g, '').slice(-9);
        const my9 = String(raw.phone || '').replace(/\D/g, '').slice(-9);
        if (raw.role === 'admin' || (host9 && host9 === my9)) setIsHost(true);
      });
  }, [roomCode]);

  const toggleMedia = async (nextCam: boolean, nextMuted: boolean) => {
    try {
      if (!nextCam && nextMuted) {
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        if (localVideoRef.current) localVideoRef.current.srcObject = null;
      } else {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: !nextMuted, video: nextCam });
        streamRef.current?.getTracks().forEach((t) => t.stop());
        streamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      }
      setCamOn(nextCam);
      setMicMuted(nextMuted);
    } catch {
      alert('Allow camera/microphone permission in Chrome settings to go live.');
    }
  };

  useEffect(() => {
    if (translateLang === 'off') return setTranslatedSlide(null);
    const current = slides[activeSlide];
    if (!current) return;
    let cancelled = false;
    setTranslating(true);
    translateSlideContent(current.title, current.bullets || [], translateLang).then((res) => {
      if (!cancelled) {
        setTranslatedSlide(res);
        setTranslating(false);
      }
    });
    return () => { cancelled = true; };
  }, [translateLang, activeSlide, slides]);

  useEffect(() => {
    if (!joined || !roomCode) return;
    const ch = supabase.channel(`room:${roomCode}`, { config: { presence: { key: userName || 'Guest' } } });
    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState();
      setPeers(Object.values(state).flat().map((p: any) => ({ name: p.name || 'Guest', role: p.role || 'student', handRaised: !!p.handRaised })));
    });
    ch.on('broadcast', { event: 'sync' }, ({ payload }) => {
      if (typeof payload.slide === 'number') {
        setActiveSlide(payload.slide);
        setSlideStrokes([]);
        setSelectedOpt(null);
        setQuizRevealed(false);
      }
      if (typeof payload.quizOpen === 'boolean') setQuizOpen(payload.quizOpen);
      if (typeof payload.quizRevealed === 'boolean') setQuizRevealed(payload.quizRevealed);
      if (typeof payload.blankBoard === 'boolean') setBlankBoard(payload.blankBoard);
      if (payload.laser !== undefined) setLaserPos(payload.laser);
      if (Array.isArray(payload.slideStrokes)) setSlideStrokes(payload.slideStrokes);
      if (Array.isArray(payload.blankStrokes)) {
        setBlankPages((prev) => {
          const copy = [...prev];
          copy[blankPageIdx] = payload.blankStrokes;
          return copy;
        });
      }
    }).subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        setAttendance((prev) =>
          prev.some((p) => p.name === userName)
            ? prev
            : [...prev, { name: userName || 'Participant', role: isHost ? 'Instructor' : 'Student', joinedAt: now, durationMin: 15 }]
        );
        await ch.track({ name: userName, role: isHost ? 'teacher' : 'student', handRaised });
      }
    });
    channelRef.current = ch;
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      supabase.removeChannel(ch);
    };
  }, [joined, roomCode]);
    const broadcast = (payload: Record<string, any>) => {
    channelRef.current?.send({ type: 'broadcast', event: 'sync', payload });
  };

  const activeStrokes = blankBoard ? blankPages[blankPageIdx] || [] : slideStrokes;
  const setActiveStrokes = (next: Stroke[]) => {
    if (blankBoard) {
      setBlankPages((prev) => {
        const copy = [...prev];
        copy[blankPageIdx] = next;
        return copy;
      });
    } else {
      setSlideStrokes(next);
    }
  };

  const changeSlide = async (next: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, next));
    setActiveSlide(clamped);
    setSlideStrokes([]);
    setSelectedOpt(null);
    setQuizRevealed(false);
    broadcast({ slide: clamped, slideStrokes: [], quizOpen: false, quizRevealed: false });
    if (isHost) {
      await supabase.from('classroom_sessions').update({ active_slide: clamped }).eq('room_code', roomCode);
    }
  };

  const getRelPoint = (e: React.TouchEvent | React.MouseEvent) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    const pt = 'touches' in e ? e.touches[0] : e;
    const x = Math.max(0, Math.min(1, (pt.clientX - rect.left) / rect.width));
    const rawY = (pt.clientY - rect.top) / rect.height;
    const y = boardMode === 'laser' && 'touches' in e ? Math.max(0, rawY - 0.08) : Math.max(0, Math.min(1, rawY));
    return { x, y };
  };

  const onBoardStart = (e: React.TouchEvent | React.MouseEvent) => {
    if (boardMode === 'scroll') return;
    const p = getRelPoint(e);
    if (boardMode === 'laser') {
      setLaserPos(p);
      broadcast({ laser: p });
    } else if (boardMode === 'draw') {
      setActiveStrokes([...activeStrokes, { points: [p], color: penColor, width: 0.55 }]);
    }
  };

  const onBoardMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (boardMode === 'scroll') return;
    const p = getRelPoint(e);
    if (boardMode === 'laser') {
      setLaserPos(p);
      broadcast({ laser: p });
    } else if (boardMode === 'draw' && activeStrokes.length > 0) {
      const copy = [...activeStrokes];
      copy[copy.length - 1] = { ...copy[copy.length - 1], points: [...copy[copy.length - 1].points, p] };
      setActiveStrokes(copy);
    }
  };

  const onBoardEnd = () => {
    if (boardMode === 'laser') {
      setLaserPos(null);
      broadcast({ laser: null });
    } else if (boardMode === 'draw' && activeStrokes.length > 0) {
      const copy = [...activeStrokes];
      if (shapeSnap) {
        copy[copy.length - 1] = { ...copy[copy.length - 1], points: snapToCleanShape(copy[copy.length - 1].points) };
        setActiveStrokes(copy);
      }
      broadcast(blankBoard ? { blankStrokes: copy } : { slideStrokes: copy });
    }
  };

  const getZwMappedPoint = (e: React.TouchEvent | React.MouseEvent): Pt => {
    const rect = zwRef.current?.getBoundingClientRect();
    if (!rect) return { x: zwCursor.x, y: zwCursor.y };
    const pt = 'touches' in e ? e.touches[0] : e;
    const rx = Math.max(0, Math.min(1, (pt.clientX - rect.left) / rect.width));
    const ry = Math.max(0, Math.min(1, (pt.clientY - rect.top) / rect.height));
    return {
      x: Math.min(0.98, zwCursor.x + rx * 0.28),
      y: Math.min(0.96, zwCursor.y + ry * 0.13),
    };
  };

  const onZwStart = (e: React.TouchEvent | React.MouseEvent) => {
    const p = getZwMappedPoint(e);
    setActiveStrokes([...activeStrokes, { points: [p], color: penColor, width: 0.42 }]);
  };

  const onZwMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (activeStrokes.length === 0) return;
    const p = getZwMappedPoint(e);
    const copy = [...activeStrokes];
    copy[copy.length - 1] = { ...copy[copy.length - 1], points: [...copy[copy.length - 1].points, p] };
    setActiveStrokes(copy);
  };

  const onZwEnd = () => {
    broadcast(blankBoard ? { blankStrokes: activeStrokes } : { slideStrokes: activeStrokes });
  };

  const advanceZwCursor = () => {
    if (zwCursor.x + 0.24 > 0.72) {
      setZwCursor({ x: 0.04, y: Math.min(0.84, zwCursor.y + 0.14) });
    } else {
      setZwCursor({ x: +(zwCursor.x + 0.22).toFixed(2), y: zwCursor.y });
    }
  };

  const endClassSession = async () => {
    if (isHost) await supabase.from('classroom_sessions').update({ is_live: false }).eq('room_code', roomCode);
    setSession((s: any) => (s ? { ...s, is_live: false } : s));
  };

  const slide: ParsedSlide = slides[activeSlide] || { title: session?.title || 'Live Session', bullets: [] };
  const slideImages = slide.images?.length ? slide.images : slide.image ? [slide.image] : [];
  const teacherName = isHost ? userName || 'Lead Instructor' : 'Course Instructor';

  if (!joined) {
    return (
      <div className="min-h-screen bg-slate-950 text-white p-5 flex flex-col justify-center max-w-md mx-auto space-y-4">
        <span className="text-xs font-bold text-amber-400">SALAM CLASSROOM • {roomCode}</span>
        <h1 className="text-xl font-extrabold">{session?.title || 'Joining Live Classroom...'}</h1>
        <input value={userName} onChange={(e) => setUserName(e.target.value)} placeholder="Enter Your Full Name (for Attendance & Certificate)" className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-3 text-sm" />
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} />
          📶 3G Data-Saver Audio Mode (&lt;15 KB/sec)
        </label>
        <button onClick={() => userName.trim() && setJoined(true)} className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-sm">Join Live Session</button>
      </div>
    );
  }
    return (
    <div className="min-h-screen bg-slate-950 text-white p-2 pb-52 max-w-5xl mx-auto space-y-2.5">
      <div className="sticky top-0 z-30 space-y-2 bg-slate-950/95 backdrop-blur pb-2 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3 py-2 rounded-xl border border-slate-800">
          <span className="text-xs font-bold text-amber-400">{roomCode} • Slide {activeSlide + 1}/{Math.max(1, slides.length)}</span>
          <div className="flex items-center gap-1.5">
            <button onClick={() => toggleMedia(camOn, !micMuted)} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${micMuted ? 'bg-slate-800' : 'bg-emerald-600'}`}>{micMuted ? '🔇 Unmute' : '🎙️ Live'}</button>
            <button onClick={() => toggleMedia(!camOn, micMuted)} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${camOn ? 'bg-sky-500 text-slate-950' : 'bg-slate-800'}`}>{camOn ? '📹 Cam On' : '📷 Cam'}</button>
            <button onClick={() => setHandRaised(!handRaised)} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-800'}`}>✋ {handRaised ? 'Raised' : 'Raise'}</button>
            {isHost && session?.is_live !== false && <button onClick={endClassSession} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600">End Class</button>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-900 p-2 rounded-xl border border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-1">
            <button onClick={() => { setBoardMode('scroll'); setZoomWriteOpen(false); }} className={`px-2.5 py-1 rounded-lg font-bold ${boardMode === 'scroll' ? 'bg-emerald-600' : 'bg-slate-800'}`}>↕ Scroll</button>
            <button onClick={() => { setBoardMode('laser'); setZoomWriteOpen(false); }} className={`px-2.5 py-1 rounded-lg font-bold ${boardMode === 'laser' ? 'bg-rose-600' : 'bg-slate-800'}`}>🔦 Laser</button>
            <button onClick={() => setBoardMode('draw')} className={`px-2.5 py-1 rounded-lg font-bold ${boardMode === 'draw' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800'}`}>✏️ Draw</button>
            {boardMode === 'draw' && (
              <>
                <div className="flex items-center gap-1 px-1">
                  {['#ef4444', '#2563eb', '#111827', '#16a34a'].map((c) => (
                    <button key={c} onClick={() => setPenColor(c)} style={{ backgroundColor: c }} className={`w-4 h-4 rounded-full border ${penColor === c ? 'border-white scale-110' : 'border-slate-500'}`} />
                  ))}
                </div>
                <button onClick={() => setShapeSnap(!shapeSnap)} className={`px-2 py-1 rounded-lg font-bold ${shapeSnap ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}>📐 Shape</button>
                <button onClick={() => setZoomWriteOpen(!zoomWriteOpen)} className={`px-2 py-1 rounded-lg font-bold ${zoomWriteOpen ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-amber-300'}`}>🔍 Zoom Write</button>
              </>
            )}
            {activeStrokes.length > 0 && (
              <>
                <button onClick={() => { const u = activeStrokes.slice(0, -1); setActiveStrokes(u); broadcast(blankBoard ? { blankStrokes: u } : { slideStrokes: u }); }} className="px-2 py-1 rounded-lg bg-slate-800 text-amber-300 font-bold">↩ Undo</button>
                <button onClick={() => { setActiveStrokes([]); broadcast(blankBoard ? { blankStrokes: [] } : { slideStrokes: [] }); }} className="px-2 py-1 rounded-lg bg-rose-900/80 text-rose-200 font-bold">Clear</button>
              </>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => { const nb = !blankBoard; setBlankBoard(nb); broadcast({ blankBoard: nb }); }} className={`px-2.5 py-1 rounded-lg font-bold ${blankBoard ? 'bg-sky-500 text-slate-950' : 'bg-slate-800'}`}>
              {blankBoard ? '📑 Show Slide' : '⬜ Blank Board'}
            </button>
            {slide.quiz && (
              <button onClick={() => { const nq = !quizOpen; setQuizOpen(nq); broadcast({ quizOpen: nq }); }} className={`px-2.5 py-1 rounded-lg font-bold ${quizOpen ? 'bg-purple-600' : 'bg-slate-800'}`}>
                🎯 {quizOpen ? 'Close' : 'Quiz'}
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <div className="relative bg-slate-900 border border-slate-800 rounded-xl overflow-hidden h-24 flex items-center justify-center">
          <video ref={localVideoRef} autoPlay muted playsInline className={`w-full h-full object-cover ${camOn ? '' : 'hidden'}`} />
          {!camOn && <span className="text-xs text-slate-400 font-bold">{isHost ? '👨‍🏫' : '🎓'} {userName}</span>}
          <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold text-amber-300">{isHost ? '👨‍🏫 TEACHER' : '🎓 YOU'} {micMuted ? '🔇' : '🎙️'}</span>
        </div>
        {peers.filter((p) => p.name !== userName).map((p, idx) => (
          <div key={idx} className="relative bg-slate-900 border border-slate-800 rounded-xl h-24 flex items-center justify-center">
            <span className="text-xs font-bold text-slate-200">{p.role === 'teacher' ? '👨‍🏫' : '🎓'} {p.name}</span>
            {p.handRaised && <span className="absolute top-1.5 right-1.5 text-sm animate-bounce">✋</span>}
          </div>
        ))}
      </div>

      {session?.is_live === false && (
        <div className="bg-emerald-950/70 border border-emerald-500/40 rounded-2xl p-4 space-y-2">
          <p className="text-xs font-bold text-emerald-300">✅ Session Completed — Download Official Records</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => downloadStudyPackDoc({ title: session.title, roomCode, teacherName, slides })} className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold">📘 Study Pack + Diagrams (.doc)</button>
            <button onClick={() => downloadAttendanceRegisterDoc({ title: session.title, roomCode, teacherName, records: attendance })} className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">📋 Attendance (.doc)</button>
            {enableCertificate && <button onClick={() => downloadCertificateDoc({ studentName: userName, title: session.title, roomCode, teacherName })} className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold">🎓 Institutional Certificate (.png)</button>}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5 bg-slate-900 px-3 py-2 rounded-xl border border-slate-800 text-xs">
        <span className="text-slate-400 font-semibold">🌐 Live Translate:</span>
        <div className="flex items-center gap-1">
          {([{ id: 'off', label: 'Off' }, { id: 'fr', label: 'FR' }, { id: 'ar', label: 'عربي AR' }, { id: 'en', label: 'EN' }] as const).map((opt) => (
            <button key={opt.id} type="button" onClick={() => setTranslateLang(opt.id)} className={`px-2.5 py-1 rounded-lg font-bold ${translateLang === opt.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-200'}`}>{opt.label}</button>
          ))}
        </div>
      </div>

      {blankBoard && (
        <div className="flex items-center justify-between bg-slate-900 px-3 py-1.5 rounded-xl border border-slate-800 text-xs">
          <span className="font-bold text-sky-300">Whiteboard Sheet {blankPageIdx + 1} of {blankPages.length}</span>
          <div className="flex items-center gap-1.5">
            <button disabled={blankPageIdx === 0} onClick={() => setBlankPageIdx(blankPageIdx - 1)} className="px-2 py-1 rounded bg-slate-800 disabled:opacity-40">◄ Prev</button>
            <button disabled={blankPageIdx >= blankPages.length - 1} onClick={() => setBlankPageIdx(blankPageIdx + 1)} className="px-2 py-1 rounded bg-slate-800 disabled:opacity-40">Next ►</button>
            <button onClick={() => { setBlankPages([...blankPages, []]); setBlankPageIdx(blankPages.length); setZwCursor({ x: 0.04, y: 0.14 }); }} className="px-2.5 py-1 rounded bg-emerald-600 font-bold">+ Sheet</button>
          </div>
        </div>
      )}

      <div
        ref={boardRef}
        onTouchStart={onBoardStart}
        onTouchMove={onBoardMove}
        onTouchEnd={onBoardEnd}
        onMouseDown={onBoardStart}
        onMouseMove={onBoardMove}
        onMouseUp={onBoardEnd}
        style={{ touchAction: boardMode === 'scroll' ? 'pan-y' : 'none' }}
        className={`relative rounded-2xl border select-none overflow-hidden ${
          blankBoard
            ? 'bg-white text-slate-900 border-slate-300 p-4 min-h-[380px]'
            : slide.isExactVisual
            ? 'bg-slate-900 text-white border-slate-800 p-1.5'
            : 'bg-slate-900 text-white border-slate-800 p-4 pb-20 min-h-[320px]'
        }`}
      >
        {blankBoard ? (
          <div className="min-h-[340px]">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Scratchpad Sheet {blankPageIdx + 1} (Tap 🔍 Zoom Write for neat small equations)</span>
          </div>
        ) : (
          <div className="space-y-2.5">
            {!slide.isExactVisual && <h2 className="text-base font-extrabold text-amber-300">{slide.title}</h2>}
            {slideImages.length > 0 && (
              <div className={`grid gap-2 ${slideImages.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {slideImages.map((imgSrc, idx) => (
                  <div key={idx} className="relative rounded-xl overflow-hidden bg-white border border-slate-700">
                    <img src={imgSrc} alt={`${slide.title} ${idx + 1}`} className="w-full h-auto object-contain mx-auto" />
                    <button type="button" onClick={() => { setZoomImg(imgSrc); setZoomScale(2); setZoomOffset({ x: 0, y: 0 }); }} className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-amber-400/60 text-amber-300 text-[11px] font-bold">🔍 Zoom</button>
                  </div>
                ))}
              </div>
            )}
            {!slide.isExactVisual && slide.bullets?.length > 0 && (
              <ul className="space-y-2 text-sm text-slate-200 list-disc pl-5">
                {slide.bullets.map((b, idx) => <li key={idx}>{b}</li>)}
              </ul>
            )}
            {translateLang !== 'off' && (
              <div dir={translateLang === 'ar' ? 'rtl' : 'ltr'} className={`mt-2 pt-3 border-t border-slate-700/80 rounded-xl bg-slate-950/90 p-3 space-y-2 ${translateLang === 'ar' ? 'text-right' : 'text-left'}`}>
                <div className="flex items-center justify-between text-[11px] font-bold text-sky-400">
                  <span>{translateLang === 'ar' ? 'الترجمة العربية الفورية (AR)' : `Live Translation (${translateLang.toUpperCase()})`}</span>
                  {translating && <span className="animate-pulse">Translating...</span>}
                </div>
                {translatedSlide && (
                  <>
                    <p className={`font-extrabold text-sky-200 ${translateLang === 'ar' ? 'text-lg leading-relaxed' : 'text-sm'}`}>{translatedSlide.title}</p>
                    {translatedSlide.bullets.length > 0 && (
                      <ul className={`space-y-1.5 text-slate-100 list-disc ${translateLang === 'ar' ? 'pr-5 text-base leading-loose' : 'pl-5 text-sm'}`}>
                        {translatedSlide.bullets.map((tb, idx) => <li key={idx}>{tb}</li>)}
                      </ul>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          {activeStrokes.map((st, i) => (
            <path key={i} fill="none" stroke={st.color} strokeWidth={st.width || 0.55} strokeLinecap="round" strokeLinejoin="round" d={pointsToSmoothPath(st.points)} />
          ))}
        </svg>

        {zoomWriteOpen && boardMode === 'draw' && (
          <div
            style={{ left: `${zwCursor.x * 100}%`, top: `${zwCursor.y * 100}%`, width: '28%', height: '13%' }}
            className="absolute border-2 border-dashed border-emerald-500 bg-emerald-500/10 rounded pointer-events-none"
          />
        )}

        {laserPos && (
          <div style={{ left: `${laserPos.x * 100}%`, top: `${laserPos.y * 100}%` }} className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-rose-500 shadow-[0_0_16px_4px_rgba(244,63,94,0.95)] pointer-events-none" />
        )}
      </div>

      {zoomWriteOpen && boardMode === 'draw' && (
        <div className="fixed bottom-16 left-2 right-2 z-40 max-w-2xl mx-auto bg-slate-900 border-2 border-emerald-500 rounded-2xl p-2.5 shadow-2xl space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-emerald-300">🔍 Close-Up Writer (Write big here → appears small &amp; neat above)</span>
            <div className="flex items-center gap-1.5">
              <button onClick={advanceZwCursor} className="px-2.5 py-1 rounded-lg bg-emerald-500 text-slate-950 font-extrabold">Next →</button>
              <button onClick={() => setZwCursor({ x: 0.04, y: Math.min(0.84, zwCursor.y + 0.14) })} className="px-2.5 py-1 rounded-lg bg-sky-500 text-slate-950 font-extrabold">↵ Line</button>
              <button onClick={() => setZoomWriteOpen(false)} className="px-2 py-1 rounded-lg bg-rose-600 font-bold">✕</button>
            </div>
          </div>
          <div
            ref={zwRef}
            onTouchStart={onZwStart}
            onTouchMove={onZwMove}
            onTouchEnd={onZwEnd}
            onMouseDown={onZwStart}
            onMouseMove={onZwMove}
            onMouseUp={onZwEnd}
            style={{ touchAction: 'none' }}
            className="h-32 bg-white rounded-xl border border-slate-400 relative overflow-hidden flex items-center justify-center"
          >
            <div className="w-full border-b border-dashed border-sky-300 pointer-events-none" />
          </div>
        </div>
      )}

      {quizOpen && slide.quiz && (
        <div className="bg-purple-950/60 border border-purple-500/40 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-300">🎯 Live Slide Check</span>
            <button onClick={() => setQuizOpen(false)} className="text-xs text-slate-300 underline">Close ✕</button>
          </div>
          <p className="text-sm font-bold">{slide.quiz.question}</p>
          <div className="space-y-1.5">
            {slide.quiz.options.map((opt, idx) => {
              const isCorrect = quizRevealed && idx === slide.quiz!.correctIndex;
              return (
                <button key={idx} onClick={() => setSelectedOpt(idx)} className={`w-full text-left px-3 py-2 rounded-xl text-xs border ${isCorrect ? 'bg-emerald-600 border-emerald-300 font-bold' : selectedOpt === idx ? 'bg-purple-700 border-purple-300' : 'bg-slate-900 border-slate-700'}`}>
                  {String.fromCharCode(65 + idx)}. {opt}
                </button>
              );
            })}
          </div>
          {isHost && <button onClick={() => { setQuizRevealed(true); broadcast({ quizRevealed: true }); }} className="mt-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">Reveal Answer to Class</button>}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 mb-24">
        <button disabled={activeSlide === 0} onClick={() => changeSlide(activeSlide - 1)} className="flex-1 py-2.5 rounded-xl bg-slate-800 disabled:opacity-40 text-xs font-bold">◄ Prev Slide</button>
        <button disabled={activeSlide >= slides.length - 1} onClick={() => changeSlide(activeSlide + 1)} className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-slate-950 disabled:opacity-40 text-xs font-bold">Next Slide ►</button>
      </div>

      {zoomImg && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col">
          <div className="flex items-center justify-between p-3 bg-slate-900 border-b border-slate-800">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((lvl) => (
                <button key={lvl} onClick={() => { setZoomScale(lvl); if (lvl === 1) setZoomOffset({ x: 0, y: 0 }); }} className={`px-2.5 py-1 rounded-lg text-xs font-bold ${zoomScale === lvl ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-white'}`}>{lvl}×</button>
              ))}
            </div>
            <button onClick={() => setZoomImg(null)} className="px-3 py-1 rounded-lg bg-rose-600 text-xs font-bold">Close ✕</button>
          </div>
          <div
            onTouchStart={(e) => {
              if (e.touches.length === 2) pinchRef.current = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
              else if (e.touches.length === 1) dragRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, ox: zoomOffset.x, oy: zoomOffset.y };
            }}
            onTouchMove={(e) => {
              if (e.touches.length === 2 && pinchRef.current) {
                const dist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
                setZoomScale(Math.max(1, Math.min(4, +(zoomScale * (dist / pinchRef.current)).toFixed(2))));
                pinchRef.current = dist;
              } else if (e.touches.length === 1 && dragRef.current) {
                setZoomOffset({ x: dragRef.current.ox + (e.touches[0].clientX - dragRef.current.x), y: dragRef.current.oy + (e.touches[0].clientY - dragRef.current.y) });
              }
            }}
            onTouchEnd={() => { dragRef.current = null; pinchRef.current = null; }}
            className="flex-1 overflow-hidden flex items-center justify-center touch-none"
          >
            <img src={zoomImg} alt="Zoomed Slide" style={{ transform: `translate(${zoomOffset.x}px, ${zoomOffset.y}px) scale(${zoomScale})`, imageRendering: '-webkit-optimize-contrast' }} className="max-w-full max-h-full object-contain transition-transform duration-75" />
          </div>
        </div>
      )}
    </div>
  );
}

export default function ClassroomPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-slate-950 text-white p-6 text-sm">Loading Classroom...</div>}>
      <ClassroomInner />
    </Suspense>
  );
}
