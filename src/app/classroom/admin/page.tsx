'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { parsePptxFile, ParsedSlide } from '@/lib/pptxParser';

interface EditableSlide extends ParsedSlide {
  enableCertificate?: boolean;
}

export default function ClassroomAdminPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [title, setTitle] = useState('');
  const [subjectMode, setSubjectMode] = useState('general');
  const [targetLang, setTargetLang] = useState('en');
  const [rawNotes, setRawNotes] = useState('');
  const [slides, setSlides] = useState<EditableSlide[]>([]);
  const [enableCert, setEnableCert] = useState(true);
  const [loading, setLoading] = useState(false);
  const [pptStatus, setPptStatus] = useState('');
  const [cleaning, setCleaning] = useState(false);
  const [createdCode, setCreatedCode] = useState('');

  useEffect(() => {
    const saved = localStorage.getItem('gce_user');
    if (!saved) { router.push('/login'); return; }
    const u = JSON.parse(saved);
    if (u.role !== 'admin') { router.push('/dashboard'); return; }
    setPhone(u.phone || '');
  }, [router]);

  const handlePptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setPptStatus('Extracting slides & optimizing images...');
    try {
      const parsed = await parsePptxFile(file);
      if (!parsed.length) {
        setPptStatus('No readable slides found in .pptx');
      } else {
        setSlides(parsed);
        if (!title.trim()) setTitle(file.name.replace(/\.pptx$/i, ''));
        const imgCount = parsed.filter((s) => s.image).length;
        setPptStatus(`Loaded ${parsed.length} slides (${imgCount} with images)`);
      }
    } catch {
      setPptStatus('Could not read .pptx file. Try another deck.');
    }
    setLoading(false);
  };

  const handleBuildFromNotes = async () => {
    if (!rawNotes.trim()) return;
    setLoading(true);
    try {
      const res = await fetch('/api/classroom/structure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: rawNotes, title, subjectMode, targetLang }),
      });
      const data = await res.json();
      if (Array.isArray(data.slides)) setSlides(data.slides);
    } catch {}
    setLoading(false);
  };
    const handleCleanEnded = async () => {
    setCleaning(true);
    await supabase.from('classroom_sessions').delete().eq('is_live', false);
    setCleaning(false);
    alert('Ended rooms cleaned.');
  };

  const handleLaunchRoom = async () => {
    if (!slides.length) return;
    setLoading(true);
    const roomCode = `SALAM-${Math.floor(1000 + Math.random() * 9000)}`;
    const taggedSlides = slides.map((s, idx) => (idx === 0 ? { ...s, enableCertificate: enableCert } : s));
    const { error } = await supabase.from('classroom_sessions').insert({
      room_code: roomCode,
      host_phone: phone,
      title: title.trim() || 'Live Seminar Session',
      subject_mode: subjectMode,
      target_lang: targetLang,
      slides: taggedSlides,
      active_slide: 0,
      focus_locked: true,
      is_live: true,
    });
    setLoading(false);
    if (!error) setCreatedCode(roomCode);
    else alert('Could not launch room: ' + error.message);
  };

  const updateQuizField = (idx: number, field: 'question' | 'answer', val: string | number) => {
    setSlides((prev) =>
      prev.map((s, i) => (i === idx && s.quiz ? { ...s, quiz: { ...s.quiz, [field]: val } } : s))
    );
  };

  const updateOption = (sIdx: number, oIdx: number, val: string) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== sIdx || !s.quiz) return s;
        const nextOpts = [...s.quiz.options];
        nextOpts[oIdx] = val;
        return { ...s, quiz: { ...s.quiz, options: nextOpts } };
      })
    );
  };

  const removeSlideImage = (idx: number) => {
    setSlides((prev) => prev.map((s, i) => (i === idx ? { ...s, image: undefined } : s)));
  };
    const inviteUrl = typeof window !== 'undefined' && createdCode ? `${window.location.origin}/classroom?room=${createdCode}` : '';

  return (
    <div className="min-h-screen bg-slate-950 text-white p-4 pb-40 max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold">Salam Classroom Studio</span>
          <h1 className="text-xl font-bold">Prepare Live Session</h1>
        </div>
        <button onClick={handleCleanEnded} disabled={cleaning} className="text-xs px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-300">
          {cleaning ? 'Cleaning...' : '🧹 Clean Ended'}
        </button>
      </div>

      {createdCode && (
        <div className="p-4 rounded-xl bg-emerald-950/70 border border-emerald-500/40 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs text-emerald-300 font-semibold">ROOM READY</span>
            <span className="font-mono font-bold text-emerald-400">{createdCode}</span>
          </div>
          <p className="text-xs text-slate-300 break-all">{inviteUrl}</p>
          <div className="flex gap-2">
            <button onClick={() => navigator.clipboard?.writeText(inviteUrl)} className="flex-1 py-2 rounded-lg bg-slate-800 text-xs font-semibold">📋 Copy Invite Link</button>
            <button onClick={() => router.push(`/classroom?room=${createdCode}`)} className="flex-1 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">Enter as Teacher ▶</button>
          </div>
        </div>
      )}

      <div className="space-y-3 bg-slate-900/80 p-4 rounded-xl border border-slate-800">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Session Title (e.g. Corporate Finance Seminar)" className="w-full px-3 py-2.5 rounded-lg bg-slate-950 border border-slate-800 text-sm" />
        <div className="grid grid-cols-2 gap-2">
          <select value={subjectMode} onChange={(e) => setSubjectMode(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs">
            <option value="general">General / University</option>
            <option value="language">Language Seminar (EN/FR)</option>
            <option value="executive">Executive / Advisory</option>
          </select>
          <select value={targetLang} onChange={(e) => setTargetLang(e.target.value)} className="px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs">
            <option value="en">Primary: English</option>
            <option value="fr">Primary: Français</option>
          </select>
        </div>

        <label className="flex items-center justify-between p-3 rounded-lg bg-slate-950 border border-dashed border-amber-500/50 cursor-pointer">
          <div>
            <p className="text-xs font-semibold text-amber-300">📊 Upload PowerPoint (.pptx with images)</p>
            <p className="text-[11px] text-slate-400">{pptStatus || 'Extracts slide text, diagrams & quizzes on your phone ($0/mo)'}</p>
          </div>
          <span className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-xs font-bold">Choose File</span>
          <input type="file" accept=".pptx" onChange={handlePptUpload} className="hidden" />
        </label>

        <textarea value={rawNotes} onChange={(e) => setRawNotes(e.target.value)} rows={4} placeholder="Or paste lecture notes / outline here..." className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-800 text-xs" />

        <div className="flex items-center justify-between pt-1">
          <label className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={enableCert} onChange={(e) => setEnableCert(e.target.checked)} className="accent-emerald-500" />
            🎓 Issue Attendance Certificate at End
          </label>
          <button onClick={handleBuildFromNotes} disabled={loading || !rawNotes.trim()} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-semibold disabled:opacity-40">
            {loading ? 'Working...' : 'Build Slides from Notes'}
          </button>
        </div>
      </div>

      {slides.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-200">Preview & Edit ({slides.length} Slides)</h2>
            <button onClick={handleLaunchRoom} disabled={loading} className="px-4 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold">
              🚀 Launch Live Room
            </button>
          </div>

          {slides.map((s, idx) => (
            <div key={idx} className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-400">Slide {idx + 1}: {s.title}</span>
                {s.image && <button onClick={() => removeSlideImage(idx)} className="text-[11px] text-rose-400">Remove Image</button>}
              </div>
              {s.image && <img src={s.image} alt={s.title} className="w-full max-h-40 object-contain rounded-lg bg-slate-950 border border-slate-800" />}
              <ul className="text-xs text-slate-300 list-disc pl-4 space-y-0.5">
                {s.points.map((pt, i) => <li key={i}>{pt}</li>)}
              </ul>
              {s.quiz && (
                <div className="pt-2 border-t border-slate-800 space-y-1.5">
                  <input value={s.quiz.question} onChange={(e) => updateQuizField(idx, 'question', e.target.value)} className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px]" />
                  {s.quiz.options.map((opt, oIdx) => (
                    <div key={oIdx} className="flex items-center gap-1.5">
                      <input type="radio" checked={s.quiz!.answer === oIdx} onChange={() => updateQuizField(idx, 'answer', oIdx)} className="accent-emerald-500" />
                      <input value={opt} onChange={(e) => updateOption(idx, oIdx, e.target.value)} className="flex-1 px-2 py-1 rounded bg-slate-950 border border-slate-800 text-[11px]" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
