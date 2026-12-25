'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export type SlideQuiz = { question: string; options: string[]; answer: number };
export type Slide = { heading: string; body: string; translated?: string; quiz?: SlideQuiz };

export default function ClassroomAdminPage() {
  const router = useRouter();
  const [hostPhone, setHostPhone] = useState('');
  const [title, setTitle] = useState('');
  const [mode, setMode] = useState('seminar');
  const [rawText, setRawText] = useState('');
  const [slides, setSlides] = useState<Slide[]>([]);
  const [roomCode, setRoomCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const raw = localStorage.getItem('gce_user');
    const user = raw ? JSON.parse(raw) : null;
    if (!user || user.role !== 'admin') {
      router.replace('/dashboard');
      return;
    }
    setHostPhone(user.phone_number || 'admin');
  }, [router]);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    if (!title) setTitle(file.name.replace(/\.[^/.]+$/, ''));
  };

  const buildSlides = async () => {
    if (!rawText.trim()) return;
    setBusy(true);
    const res = await fetch('/api/classroom/structure', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, rawText, subjectMode: mode }),
    });
    const data = await res.json();
    if (data.slides) {
      const normalized: Slide[] = data.slides.map((s: Record<string, unknown>) => ({
        heading: (s.heading as string) || (s.title as string) || 'Slide',
        body: (s.body as string) || (Array.isArray(s.bullets) ? s.bullets.join('\n• ') : ''),
        quiz: s.quiz as SlideQuiz | undefined,
      }));
      setSlides(normalized);
    }
    setBusy(false);
  };
    const updateQuiz = (idx: number, qText: string, optIdx?: number, optVal?: string, ans?: number) => {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== idx || !s.quiz) return s;
        const nextOpts = [...s.quiz.options];
        if (typeof optIdx === 'number' && typeof optVal === 'string') nextOpts[optIdx] = optVal;
        return {
          ...s,
          quiz: {
            question: qText,
            options: nextOpts,
            answer: typeof ans === 'number' ? ans : s.quiz.answer,
          },
        };
      })
    );
  };

  const launchRoom = async () => {
    if (slides.length === 0) return;
    setBusy(true);
    const code = 'SALAM-' + Math.floor(1000 + Math.random() * 9000);
    const { error } = await supabase.from('classroom_sessions').insert({
      room_code: code,
      host_phone: hostPhone,
      title: title || 'Live Seminar',
      subject_mode: mode,
      slides,
      active_slide: 0,
      is_live: true,
    });
    setBusy(false);
    if (!error) setRoomCode(code);
  };

  const cleanupOldRooms = async () => {
    if (!confirm('Delete all ended test rooms from database?')) return;
    await supabase.from('classroom_sessions').delete().eq('is_live', false);
    alert('Ended rooms deleted.');
  };

  const inviteLink =
    typeof window !== 'undefined' && roomCode
      ? `${window.location.origin}/classroom?room=${roomCode}`
      : '';

  return (
    <main className="min-h-screen bg-slate-950 text-white p-4 pb-24 max-w-xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <h1 className="text-lg font-bold text-emerald-400">🧪 Classroom Studio (Admin)</h1>
        <div className="flex gap-3 items-center">
          <button onClick={cleanupOldRooms} className="text-xs text-rose-400 underline">
            Clean Ended
          </button>
          <button onClick={() => router.push('/dashboard')} className="text-xs text-slate-400 underline">
            ← Dashboard
          </button>
        </div>
      </div>

      <div className="space-y-3 bg-slate-900 p-4 rounded-xl border border-slate-800">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Lecture / Seminar Title"
          className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm"
        />
        <select
          value={mode}
          onChange={(e) => setMode(e.target.value)}
          className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm"
        >
          <option value="seminar">Postgraduate / Technical Seminar</option>
          <option value="language">Language &amp; Bilingual Class</option>
          <option value="gce">GCE Paper 2 / Structured Lesson</option>
        </select>

        <label className="block text-xs text-amber-300 bg-slate-950 p-2.5 rounded-lg border border-dashed border-slate-700">
          📄 Upload .txt / .md Notes (or paste below):
          <input type="file" accept=".txt,.md" onChange={handleFile} className="mt-1 block w-full text-xs" />
        </label>

        <textarea
          rows={5}
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
          placeholder="Paste notes here (leave a blank line between sections to split into slides)..."
          className="w-full p-2.5 rounded-lg bg-slate-950 border border-slate-700 text-sm"
        />

        <button
          onClick={buildSlides}
          disabled={busy || !rawText.trim()}
          className="w-full py-2.5 rounded-lg bg-amber-500 text-slate-950 font-bold text-sm disabled:opacity-50"
        >
          {busy ? 'Structuring...' : '1. Format Into Interactive Slides + Quizzes'}
        </button>
      </div>

      {slides.length > 0 && (
        <div className="mt-4 space-y-3">
          <p className="text-xs text-emerald-400 font-semibold">✅ {slides.length} Slides Ready (Edit Quiz Below):</p>
          {slides.map((s, i) => (
            <div key={i} className="bg-slate-900 p-3 rounded-lg border border-slate-800 text-xs space-y-2">
              <div className="font-bold text-amber-300">Slide {i + 1}: {s.heading}</div>
              <p className="text-slate-300 whitespace-pre-line">{s.body}</p>
              {s.quiz && (
                <div className="bg-slate-950 p-2.5 rounded border border-slate-800 space-y-1.5">
                  <div className="flex justify-between items-center text-[11px] text-cyan-300 font-semibold">
                    <span>🎯 Pop-Up Quiz (Tap letter to set answer)</span>
                    <button
                      onClick={() => setSlides((p) => p.map((x, idx) => (idx === i ? { ...x, quiz: undefined } : x)))}
                      className="text-rose-400"
                    >
                      Remove
                    </button>
                  </div>
                  <input
                    value={s.quiz.question}
                    onChange={(e) => updateQuiz(i, e.target.value)}
                    className="w-full p-1.5 rounded bg-slate-900 border border-slate-700 text-xs"
                  />
                  {s.quiz.options.map((opt, oi) => (
                    <div key={oi} className="flex gap-1.5 items-center">
                      <button
                        type="button"
                        onClick={() => updateQuiz(i, s.quiz!.question, undefined, undefined, oi)}
                        className={`px-2 py-1 rounded font-bold ${
                          s.quiz!.answer === oi ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                        }`}
                      >
                        {['A', 'B', 'C', 'D'][oi]}
                      </button>
                      <input
                        value={opt}
                        onChange={(e) => updateQuiz(i, s.quiz!.question, oi, e.target.value)}
                        className="flex-1 p-1 rounded bg-slate-900 border border-slate-700 text-xs"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
          <button
            onClick={launchRoom}
            disabled={busy}
            className="w-full py-3 rounded-xl bg-emerald-500 text-slate-950 font-bold text-sm mt-2"
          >
            2. Generate Private Invite Room
          </button>
        </div>
      )}

      {roomCode && (
        <div className="mt-4 p-4 rounded-xl bg-emerald-950/60 border border-emerald-500 space-y-2">
          <p className="text-xs font-bold text-emerald-300">🎉 Invite-Only Room Active: {roomCode}</p>
          <input readOnly value={inviteLink} className="w-full p-2 text-xs bg-slate-950 rounded border border-slate-700" />
          <div className="flex gap-2">
            <button
              onClick={() => navigator.clipboard.writeText(inviteLink)}
              className="flex-1 py-2 rounded-lg bg-slate-800 text-xs font-semibold"
            >
              Copy Invite Link
            </button>
            <button
              onClick={() => router.push(`/classroom?room=${roomCode}`)}
              className="flex-1 py-2 rounded-lg bg-emerald-500 text-slate-950 text-xs font-bold"
            >
              Enter Live Room →
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
