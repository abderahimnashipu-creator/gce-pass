'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { ParsedSlide, parsePdfAsExactSlides, parsePptxFile } from '@/lib/pptxParser';

const DRAFT_KEY = 'salam_classroom_admin_draft_v1';

const cleanFileNameTitle = (name: string) =>
  name
    .replace(/\.(docx?|pptx?|pdf)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export default function ClassroomAdminPage() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [subjectMode, setSubjectMode] = useState<'academic' | 'language'>('academic');
  const [targetLang, setTargetLang] = useState('French');
  const [enableCertificate, setEnableCertificate] = useState(true);
  const [slides, setSlides] = useState<ParsedSlide[]>([]);
  const [parsingStatus, setParsingStatus] = useState('');
  const [launching, setLaunching] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [recentSessions, setRecentSessions] = useState<any[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const d = JSON.parse(saved);
        if (d.title) setTitle(cleanFileNameTitle(d.title));
        if (d.subjectMode) setSubjectMode(d.subjectMode);
        if (d.targetLang) setTargetLang(d.targetLang);
        if (typeof d.enableCertificate === 'boolean') setEnableCertificate(d.enableCertificate);
        if (Array.isArray(d.slides)) setSlides(d.slides);
      }
    } catch {}
    loadSessions();
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ title, subjectMode, targetLang, enableCertificate, slides })
      );
    } catch {}
  }, [title, subjectMode, targetLang, enableCertificate, slides]);
    const loadSessions = async () => {
    const { data } = await supabase
      .from('classroom_sessions')
      .select('id, room_code, title, is_live, created_at')
      .order('created_at', { ascending: false })
      .limit(8);
    if (data) setRecentSessions(data);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg('');
    try {
      let parsed: ParsedSlide[] = [];
      if (file.name.toLowerCase().endsWith('.pdf')) {
        setParsingStatus('Rendering exact slides...');
        parsed = await parsePdfAsExactSlides(file, (done, total) =>
          setParsingStatus(`Compressing slide ${done} of ${total}...`)
        );
      } else {
        setParsingStatus('Extracting slides & diagrams...');
        parsed = await parsePptxFile(file);
      }
      setSlides(parsed);
      if (!title.trim()) {
        setTitle(cleanFileNameTitle(file.name));
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to read presentation file.');
    } finally {
      setParsingStatus('');
      e.target.value = '';
    }
  };

  const launchRoom = async () => {
    const cleanTitle = cleanFileNameTitle(title);
    if (!cleanTitle) return setErrorMsg('Enter a session title first.');
    setLaunching(true);
    setErrorMsg('');
    try {
      const code = 'SALAM-' + Math.floor(1000 + Math.random() * 9000);
      const rawUser = JSON.parse(localStorage.getItem('gce_user') || '{}');
      const hostPhone = String(rawUser.phone || '237676814422').replace(/\D/g, '').slice(-9);
      const payloadSlides = {
        items: slides.length
          ? slides
          : [{ title: cleanTitle, bullets: ['Welcome to the live interactive session.'] }],
        enableCertificate,
      };
      const safeSlides = JSON.parse(
        JSON.stringify(payloadSlides).replace(/\\u0000/g, '').replace(/[\uD800-\uDFFF]/g, '')
      );
      const { error } = await supabase.from('classroom_sessions').insert({
        room_code: code,
        host_phone: hostPhone,
        title: cleanTitle,
        subject_mode: subjectMode,
        target_lang: targetLang,
        slides: safeSlides,
        active_slide: 0,
        focus_locked: false,
        is_live: true,
      });
      if (error) throw error;
      router.push(`/classroom?code=${code}&host=1`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not launch room.');
      setLaunching(false);
    }
  };

  const cleanEndedSessions = async () => {
    await supabase.from('classroom_sessions').delete().eq('is_live', false);
    loadSessions();
  };
    return (
    <div className="min-h-screen bg-slate-950 text-white p-4 pb-36 max-w-2xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => router.push('/dashboard')} className="text-xs text-slate-400 underline">
          ← Dashboard
        </button>
        <span className="text-xs font-bold text-amber-400">SALAM CLASSROOM STUDIO</span>
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
        <label className="block text-xs text-slate-300 font-semibold">Session / Seminar Title</label>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. MSc Defense Seminar or Arabic/French Class"
          className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-sm"
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSubjectMode('academic')}
            className={`py-2 rounded-xl text-xs font-bold border ${
              subjectMode === 'academic' ? 'bg-emerald-600 border-emerald-400' : 'bg-slate-950 border-slate-800'
            }`}
          >
            🎓 Academic / Seminar
          </button>
          <button
            type="button"
            onClick={() => setSubjectMode('language')}
            className={`py-2 rounded-xl text-xs font-bold border ${
              subjectMode === 'language' ? 'bg-emerald-600 border-emerald-400' : 'bg-slate-950 border-slate-800'
            }`}
          >
            🌍 Language Lab
          </button>
        </div>

        {subjectMode === 'language' && (
          <div className="grid grid-cols-3 gap-2 pt-1">
            {(['French', 'Arabic (عربي)', 'English'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => setTargetLang(lang)}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  targetLang === lang
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-950 border-slate-800 text-slate-300'
                }`}
              >
                {lang}
              </button>
            ))}
          </div>
        )}

        <div className="bg-slate-950 border border-dashed border-slate-700 rounded-xl p-3 space-y-2">
          <p className="text-xs font-semibold text-amber-300">
            Upload Presentation (.pdf for Exact Original Layouts OR .pptx for Editable Notes)
          </p>
          <input
            type="file"
            accept=".pptx,.pdf"
            onChange={handleFileUpload}
            className="block w-full text-xs text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-amber-500 file:text-slate-950 file:font-bold"
          />
          {parsingStatus && <p className="text-xs text-emerald-400 animate-pulse">{parsingStatus}</p>}
          {slides.length > 0 && (
            <div className="flex items-center justify-between text-xs text-emerald-300 pt-1">
              <span>✅ {slides.length} slides ready (auto-saved)</span>
              <button
                type="button"
                onClick={() => {
                  setSlides([]);
                  setTitle('');
                  localStorage.removeItem(DRAFT_KEY);
                }}
                className="text-rose-400 underline"
              >
                Clear Draft
              </button>
            </div>
          )}
        </div>
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300">
              ✍️ Type / Edit Lesson Notes ({slides.length || 1} Slide{slides.length === 1 ? '' : 's'})
            </span>
            <button
              type="button"
              onClick={() => setSlides([...slides, { title: `Slide ${slides.length + 1}`, bullets: [''] }])}
              className="px-2 py-1 rounded bg-slate-800 text-[11px] font-bold text-emerald-300"
            >
              + Add Slide
            </button>
          </div>
          {(slides.length ? slides : [{ title: title || 'Slide 1', bullets: [''] }]).slice(0, 6).map((sl, idx) => (
            <div key={idx} className="bg-slate-900 p-2.5 rounded-lg space-y-1.5 border border-slate-800">
              <input
                value={sl.title}
                onChange={(e) => {
                  const base = slides.length ? [...slides] : [{ title: title || 'Slide 1', bullets: [''] }];
                  base[idx] = { ...base[idx], title: e.target.value };
                  setSlides(base);
                }}
                placeholder={`Slide ${idx + 1} Heading`}
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs font-bold text-amber-300"
              />
              <textarea
                rows={2}
                value={(sl.bullets || []).join('\n')}
                onChange={(e) => {
                  const base = slides.length ? [...slides] : [{ title: title || 'Slide 1', bullets: [''] }];
                  base[idx] = { ...base[idx], bullets: e.target.value.split('\n').filter((l) => l.trim()) };
                  setSlides(base);
                }}
                placeholder="Type lesson notes or bullet points (one per line)..."
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
              />
            </div>
          ))}
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-200 pt-1">
          <input
            type="checkbox"
            checked={enableCertificate}
            onChange={(e) => setEnableCertificate(e.target.checked)}
            className="rounded"
          />
          🎓 Issue Institutional Attendance Certificate (.png) at End
        </label>

        {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}

        <button
          type="button"
          disabled={launching}
          onClick={launchRoom}
          className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-sm"
        >
          {launching ? 'Launching Live Room...' : '🚀 Launch Live Classroom'}
        </button>
      </div>

      <div className="mt-5 mb-16 bg-slate-900 border border-slate-800 rounded-2xl p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-bold text-slate-300">Room History ({recentSessions.length})</span>
          <button
            type="button"
            onClick={cleanEndedSessions}
            className="px-2.5 py-1 rounded-lg bg-rose-950 border border-rose-500/40 text-xs text-rose-300 font-bold"
          >
            🧹 Clean Ended
          </button>
        </div>
        {recentSessions.length === 0 ? (
          <p className="text-xs text-slate-500">No active or recent rooms in database.</p>
        ) : (
          <div className="space-y-2">
            {recentSessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-xs bg-slate-950 p-2.5 rounded-xl">
                <div>
                  <p className="font-bold text-white">{s.title}</p>
                  <p className="text-slate-400">{s.room_code}</p>
                </div>
                <button
                  onClick={() => router.push(`/classroom?code=${s.room_code}&host=1`)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-amber-300 font-bold"
                >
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
