'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  compressBlobToSharpWebP,
  ParsedSlide,
  parseDocxFile,
  parsePdfAsExactSlides,
  parsePptxFile,
  parseSpreadsheetFile,
} from '@/lib/pptxParser';
import { buildInviteShareText } from '@/lib/simuliveEngine';
import { requestCurrentCoords } from '@/lib/geoAttendance';

const DRAFT_KEY = 'salam_classroom_admin_draft_v2';
const makeRoomCode = () => 'SALAM-' + Math.floor(1000 + Math.random() * 9000);

const cleanFileNameTitle = (name: string) =>
  name
    .replace(/\.(docx?|pptx?|pdf|xlsx|csv)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export default function ClassroomAdminPage() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState(makeRoomCode);
  const [title, setTitle] = useState('');
  const [subjectMode, setSubjectMode] = useState<'academic' | 'language'>('academic');
  const [targetLang, setTargetLang] = useState('French');
  const [enableCertificate, setEnableCertificate] = useState(true);
  const [requireGeoAttendance, setRequireGeoAttendance] = useState(false);
  const [scheduledAt, setScheduledAt] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [uploadedFileName, setUploadedFileName] = useState('');
  const [slides, setSlides] = useState<ParsedSlide[]>([]);
  const [parsingStatus, setParsingStatus] = useState('');
  const [launching, setLaunching] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [recentSessions, setRecentSessions] = useState<any[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const d = JSON.parse(saved);
        if (d.roomCode) setRoomCode(d.roomCode);
        if (d.title) setTitle(cleanFileNameTitle(d.title));
        if (d.subjectMode) setSubjectMode(d.subjectMode);
        if (d.targetLang) setTargetLang(d.targetLang);
        if (typeof d.enableCertificate === 'boolean') setEnableCertificate(d.enableCertificate);
        if (typeof d.requireGeoAttendance === 'boolean') setRequireGeoAttendance(d.requireGeoAttendance);
        if (d.scheduledAt) setScheduledAt(d.scheduledAt);
        if (d.uploadedFileName) setUploadedFileName(d.uploadedFileName);
        if (Array.isArray(d.slides)) setSlides(d.slides);
      }
    } catch {}
    loadSessions();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          roomCode,
          title,
          subjectMode,
          targetLang,
          enableCertificate,
          requireGeoAttendance,
          scheduledAt,
          uploadedFileName,
          slides,
        })
      );
    } catch {}
  }, [roomCode, title, subjectMode, targetLang, enableCertificate, requireGeoAttendance, scheduledAt, uploadedFileName, slides]);
    const loadSessions = async () => {
    setRefreshing(true);
    try {
      const { data } = await supabase
        .from('classroom_sessions')
        .select('id, room_code, title, is_live, created_at')
        .neq('title', '[ARCHIVED]')
        .order('created_at', { ascending: false })
        .limit(10);
      if (data) setRecentSessions(data);
      setLastSyncedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    } finally {
      setRefreshing(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    const lower = file.name.toLowerCase();
    try {
      let parsed: ParsedSlide[] = [];
      if (lower.endsWith('.pdf')) {
        setParsingStatus('Rendering exact PDF slides...');
        parsed = await parsePdfAsExactSlides(file, (done, total) =>
          setParsingStatus(`Compressing slide ${done} of ${total}...`)
        );
      } else if (lower.endsWith('.docx')) {
        setParsingStatus('Reading Word document...');
        parsed = await parseDocxFile(file);
      } else if (lower.endsWith('.xlsx') || lower.endsWith('.csv')) {
        setParsingStatus('Reading spreadsheet rows...');
        parsed = await parseSpreadsheetFile(file);
      } else {
        setParsingStatus('Extracting PowerPoint slides...');
        parsed = await parsePptxFile(file);
      }
      setSlides(parsed.slice(0, 40));
      setUploadedFileName(file.name);
      if (!title.trim()) setTitle(cleanFileNameTitle(file.name));
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to read file.');
    } finally {
      setParsingStatus('');
      e.target.value = '';
    }
  };

  const handleSlideImageUpload = async (idx: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const webp = await compressBlobToSharpWebP(file, 1400, 0.82);
    if (webp) {
      const base = slides.length ? [...slides] : [{ title: title || 'Slide 1', bullets: [] }];
      const existing = base[idx]?.images || (base[idx]?.image ? [base[idx].image!] : []);
      const nextImgs = [...existing, webp];
      base[idx] = { ...base[idx], image: nextImgs[0], images: nextImgs };
      setSlides(base);
    }
    e.target.value = '';
  };

  const copyInviteLink = async () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const msg = buildInviteShareText({ title: title || 'Salam Live Seminar', roomCode, scheduledAt, origin });
    await navigator.clipboard?.writeText(msg);
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2500);
  };

  const shareWhatsAppInvite = () => {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const msg = buildInviteShareText({ title: title || 'Salam Live Seminar', roomCode, scheduledAt, origin });
    const waHost = ['https:', '', 'wa.me', ''].join('/');
    window.open(`${waHost}?text=${encodeURIComponent(msg)}`, '_blank');
  };

  const cleanEndedSessions = async () => {
    setCleaning(true);
    try {
      const { data: deleted } = await supabase.from('classroom_sessions').delete().eq('is_live', false).select('id');
      if (!deleted || deleted.length === 0) {
        await supabase.from('classroom_sessions').update({ title: '[ARCHIVED]', slides: null }).eq('is_live', false);
      }
      await loadSessions();
    } finally {
      setCleaning(false);
    }
  };
    const launchRoom = async (recordSimuliveMode = false) => {
    const cleanTitle = cleanFileNameTitle(title);
    if (!cleanTitle) return setErrorMsg('Enter a session title first.');
    setLaunching(true);
    setErrorMsg('');
    try {
      let teacherGeo = null;
      if (requireGeoAttendance) {
        teacherGeo = await requestCurrentCoords(10000);
        if (!teacherGeo) {
          setLaunching(false);
          return setErrorMsg('GPS permission denied or unavailable. Turn on Location or uncheck Campus GPS Attendance.');
        }
      }

      const rawUser = JSON.parse(localStorage.getItem('gce_user') || '{}');
      const hostPhone = String(rawUser.phone || '237676814422').replace(/\D/g, '').slice(-9);
      const payloadSlides = {
        items: slides.length ? slides.slice(0, 40) : [{ title: cleanTitle, bullets: ['Welcome to the live interactive session.'] }],
        enableCertificate,
        scheduledAt: scheduledAt || null,
        geoFence: requireGeoAttendance && teacherGeo ? { enabled: true, lat: teacherGeo.lat, lng: teacherGeo.lng, radiusM: 300 } : null,
      };
      const safeSlides = JSON.parse(JSON.stringify(payloadSlides).replace(/\\u0000/g, '').replace(/[\uD800-\uDFFF]/g, ''));
      const { error } = await supabase.from('classroom_sessions').upsert(
        {
          room_code: roomCode,
          host_phone: hostPhone,
          title: cleanTitle,
          subject_mode: subjectMode,
          target_lang: targetLang,
          slides: safeSlides,
          active_slide: 0,
          focus_locked: false,
          is_live: true,
        },
        { onConflict: 'room_code' }
      );
      if (error) throw error;
      const nextCode = makeRoomCode();
      setRoomCode(nextCode);
      router.push(`/classroom?code=${roomCode}&host=1${recordSimuliveMode ? '&record=1' : ''}`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not launch room.');
      setLaunching(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 pb-44 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => router.push('/dashboard')} className="text-xs text-slate-400 underline">← Dashboard</button>
        <span className="text-xs font-bold text-amber-400">SALAM CLASSROOM STUDIO (UP TO 50 STUDENTS)</span>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <div className="bg-slate-950 border border-amber-500/40 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-amber-300">🔑 Private Invite Code: {roomCode}</span>
            <button type="button" onClick={() => setRoomCode(makeRoomCode())} className="text-[11px] text-sky-300 underline">🔄 New Code</button>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={copyInviteLink} className="flex-1 py-1.5 rounded-lg bg-slate-800 text-xs font-bold text-white">
              {copiedInvite ? '✅ Copied Invite!' : '📋 Copy Invite Link'}
            </button>
            <button type="button" onClick={shareWhatsAppInvite} className="flex-1 py-1.5 rounded-lg bg-emerald-600 text-xs font-bold text-white">
              📲 WhatsApp Invite
            </button>
          </div>
        </div>

        <label className="block text-xs text-slate-300 font-semibold">Session / Seminar Title</label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. MSc Defense Seminar or Arabic/French Class"
          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm"
        />

        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setSubjectMode('academic')} className={`py-2 rounded-xl text-xs font-bold border ${subjectMode === 'academic' ? 'bg-emerald-600 border-emerald-400' : 'bg-slate-950 border-slate-800'}`}>
            🎓 Academic / Seminar
          </button>
          <button type="button" onClick={() => setSubjectMode('language')} className={`py-2 rounded-xl text-xs font-bold border ${subjectMode === 'language' ? 'bg-emerald-600 border-emerald-400' : 'bg-slate-950 border-slate-800'}`}>
            🌍 Language Lab
          </button>
        </div>

        {subjectMode === 'language' && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            {(['French', 'Arabic (عربي)', 'English'] as const).map((lang) => (
              <button key={lang} type="button" onClick={() => setTargetLang(lang)} className={`py-2 rounded-xl text-xs font-bold border ${targetLang === lang ? 'bg-amber-500 text-slate-950 border-amber-300' : 'bg-slate-950 border-slate-800 text-slate-300'}`}>
                {lang}
              </button>
            ))}
          </div>
        )}
                <div className="bg-slate-950 border border-dashed border-slate-700 rounded-xl p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-300">Upload File (.pdf, .pptx, Word .docx, or Excel .xlsx/.csv — up to 40 slides)</p>
          <input type="file" accept=".pdf,.pptx,.docx,.xlsx,.csv" onChange={handleFileUpload} className="block w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-amber-500 file:text-slate-950 file:font-bold" />
          {parsingStatus && <p className="text-xs text-emerald-400 animate-pulse">{parsingStatus}</p>}
          {(uploadedFileName || slides.length > 0) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-900 px-2.5 py-2 rounded-lg border border-slate-800">
              <span className="text-emerald-300 font-semibold truncate max-w-[200px]">✅ {uploadedFileName || `${slides.length} slides`}</span>
              <button type="button" onClick={() => { setSlides([]); setUploadedFileName(''); }} className="px-2 py-1 rounded bg-rose-950 text-rose-300 font-bold border border-rose-500/40">❌ Remove Upload</button>
            </div>
          )}
        </div>

        <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300">✍️ Slide Builder ({slides.length || 1} / 40 Slides)</span>
            {slides.length < 40 && (
              <button type="button" onClick={() => setSlides([...slides, { title: `Slide ${slides.length + 1}`, bullets: [] }])} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-[11px] font-bold text-slate-950">
                + Add Slide
              </button>
            )}
          </div>
          {(slides.length ? slides : [{ title: title || 'Slide 1', bullets: [] }]).slice(0, 40).map((sl, idx) => (
            <div key={idx} className="bg-slate-900 p-2.5 rounded-xl space-y-2 border border-slate-800">
              <div className="flex items-center gap-1.5">
                <input
                  value={sl.title}
                  onChange={(e) => {
                    const base = slides.length ? [...slides] : [{ title: title || 'Slide 1', bullets: [] }];
                    base[idx] = { ...base[idx], title: e.target.value };
                    setSlides(base);
                  }}
                  placeholder={`Slide ${idx + 1} Title`}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs font-bold text-amber-300"
                />
                {slides.length > 1 && (
                  <button type="button" onClick={() => setSlides(slides.filter((_, i) => i !== idx))} className="px-2 py-1.5 rounded-lg bg-rose-950 text-rose-300 text-xs font-bold">🗑️</button>
                )}
              </div>
              <textarea
                rows={2}
                value={(sl.bullets || []).join('\n')}
                onChange={(e) => {
                  const base = slides.length ? [...slides] : [{ title: title || 'Slide 1', bullets: [] }];
                  base[idx] = { ...base[idx], bullets: e.target.value.split('\n').filter((l) => l.trim()) };
                  setSlides(base);
                }}
                placeholder="Type notes (one bullet per line)..."
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
              />
              <div className="flex items-center justify-between text-[11px]">
                <label className="px-2.5 py-1 rounded-lg bg-slate-800 text-sky-300 font-bold cursor-pointer">
                  🖼️ Add Image
                  <input type="file" accept="image/*" onChange={(e) => handleSlideImageUpload(idx, e)} className="hidden" />
                </label>
                {sl.image && <span className="text-emerald-400">📎 Image attached</span>}
              </div>
            </div>
          ))}
        </div>

        <div className="bg-slate-950 border border-purple-500/30 rounded-xl p-3 space-y-2">
          <label className="block text-xs font-bold text-purple-300">🎬 Optional: Schedule Auto-Simulive Replay Date &amp; Time</label>
          <input
            type="datetime-local"
            value={scheduledAt}
            onChange={(e) => setScheduledAt(e.target.value)}
            className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white"
          />
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-200">
            <input type="checkbox" checked={enableCertificate} onChange={(e) => setEnableCertificate(e.target.checked)} className="rounded" />
            🎓 Issue Institutional Attendance Certificate (.png) at End
          </label>
          <label className="flex items-center gap-2 text-xs text-amber-200">
            <input type="checkbox" checked={requireGeoAttendance} onChange={(e) => setRequireGeoAttendance(e.target.checked)} className="rounded" />
            📍 Require Campus GPS Attendance (Students &gt;300m away marked ABSENT)
          </label>
        </div>

        {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button type="button" disabled={launching} onClick={() => launchRoom(false)} className="py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs">
            {launching ? 'Launching...' : '🚀 Launch Live Classroom'}
          </button>
          <button type="button" disabled={launching} onClick={() => launchRoom(true)} className="py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-extrabold text-xs">
            {launching ? 'Preparing...' : '⏺️ Record Simulive Lecture'}
          </button>
        </div>
      </div>

      <div className="mt-5 mb-20 bg-slate-900 border border-slate-800 rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <span className="text-xs font-bold text-slate-300">Room History ({recentSessions.length})</span>
            {lastSyncedAt && <p className="text-[10px] text-slate-500">Synced {lastSyncedAt}</p>}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" disabled={refreshing} onClick={loadSessions} className="px-2.5 py-1 rounded-lg bg-slate-800 active:scale-95 text-xs text-sky-300 font-bold">
              {refreshing ? '⏳ Syncing...' : '🔄 Refresh'}
            </button>
            <button type="button" disabled={cleaning} onClick={cleanEndedSessions} className="px-2.5 py-1 rounded-lg bg-rose-950 border border-rose-500/40 active:scale-95 text-xs text-rose-300 font-bold">
              {cleaning ? 'Cleaning...' : '🧹 Clean Ended'}
            </button>
          </div>
        </div>
        {recentSessions.length === 0 ? (
          <p className="text-xs text-slate-500">No active or recent rooms.</p>
        ) : (
          <div className="space-y-2">
            {recentSessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-xs bg-slate-950 p-2.5 rounded-xl border border-slate-800">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-extrabold ${s.is_live ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}>
                      {s.is_live ? '🟢 LIVE' : '⚫ ENDED'}
                    </span>
                    <p className="font-bold text-white">{s.title}</p>
                  </div>
                  <p className="text-slate-400 mt-0.5">{s.room_code}</p>
                </div>
                <button onClick={() => router.push(`/classroom?code=${s.room_code}&host=1`)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-amber-300 font-bold">
                  {s.is_live ? 'Rejoin' : 'Open'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
