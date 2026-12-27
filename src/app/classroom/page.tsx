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
import { buildInviteShareText, encodeAudioBlobToDataUrl, SimuliveBundle, SimuliveEvent } from '@/lib/simuliveEngine';
import { evaluateGeoAttendance, GeoPoint, requestCurrentCoords } from '@/lib/geoAttendance';

type BoardMode = 'scroll' | 'laser' | 'draw';
type Stroke = { points: { x: number; y: number }[]; color: string };
type QaItem = { id: string; author: string; text: string };
type PeerInfo = { id: string; name: string; role: string; handRaised?: boolean; geoNote?: string; status?: 'PRESENT' | 'ABSENT'; joinedAt?: string };

const ICE_SERVERS = [{ urls: ['stun:stun', 'l', 'google', 'com:19302'].join('.') }];

function ClassroomInner() {
  const router = useRouter();
  const params = useSearchParams();
  const roomCode = (params.get('code') || '').toUpperCase();
  const isHostParam = params.get('host') === '1';
  const autoRecordParam = params.get('record') === '1';

  const myPeerIdRef = useRef<string>('p_' + Math.random().toString(36).slice(2, 9));
  const [session, setSession] = useState<any>(null);
  const [slides, setSlides] = useState<ParsedSlide[]>([]);
  const [enableCertificate, setEnableCertificate] = useState(true);
  const [scheduledAt, setScheduledAt] = useState<string | null>(null);
  const [geoFence, setGeoFence] = useState<{ enabled: boolean; lat: number; lng: number; radiusM: number } | null>(null);
  const [myGeoResult, setMyGeoResult] = useState<{ status: 'PRESENT' | 'ABSENT'; distanceM?: number; note: string } | null>(null);
  const [simuliveData, setSimuliveData] = useState<SimuliveBundle | null>(null);
  const [expiredReason, setExpiredReason] = useState('');

  const [activeSlide, setActiveSlide] = useState(0);
  const [focusLocked, setFocusLocked] = useState(false);
  const [joined, setJoined] = useState(false);
  const [userName, setUserName] = useState('');
  const [isHost, setIsHost] = useState(isHostParam);
  const [audioOnly, setAudioOnly] = useState(true);
  const [micMuted, setMicMuted] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [spotlightId, setSpotlightId] = useState<string | null>(null);
  const [confusedCount, setConfusedCount] = useState(0);
  const [peers, setPeers] = useState<PeerInfo[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceRecord>>({});
    const [boardMode, setBoardMode] = useState<BoardMode>('scroll');
  const [blankBoard, setBlankBoard] = useState(false);
  const [penColor, setPenColor] = useState('#ef4444');
  const [slideStrokes, setSlideStrokes] = useState<Stroke[]>([]);
  const [blankStrokes, setBlankStrokes] = useState<Stroke[]>([]);
  const [laserPos, setLaserPos] = useState<{ x: number; y: number } | null>(null);
  const lastLaserSentRef = useRef<number>(0);

  const [quizOpen, setQuizOpen] = useState(false);
  const [selectedOpt, setSelectedOpt] = useState<number | null>(null);
  const [quizRevealed, setQuizRevealed] = useState(false);
  const [quizVotes, setQuizVotes] = useState<Record<string, number>>({});

  const [qaList, setQaList] = useState<QaItem[]>([]);
  const [qaInput, setQaInput] = useState('');
  const [recordingSimulive, setRecordingSimulive] = useState(false);
  const [playingSimulive, setPlayingSimulive] = useState(false);
  const recStartRef = useRef<number>(0);
  const recEventsRef = useRef<SimuliveEvent[]>([]);
  const mediaRecRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const replayAudioRef = useRef<HTMLAudioElement | null>(null);

  const [translateLang, setTranslateLang] = useState<SlideLang>('off');
  const [translatedSlide, setTranslatedSlide] = useState<{ title: string; bullets: string[] } | null>(null);
  const [translating, setTranslating] = useState(false);

  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const [zoomScale, setZoomScale] = useState(2);
  const [zoomOffset, setZoomOffset] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinchRef = useRef<number | null>(null);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pcsRef = useRef<Record<string, RTCPeerConnection>>({});
  const channelRef = useRef<any>(null);
  const joinTimeMsRef = useRef<number>(Date.now());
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
      .then(async ({ data }) => {
        if (!data) {
          setSession({ is_live: false, title: 'Closed Session' });
          return setExpiredReason('Room not found or permanently closed.');
        }
        const host9 = String(data.host_phone || '').replace(/\D/g, '').slice(-9);
        const my9 = String(raw.phone || '').replace(/\D/g, '').slice(-9);
        const amHost = raw.role === 'admin' || isHostParam || (!!host9 && host9 === my9);
        if (amHost) setIsHost(true);

        const rawSlides = data.slides;
        const sched = Array.isArray(rawSlides) ? null : rawSlides?.scheduledAt || null;
        const createdMs = new Date(data.created_at).getTime();
        const anchorMs = sched ? Math.max(createdMs, new Date(sched).getTime()) : createdMs;
        const maxAgeMs = sched ? 48 * 3600 * 1000 : 4 * 3600 * 1000;

        if (!data.is_live || Date.now() - anchorMs > maxAgeMs) {
          if (data.is_live) await supabase.from('classroom_sessions').update({ is_live: false }).eq('room_code', roomCode);
          setSession({ ...data, is_live: false });
          setExpiredReason('This live link has closed or expired.');
        } else {
          setSession(data);
        }

        const list = Array.isArray(rawSlides) ? rawSlides : rawSlides?.items || [];
        setSlides(list);
        setEnableCertificate(Array.isArray(rawSlides) ? true : rawSlides?.enableCertificate !== false);
        setScheduledAt(sched);
        if (!Array.isArray(rawSlides) && rawSlides?.geoFence?.enabled) setGeoFence(rawSlides.geoFence);
        if (!Array.isArray(rawSlides) && rawSlides?.simulive) setSimuliveData(rawSlides.simulive);
        setActiveSlide(data.active_slide || 0);
        setFocusLocked(!!data.focus_locked);
        if (data.subject_mode === 'language') {
          const tl = String(data.target_lang || '').toLowerCase();
          if (tl.includes('arab')) setTranslateLang('ar');
          else if (tl.includes('french')) setTranslateLang('fr');
        }
      });
  }, [roomCode]);

  useEffect(() => {
    if (!joined) return;
    let lock: any = null;
    const reqLock = async () => {
      try {
        if ('wakeLock' in navigator) lock = await (navigator as any).wakeLock.request('screen');
      } catch {}
    };
    reqLock();
    const onVis = () => { if (document.visibilityState === 'visible') reqLock(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release?.().catch?.(() => {});
    };
  }, [joined]);

  const logSimuliveEvent = (ev: Record<string, any>) => {
    if (!recordingSimulive) return;
    recEventsRef.current.push({ ...ev, t: Date.now() - recStartRef.current } as SimuliveEvent);
  };

  const startSimuliveRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream, { audioBitsPerSecond: 14000 });
      audioChunksRef.current = [];
      recEventsRef.current = [{ t: 0, type: 'slide', slide: activeSlide }];
      recStartRef.current = Date.now();
      mr.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data); };
      mr.start(1000);
      mediaRecRef.current = mr;
      setRecordingSimulive(true);
    } catch {
      alert('Allow microphone access to record a Simulive lecture.');
    }
  };

  const stopAndSaveSimulive = async () => {
    const mr = mediaRecRef.current;
    if (!mr) return;
    setRecordingSimulive(false);
    await new Promise<void>((resolve) => {
      mr.onstop = () => resolve();
      mr.stop();
      mr.stream.getTracks().forEach((t) => t.stop());
    });
    const blob = new Blob(audioChunksRef.current, { type: mr.mimeType || 'audio/webm' });
    const durationSec = Math.max(1, Math.round((Date.now() - recStartRef.current) / 1000));
    const audioDataUrl = blob.size <= 1_800_000 ? await encodeAudioBlobToDataUrl(blob) : undefined;
    const bundle: SimuliveBundle = { audioDataUrl, durationSec, events: recEventsRef.current };
    setSimuliveData(bundle);
    const updatedSlides = { items: slides, enableCertificate, scheduledAt, geoFence, simulive: bundle };
    await supabase.from('classroom_sessions').update({ slides: updatedSlides }).eq('room_code', roomCode);
    alert(audioDataUrl ? '✅ Simulive lecture saved!' : '⚠️ Audio exceeded 15-min cloud cap; slide & laser timings saved.');
  };
    const startSimulivePlayback = () => {
    if (!simuliveData || playingSimulive) return;
    setPlayingSimulive(true);
    if (simuliveData.audioDataUrl) {
      const audio = new Audio(simuliveData.audioDataUrl);
      replayAudioRef.current = audio;
      audio.play().catch(() => {});
      audio.onended = () => setPlayingSimulive(false);
    }
    simuliveData.events.forEach((ev) => {
      setTimeout(() => {
        if (ev.type === 'slide') setActiveSlide(ev.slide);
        else if (ev.type === 'laser') setLaserPos(ev.laser);
        else if (ev.type === 'strokes') (ev.blank ? setBlankStrokes(ev.strokes) : setSlideStrokes(ev.strokes));
        else if (ev.type === 'blank') setBlankBoard(ev.blankBoard);
        else if (ev.type === 'quiz') { setQuizOpen(ev.quizOpen); if (typeof ev.quizRevealed === 'boolean') setQuizRevealed(ev.quizRevealed); }
      }, ev.t);
    });
  };

  const downloadOfflineReplayHtml = () => {
    const payload = JSON.stringify({ title: session?.title || 'Lecture', slides, simulive: simuliveData });
    const html =
      `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<title>${session?.title || 'Salam Replay'}</title><style>body{background:#090d16;color:#fff;font-family:sans-serif;padding:16px;max-width:720px;margin:auto}img{max-width:100%;border-radius:12px}button{padding:10px 16px;border-radius:10px;border:0;background:#10b981;font-weight:bold;margin:4px}</style></head><body>` +
      `<h2>🎓 ${session?.title || 'Recorded Lecture'}</h2><p>Offline Self-Contained Replay (Zero Data Needed)</p>` +
      `<div id="player"></div><script>const D=${payload};let i=0;const el=document.getElementById('player');` +
      `function show(n){i=Math.max(0,Math.min(D.slides.length-1,n));const s=D.slides[i];el.innerHTML='<h3>Slide '+(i+1)+'/'+D.slides.length+': '+s.title+'</h3>'+(s.image?'<img src="'+s.image+'"/>':'')+'<ul>'+(s.bullets||[]).map(b=>'<li>'+b+'</li>').join('')+'</ul><button onclick="show(i-1)">Prev</button><button onclick="show(i+1)">Next</button>';}` +
      `if(D.simulive&&D.simulive.audioDataUrl){const a=document.createElement('audio');a.controls=true;a.src=D.simulive.audioDataUrl;document.body.insertBefore(a,el);}` +
      `show(0);</script></body></html>`;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${roomCode}_Offline_Replay.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const createPeerConnection = (remoteId: string) => {
    if (pcsRef.current[remoteId]) return pcsRef.current[remoteId];
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => pc.addTrack(track, streamRef.current!));
    }
    pc.onicecandidate = (e) => {
      if (e.candidate) channelRef.current?.send({ type: 'broadcast', event: 'rtc', payload: { to: remoteId, from: myPeerIdRef.current, candidate: e.candidate } });
    };
    pc.ontrack = (e) => {
      if (remoteAudioRef.current && e.streams[0]) {
        remoteAudioRef.current.srcObject = e.streams[0];
        remoteAudioRef.current.play().catch(() => {});
      }
    };
    pcsRef.current[remoteId] = pc;
    return pc;
  };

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
        Object.entries(pcsRef.current).forEach(async ([rid, pc]) => {
          stream.getTracks().forEach((tr) => pc.addTrack(tr, stream));
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          channelRef.current?.send({ type: 'broadcast', event: 'rtc', payload: { to: rid, from: myPeerIdRef.current, offer } });
        });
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
      if (!cancelled) { setTranslatedSlide(res); setTranslating(false); }
    });
    return () => { cancelled = true; };
  }, [translateLang, activeSlide, slides]);
    useEffect(() => {
    if (!joined || !roomCode || session?.is_live === false) return;
    const myId = myPeerIdRef.current;
    const ch = supabase.channel(`room:${roomCode}`, { config: { presence: { key: myId } } });

    ch.on('presence', { event: 'sync' }, () => {
      const state = ch.presenceState();
      const list: PeerInfo[] = Object.values(state).flat().map((p: any) => ({
        id: p.id || '',
        name: p.name || 'Guest',
        role: p.role || 'student',
        handRaised: !!p.handRaised,
        geoNote: p.geoNote,
        status: p.status || 'PRESENT',
        joinedAt: p.joinedAt,
      }));
      setPeers(list);
      setAttendanceMap((prev) => {
        const next = { ...prev };
        const mins = Math.max(1, Math.round((Date.now() - joinTimeMsRef.current) / 60000));
        list.forEach((p) => {
          next[p.name] = {
            name: p.name,
            role: p.role === 'teacher' ? 'Instructor' : 'Student',
            joinedAt: prev[p.name]?.joinedAt || p.joinedAt || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            durationMin: mins,
            geoNote: p.geoNote,
            status: p.status || 'PRESENT',
          };
        });
        return next;
      });
    });

    ch.on('broadcast', { event: 'rtc' }, async ({ payload }) => {
      if (payload.to !== myId) return;
      const pc = createPeerConnection(payload.from);
      if (payload.offer) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
        const ans = await pc.createAnswer();
        await pc.setLocalDescription(ans);
        ch.send({ type: 'broadcast', event: 'rtc', payload: { to: payload.from, from: myId, answer: ans } });
      } else if (payload.answer) {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
      } else if (payload.candidate) {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate)).catch(() => {});
      }
    });

    ch.on('broadcast', { event: 'sync' }, async ({ payload }) => {
      if (typeof payload.slide === 'number') { setActiveSlide(payload.slide); setSlideStrokes([]); setSelectedOpt(null); setQuizRevealed(false); setQuizVotes({}); }
      if (typeof payload.focusLocked === 'boolean') setFocusLocked(payload.focusLocked);
      if (typeof payload.quizOpen === 'boolean') setQuizOpen(payload.quizOpen);
      if (typeof payload.quizRevealed === 'boolean') setQuizRevealed(payload.quizRevealed);
      if (typeof payload.quizVote === 'number' && payload.voterId) setQuizVotes((v) => ({ ...v, [payload.voterId]: payload.quizVote }));
      if (typeof payload.blankBoard === 'boolean') setBlankBoard(payload.blankBoard);
      if (payload.laser !== undefined) setLaserPos(payload.laser);
      if (Array.isArray(payload.slideStrokes)) setSlideStrokes(payload.slideStrokes);
      if (Array.isArray(payload.blankStrokes)) setBlankStrokes(payload.blankStrokes);
      if (payload.confused) setConfusedCount((c) => c + 1);
      if (payload.qa) setQaList((prev) => [...prev, payload.qa]);
      if (payload.spotlightId !== undefined) setSpotlightId(payload.spotlightId);
      if (payload.requestOfferFrom && isHost) {
        const pc = createPeerConnection(payload.requestOfferFrom);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        ch.send({ type: 'broadcast', event: 'rtc', payload: { to: payload.requestOfferFrom, from: myId, offer } });
      }
    }).subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const geoRes = myGeoResult || { status: 'PRESENT' as const, note: 'Online Verified' };
        await ch.track({ id: myId, name: userName, role: isHost ? 'teacher' : 'student', handRaised, geoNote: geoRes.note, status: geoRes.status, joinedAt: nowStr });
        if (!isHost) {
          setTimeout(() => ch.send({ type: 'broadcast', event: 'sync', payload: { requestOfferFrom: myId } }), Math.floor(Math.random() * 2200));
        }
        if (autoRecordParam && isHost && !recordingSimulive) startSimuliveRecording();
      }
    });

    channelRef.current = ch;
    const hb = setInterval(() => {
      const geoRes = myGeoResult || { status: 'PRESENT' as const, note: 'Online Verified' };
      ch.track({ id: myId, name: userName, role: isHost ? 'teacher' : 'student', handRaised, geoNote: geoRes.note, status: geoRes.status });
    }, 12000);

    return () => {
      clearInterval(hb);
      Object.values(pcsRef.current).forEach((pc) => pc.close());
      pcsRef.current = {};
      streamRef.current?.getTracks().forEach((t) => t.stop());
      supabase.removeChannel(ch);
    };
  }, [joined, roomCode, session?.is_live]);

  const handleJoinClick = async () => {
    if (!userName.trim()) return;
    if (!isHost && geoFence?.enabled) {
      const coords: GeoPoint | null = await requestCurrentCoords(10000);
      const evalRes = evaluateGeoAttendance({ lat: geoFence.lat, lng: geoFence.lng }, coords, geoFence.radiusM);
      setMyGeoResult(evalRes);
    } else {
      setMyGeoResult({ status: 'PRESENT', note: geoFence?.enabled ? 'Instructor Podium (0m)' : 'Online Verified' });
    }
    joinTimeMsRef.current = Date.now();
    setJoined(true);
  };
    const broadcast = (payload: Record<string, any>) => channelRef.current?.send({ type: 'broadcast', event: 'sync', payload });

  const changeSlide = async (next: number) => {
    if (!isHost && focusLocked) return;
    const clamped = Math.max(0, Math.min(slides.length - 1, next));
    setActiveSlide(clamped);
    setSlideStrokes([]);
    setSelectedOpt(null);
    setQuizRevealed(false);
    setQuizVotes({});
    logSimuliveEvent({ type: 'slide', slide: clamped });
    broadcast({ slide: clamped, slideStrokes: [], quizOpen: false, quizRevealed: false });
    if (isHost) await supabase.from('classroom_sessions').update({ active_slide: clamped }).eq('room_code', roomCode);
  };

  const activeStrokes = blankBoard ? blankStrokes : slideStrokes;
  const setActiveStrokes = (next: Stroke[]) => (blankBoard ? setBlankStrokes(next) : setSlideStrokes(next));

  const getRelPoint = (e: React.TouchEvent | React.MouseEvent) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    const pt = 'touches' in e ? e.touches[0] : e;
    const x = Math.max(0, Math.min(1, (pt.clientX - rect.left) / rect.width));
    const rawY = (pt.clientY - rect.top) / rect.height;
    const y = boardMode === 'laser' && 'touches' in e ? Math.max(0, Math.min(1, rawY - 0.14)) : Math.max(0, Math.min(1, rawY));
    return { x, y };
  };

  const onBoardStart = (e: React.TouchEvent | React.MouseEvent) => {
    if (boardMode === 'scroll') return;
    const p = getRelPoint(e);
    if (boardMode === 'laser') { setLaserPos(p); logSimuliveEvent({ type: 'laser', laser: p }); broadcast({ laser: p }); }
    else if (boardMode === 'draw') setActiveStrokes([...activeStrokes, { points: [p], color: penColor }]);
  };

  const onBoardMove = (e: React.TouchEvent | React.MouseEvent) => {
    if (boardMode === 'scroll') return;
    const p = getRelPoint(e);
    if (boardMode === 'laser') {
      setLaserPos(p);
      if (Date.now() - lastLaserSentRef.current > 150) {
        lastLaserSentRef.current = Date.now();
        logSimuliveEvent({ type: 'laser', laser: p });
        broadcast({ laser: p });
      }
    } else if (boardMode === 'draw' && activeStrokes.length > 0) {
      const copy = [...activeStrokes];
      copy[copy.length - 1] = { ...copy[copy.length - 1], points: [...copy[copy.length - 1].points, p] };
      setActiveStrokes(copy);
    }
  };

  const onBoardEnd = () => {
    if (boardMode === 'laser') { setLaserPos(null); logSimuliveEvent({ type: 'laser', laser: null }); broadcast({ laser: null }); }
    else if (boardMode === 'draw') {
      logSimuliveEvent({ type: 'strokes', blank: blankBoard, strokes: activeStrokes });
      broadcast(blankBoard ? { blankStrokes } : { slideStrokes });
    }
  };

  const endClassSession = async () => {
    if (recordingSimulive) await stopAndSaveSimulive();
    if (isHost) await supabase.from('classroom_sessions').update({ is_live: false }).eq('room_code', roomCode);
    setSession((s: any) => (s ? { ...s, is_live: false } : s));
  };

  const permanentlyWipeLink = async () => {
    await supabase.from('classroom_sessions').delete().eq('room_code', roomCode);
    await supabase.from('classroom_sessions').update({ title: '[ARCHIVED]', slides: null, is_live: false }).eq('room_code', roomCode);
    router.push('/classroom/admin');
  };

  const shareInvite = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const msg = buildInviteShareText({ title: session?.title || 'Live Class', roomCode, scheduledAt: scheduledAt || undefined, origin });
    const waHost = ['https:', '', 'wa.me', ''].join('/');
    window.open(`${waHost}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const slide: ParsedSlide = slides[activeSlide] || { title: session?.title || 'Live Session', bullets: [] };
  const slideImages = slide.images?.length ? slide.images : slide.image ? [slide.image] : [];
  const teacherName = isHost ? userName || 'Lead Instructor' : 'Course Instructor';
  const attendanceRecords = Object.values(attendanceMap);
  const totalVotes = Object.keys(quizVotes).length;
  const canSpeak = isHost || spotlightId === myPeerIdRef.current;

  if (!joined) {
    if (session && session.is_live === false && !isHost) {
      return (
        <div className="min-h-screen bg-slate-950 text-white p-6 flex flex-col justify-center items-center text-center max-w-md mx-auto space-y-4">
          <span className="text-4xl">🔒</span>
          <h1 className="text-lg font-extrabold text-rose-400">Session Closed by Instructor</h1>
          <p className="text-xs text-slate-400">Room <b>{roomCode}</b> has ended and is no longer accepting participants.</p>
          <button onClick={() => router.push('/')} className="px-5 py-2.5 rounded-xl bg-slate-800 text-xs font-bold text-white">Return Home</button>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-950 text-white p-5 flex flex-col justify-center max-w-md mx-auto space-y-4">
        <span className="text-xs font-bold text-amber-400">SALAM CLASSROOM • {roomCode}</span>
        <h1 className="text-xl font-extrabold">{session?.title || 'Joining Live Classroom...'}</h1>
        {expiredReason && <div className="p-3 rounded-xl bg-rose-950 border border-rose-500/40 text-xs text-rose-200">{expiredReason}</div>}
        {geoFence?.enabled && !isHost && (
          <div className="p-3 rounded-xl bg-amber-950/60 border border-amber-500/40 text-xs text-amber-200">
            📍 <b>Campus GPS Attendance Active:</b> Allow Location access when joining (must be within <b>300m</b> of instructor to be marked PRESENT).
          </div>
        )}
        <input value={userName} onChange={(e) => setUserName(e.target.value)} placeholder="Enter Your Full Name (for Attendance & Certificate)" className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-3 text-sm" />
        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" checked={audioOnly} onChange={(e) => setAudioOnly(e.target.checked)} />
          📶 3G Data-Saver Audio Mode (&lt;15 KB/sec • Supports 50 Students)
        </label>
        <button onClick={handleJoinClick} className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-extrabold text-sm">
          {session?.is_live === false ? 'Open Host Archive & Downloads' : 'Join Live Session'}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white p-2 pb-44 max-w-5xl mx-auto space-y-2.5">
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <div className="sticky top-0 z-30 space-y-2 bg-slate-950/95 backdrop-blur pb-2 pt-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-900 px-3 py-2 rounded-xl border border-slate-800">
          <span className="text-xs font-bold text-amber-400">{roomCode} • {activeSlide + 1}/{Math.max(1, slides.length)} • 👥 {peers.length}/50</span>
          <div className="flex flex-wrap items-center gap-1">
            <button onClick={shareInvite} className="px-2 py-1 rounded-lg bg-slate-800 text-sky-300 text-xs font-bold">📲 Invite</button>
            {canSpeak && (
              <button onClick={() => toggleMedia(camOn, !micMuted)} className={`px-2 py-1 rounded-lg text-xs font-bold ${micMuted ? 'bg-slate-800' : 'bg-emerald-600'}`}>{micMuted ? '🔇' : '🎙️'}</button>
            )}
            {isHost && (
              <button onClick={() => toggleMedia(!camOn, micMuted)} className={`px-2 py-1 rounded-lg text-xs font-bold ${camOn ? 'bg-sky-500 text-slate-950' : 'bg-slate-800'}`}>📷</button>
            )}
            <button onClick={() => setHandRaised(!handRaised)} className={`px-2 py-1 rounded-lg text-xs font-bold ${handRaised ? 'bg-amber-500 text-slate-950' : 'bg-slate-800'}`}>✋</button>
            {isHost && (
              <button onClick={() => { const fl = !focusLocked; setFocusLocked(fl); broadcast({ focusLocked: fl }); }} className={`px-2 py-1 rounded-lg text-xs font-bold ${focusLocked ? 'bg-amber-500 text-slate-950' : 'bg-slate-800'}`}>
                {focusLocked ? '🔒' : '🔓'}
              </button>
            )}
            {isHost && session?.is_live !== false && <button onClick={endClassSession} className="px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-600">End Class</button>}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-1.5 bg-slate-900 p-2 rounded-xl border border-slate-800 text-xs">
          <div className="flex items-center gap-1">
            <button onClick={() => setBoardMode('scroll')} className={`px-2.5 py-1 rounded-lg font-bold ${boardMode === 'scroll' ? 'bg-emerald-600' : 'bg-slate-800'}`}>↕ Scroll</button>
            <button onClick={() => setBoardMode('laser')} className={`px-2.5 py-1 rounded-lg font-bold ${boardMode === 'laser' ? 'bg-rose-600' : 'bg-slate-800'}`}>🔦 Laser</button>
            <button onClick={() => setBoardMode('draw')} className={`px-2.5 py-1 rounded-lg font-bold ${boardMode === 'draw' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800'}`}>✏️ Draw</button>
            {boardMode === 'draw' && (
              <div className="flex items-center gap-1 pl-1">
                {['#ef4444', '#2563eb', '#111827', '#16a34a'].map((c) => (
                  <button key={c} onClick={() => setPenColor(c)} style={{ backgroundColor: c }} className={`w-4 h-4 rounded-full border ${penColor === c ? 'border-white scale-110' : 'border-slate-500'}`} />
                ))}
              </div>
            )}
            {activeStrokes.length > 0 && (
              <button onClick={() => { setActiveStrokes([]); broadcast(blankBoard ? { blankStrokes: [] } : { slideStrokes: [] }); }} className="px-2 py-1 rounded-lg bg-rose-900/80 text-rose-200 font-bold">Clear</button>
            )}
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => { const nb = !blankBoard; setBlankBoard(nb); logSimuliveEvent({ type: 'blank', blankBoard: nb }); broadcast({ blankBoard: nb }); }} className={`px-2.5 py-1 rounded-lg font-bold ${blankBoard ? 'bg-sky-500 text-slate-950' : 'bg-slate-800'}`}>
              {blankBoard ? '📑 Slide' : '⬜ Board'}
            </button>
            {slide.quiz && (
              <button onClick={() => { const nq = !quizOpen; setQuizOpen(nq); logSimuliveEvent({ type: 'quiz', quizOpen: nq }); broadcast({ quizOpen: nq }); }} className={`px-2.5 py-1 rounded-lg font-bold ${quizOpen ? 'bg-purple-600' : 'bg-slate-800'}`}>
                🎯 {quizOpen ? 'Close' : 'Quiz'}
              </button>
            )}
          </div>
        </div>
      </div>

      {myGeoResult && geoFence?.enabled && !isHost && (
        <div className={`px-3 py-2 rounded-xl text-xs font-bold border ${myGeoResult.status === 'PRESENT' ? 'bg-emerald-950/70 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/70 border-rose-500/40 text-rose-300'}`}>
          📍 Campus GPS Status: {myGeoResult.status} — {myGeoResult.note}
        </div>
      )}

      {isHost && session?.is_live !== false && (
        <div className="flex items-center justify-between bg-purple-950/60 border border-purple-500/40 px-3 py-2 rounded-xl text-xs">
          <span className="font-bold text-purple-200">🎬 Simulive Studio {confusedCount > 0 ? `• 😕 ${confusedCount} need clarity` : ''}</span>
          {recordingSimulive ? (
            <button onClick={stopAndSaveSimulive} className="px-3 py-1 rounded-lg bg-rose-600 font-extrabold animate-pulse">⏹️ Stop &amp; Save Replay</button>
          ) : (
            <button onClick={startSimuliveRecording} className="px-3 py-1 rounded-lg bg-purple-600 font-bold">⏺️ Record Lecture</button>
          )}
        </div>
      )}

      {simuliveData && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-sky-950/70 border border-sky-500/40 px-3 py-2 rounded-xl text-xs">
          <span className="font-bold text-sky-200">▶️ Recorded Simulive ({simuliveData.durationSec}s)</span>
          <div className="flex gap-1.5">
            <button onClick={startSimulivePlayback} disabled={playingSimulive} className="px-3 py-1 rounded-lg bg-emerald-500 text-slate-950 font-extrabold">{playingSimulive ? 'Playing...' : '▶️ Play Class'}</button>
            <button onClick={downloadOfflineReplayHtml} className="px-3 py-1 rounded-lg bg-slate-800 text-amber-300 font-bold">📥 Save Offline (.html)</button>
          </div>
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5 space-y-2">
        <div className="relative bg-slate-950 border border-slate-800 rounded-lg overflow-hidden h-20 flex items-center justify-center">
          <video ref={localVideoRef} autoPlay muted playsInline className={`w-full h-full object-cover ${camOn ? '' : 'hidden'}`} />
          {!camOn && <span className="text-xs text-slate-300 font-bold">{isHost ? '👨‍🏫' : '🎓'} {userName} ({myGeoResult?.note || 'Connected'})</span>}
          <span className="absolute bottom-1 left-1.5 px-2 py-0.5 rounded bg-black/70 text-[10px] font-bold text-amber-300">{isHost ? '👨‍🏫 INSTRUCTOR' : '🎓 STUDENT'} {micMuted ? '🔇' : '🎙️'}</span>
        </div>
        {peers.filter((p) => p.id !== myPeerIdRef.current).length > 0 && (
          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
            {peers.filter((p) => p.id !== myPeerIdRef.current).map((p) => (
              <div key={p.id} className="flex items-center gap-1 bg-slate-950 border border-slate-800 px-2 py-1 rounded-lg text-[11px]">
                <span className={p.status === 'ABSENT' ? 'text-rose-400' : 'text-emerald-300'}>●</span>
                <span className="font-semibold text-white">{p.name}</span>
                {p.handRaised && <span>✋</span>}
                {isHost && p.role !== 'teacher' && (
                  <button
                    onClick={() => { const nextSpot = spotlightId === p.id ? null : p.id; setSpotlightId(nextSpot); broadcast({ spotlightId: nextSpot }); }}
                    className={`ml-1 px-1.5 py-0.5 rounded text-[10px] font-bold ${spotlightId === p.id ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-sky-300'}`}
                  >
                    {spotlightId === p.id ? '🎙️ Live' : 'Call'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {session?.is_live === false && (
        <div className="bg-emerald-950/70 border border-emerald-500/40 rounded-2xl p-4 space-y-2">
          <p className="text-xs font-bold text-emerald-300">✅ Session Ended — Official Records &amp; Link Control</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => downloadStudyPackDoc({ title: session.title, roomCode, teacherName, slides })} className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 text-xs font-bold">📘 Study Pack (.doc)</button>
            <button onClick={() => downloadAttendanceRegisterDoc({ title: session.title, roomCode, teacherName, records: attendanceRecords, geoRequired: !!geoFence?.enabled })} className="px-3 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold">📋 Attendance ({attendanceRecords.length}) (.doc)</button>
            {enableCertificate && (myGeoResult?.status !== 'ABSENT' || isHost) && (
              <button onClick={() => downloadCertificateDoc({ studentName: userName, title: session.title, roomCode, teacherName })} className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-bold">🎓 Certificate (.png)</button>
            )}
            <button onClick={downloadOfflineReplayHtml} className="px-3 py-2 rounded-xl bg-sky-500 text-slate-950 text-xs font-bold">📥 Offline Replay (.html)</button>
            {isHost && <button onClick={permanentlyWipeLink} className="px-3 py-2 rounded-xl bg-rose-700 text-white text-xs font-bold">🗑️ Permanently Wipe Link</button>}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5 bg-slate-900 px-3 py-2 rounded-xl border border-slate-800 text-xs">
        <span className="text-slate-400 font-semibold">🌐 Translate:</span>
        <div className="flex items-center gap-1">
          {([{ id: 'off', label: 'Off' }, { id: 'fr', label: 'FR' }, { id: 'ar', label: 'عربي AR' }, { id: 'en', label: 'EN' }] as const).map((opt) => (
            <button key={opt.id} type="button" onClick={() => setTranslateLang(opt.id)} className={`px-2.5 py-1 rounded-lg font-bold ${translateLang === opt.id ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-200'}`}>{opt.label}</button>
          ))}
        </div>
      </div>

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
          blankBoard ? 'bg-white text-slate-900 border-slate-300 p-4 min-h-[340px]' : slide.isExactVisual ? 'bg-slate-900 text-white border-slate-800 p-1.5' : 'bg-slate-900 text-white border-slate-800 p-4 pb-20 min-h-[320px]'
        }`}
      >
        {blankBoard ? (
          <div className="min-h-[300px]"><span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Lecturer Scratchpad Whiteboard (Tap ✏️ Draw above to write)</span></div>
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
              <ul className="space-y-2 text-sm text-slate-200 list-disc pl-5">{slide.bullets.map((b, idx) => <li key={idx}>{b}</li>)}</ul>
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
                      <ul className={`space-y-1.5 text-slate-100 list-disc ${translateLang === 'ar' ? 'pr-5 text-base leading-loose' : 'pl-5 text-sm'}`}>{translatedSlide.bullets.map((tb, idx) => <li key={idx}>{tb}</li>)}</ul>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        )}

        {boardMode === 'laser' && (
          <div className="h-16 flex items-center justify-center text-[11px] text-rose-300/75 font-medium border-t border-dashed border-rose-500/30 mt-2">
            👆 Thumb rest zone — laser floats above your fingertip
          </div>
        )}

        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          {activeStrokes.map((st, i) => (
            <polyline key={i} fill="none" stroke={st.color} strokeWidth="0.7" strokeLinecap="round" strokeLinejoin="round" points={st.points.map((p) => `${p.x * 100},${p.y * 100}`).join(' ')} />
          ))}
        </svg>

        {laserPos && <div style={{ left: `${laserPos.x * 100}%`, top: `${laserPos.y * 100}%` }} className="absolute -translate-x-1/2 -translate-y-1/2 w-4 h-4 rounded-full bg-rose-500 shadow-[0_0_16px_4px_rgba(244,63,94,0.95)] pointer-events-none" />}
      </div>

      {quizOpen && slide.quiz && (
        <div className="bg-purple-950/60 border border-purple-500/40 rounded-2xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-300">🎯 Live Slide Check ({totalVotes} voted)</span>
            <button onClick={() => setQuizOpen(false)} className="text-xs text-slate-300 underline">Close ✕</button>
          </div>
          <p className="text-sm font-bold">{slide.quiz.question}</p>
          <div className="space-y-1.5">
            {slide.quiz.options.map((opt, idx) => {
              const isCorrect = quizRevealed && idx === slide.quiz!.correctIndex;
              const optCount = Object.values(quizVotes).filter((v) => v === idx).length;
              const pct = totalVotes > 0 ? Math.round((optCount / totalVotes) * 100) : 0;
              return (
                <button
                  key={idx}
                  onClick={() => { setSelectedOpt(idx); setQuizVotes((v) => ({ ...v, [myPeerIdRef.current]: idx })); broadcast({ quizVote: idx, voterId: myPeerIdRef.current }); }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs border ${isCorrect ? 'bg-emerald-600 border-emerald-300 font-bold' : selectedOpt === idx ? 'bg-purple-700 border-purple-300' : 'bg-slate-900 border-slate-700'}`}
                >
                  <span>{String.fromCharCode(65 + idx)}. {opt}</span>
                  {(isHost || quizRevealed) && totalVotes > 0 && <span className="font-extrabold text-amber-300">{pct}%</span>}
                </button>
              );
            })}
          </div>
          {isHost && <button onClick={() => { setQuizRevealed(true); logSimuliveEvent({ type: 'quiz', quizOpen: true, quizRevealed: true }); broadcast({ quizRevealed: true }); }} className="mt-1 px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">Reveal Answer</button>}
        </div>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-3 space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <span className="font-bold text-slate-300">💬 Seminar Q&amp;A ({qaList.length})</span>
          {!isHost && <button onClick={() => broadcast({ confused: true })} className="px-2.5 py-1 rounded-lg bg-amber-500/20 text-amber-300 font-bold">😕 Need Clarification</button>}
        </div>
        <div className="flex gap-1.5">
          <input value={qaInput} onChange={(e) => setQaInput(e.target.value)} placeholder="Ask a question..." className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs" />
          <button onClick={() => { if (!qaInput.trim()) return; const item = { id: String(Date.now()), author: userName, text: qaInput.trim() }; setQaList([...qaList, item]); broadcast({ qa: item }); setQaInput(''); }} className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold">Send</button>
        </div>
        {qaList.map((q) => (
          <div key={q.id} className="bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-800"><b className="text-amber-300">{q.author}:</b> {q.text}</div>
        ))}
      </div>

      <div className="flex items-center justify-between gap-3 mb-24">
        <button disabled={activeSlide === 0 || (!isHost && focusLocked)} onClick={() => changeSlide(activeSlide - 1)} className="flex-1 py-2.5 rounded-xl bg-slate-800 disabled:opacity-40 text-xs font-bold">◄ Prev Slide</button>
        <button disabled={activeSlide >= slides.length - 1 || (!isHost && focusLocked)} onClick={() => changeSlide(activeSlide + 1)} className="flex-1 py-2.5 rounded-xl bg-emerald-500 text-slate-950 disabled:opacity-40 text-xs font-bold">Next Slide ►</button>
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
