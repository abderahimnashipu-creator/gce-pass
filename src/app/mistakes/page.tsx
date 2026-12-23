'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import AntiPiracyWrapper from '@/components/AntiPiracyWrapper';
import {
  getMistakes,
  removeMistake,
  removeSubjectMistakes,
  type MistakeItem,
} from '@/lib/mistakeBank';

export default function MistakeBankPage() {
  const [mistakes, setMistakes] = useState<MistakeItem[]>([]);
  const [selectedSubject, setSelectedSubject] = useState<string>('All');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [phoneNumber, setPhoneNumber] = useState<string>('');
  const [drillActive, setDrillActive] = useState<boolean>(false);
  const [secondsLeft, setSecondsLeft] = useState<number>(300);
  const [drillCompleted, setDrillCompleted] = useState<boolean>(false);

  useEffect(() => {
    try {
      const rawUser = localStorage.getItem('gce_user');
      if (rawUser) {
        const parsedUser = JSON.parse(rawUser);
        if (parsedUser?.phone_number) setPhoneNumber(String(parsedUser.phone_number));
      }
      setMistakes(getMistakes());
      const params = new URLSearchParams(window.location.search);
      if (params.get('drill') === '5min') {
        setDrillActive(true);
        setSecondsLeft(300);
      }
    } catch {
      try {
        localStorage.removeItem('gce_pass_mistake_bank_v1');
      } catch {}
      setMistakes([]);
    }
  }, []);

  useEffect(() => {
    if (!drillActive || drillCompleted) return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setDrillCompleted(true);
          try {
            const today = new Date().toISOString().slice(0, 10);
            const lastDay = localStorage.getItem('gce_last_study_day');
            const savedStreak = Number(localStorage.getItem('gce_study_streak') || '1');
            if (lastDay !== today) {
              const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
              const nextStreak = lastDay === yesterday ? savedStreak + 1 : 1;
              localStorage.setItem('gce_last_study_day', today);
              localStorage.setItem('gce_study_streak', String(nextStreak));
            }
          } catch {}
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [drillActive, drillCompleted]);
    const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const subjects = ['All', ...Array.from(new Set(mistakes.map((m) => String(m.subjectName || 'General'))))];

  const visibleMistakes =
    selectedSubject === 'All'
      ? mistakes
      : mistakes.filter((m) => String(m.subjectName || 'General') === selectedSubject);

  const handleSelectOption = (item: MistakeItem, choice: string) => {
    if (answers[item.id]) return;
    setAnswers((prev) => ({ ...prev, [item.id]: choice }));

    const correctOpt = String(item.static_correct_answer || '').trim().toUpperCase();
    if (choice === correctOpt) {
      setTimeout(() => {
        const updated = removeMistake(item.id);
        setMistakes(updated);
      }, 1400);
    }
  };

  const handleRemoveOne = (id: string) => {
    setMistakes(removeMistake(id));
  };

  const handleRemoveSubject = () => {
    if (selectedSubject === 'All') return;
    const updated = removeSubjectMistakes(selectedSubject);
    setMistakes(updated);
    setSelectedSubject('All');
  };

  return (
    <SubscriptionGuard>
      <AntiPiracyWrapper phoneNumber={phoneNumber}>
        <div className="min-h-screen bg-slate-950 text-slate-100 pb-28">
          <header className="bg-slate-900 border-b border-slate-800 px-4 py-4">
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
              <div>
                <h1 className="text-lg font-bold text-amber-400">My Mistake Bank</h1>
                <p className="text-xs text-slate-400">
                  {mistakes.length} saved {mistakes.length === 1 ? 'question' : 'questions'} • Works offline
                </p>
              </div>
              <div className="flex items-center gap-2">
                {!drillActive && mistakes.length > 0 && (
                  <button
                    onClick={() => { setDrillActive(true); setDrillCompleted(false); setSecondsLeft(300); }}
                    className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-extrabold shadow"
                  >
                    ⚡ Start 5-Min Drill
                  </button>
                )}
                <Link
                  href="/dashboard"
                  className="px-3 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-xs font-medium text-slate-200"
                >
                  ← Dashboard
                </Link>
              </div>
            </div>
          </header>
                    <main className="max-w-3xl mx-auto px-4 pt-4 space-y-4">
            {drillActive && !drillCompleted && (
              <div className="sticky top-2 z-20 flex items-center justify-between rounded-xl border border-amber-400/50 bg-slate-900/95 px-4 py-2.5 shadow-lg backdrop-blur">
                <span className="text-xs font-bold text-amber-300">⚡ Daily 5-Min Drill in Progress</span>
                <span className="rounded-lg bg-amber-400 px-2.5 py-1 font-mono text-xs font-extrabold text-slate-950">
                  {formatClock(secondsLeft)}
                </span>
              </div>
            )}

            {drillCompleted && (
              <div className="rounded-xl border border-emerald-400/60 bg-emerald-950/90 p-3.5 shadow-lg space-y-1">
                <p className="text-sm font-extrabold text-emerald-300">
                  🎉 Congratulations! You completed your 5 mins daily and earned your streak for today!
                </p>
                <p className="text-xs text-emerald-100/90">
                  Your daily streak is locked in 🔥 — feel free to keep practicing as many questions as you want.
                </p>
              </div>
            )}

            {subjects.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                {subjects.map((subj) => {
                  const count =
                    subj === 'All'
                      ? mistakes.length
                      : mistakes.filter((m) => m.subjectName === subj).length;
                  const active = selectedSubject === subj;
                  return (
                    <button
                      key={subj}
                      onClick={() => setSelectedSubject(subj)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                        active
                          ? 'bg-amber-500 text-slate-950 border-amber-400'
                          : 'bg-slate-900 text-slate-300 border-slate-700'
                      }`}
                    >
                      {subj} ({count})
                    </button>
                  );
                })}
                {selectedSubject !== 'All' && (
                  <button
                    onClick={handleRemoveSubject}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold bg-rose-950 text-rose-300 border border-rose-800"
                  >
                    Remove Subject
                  </button>
                )}
              </div>
            )}

            {visibleMistakes.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-slate-200">No saved mistakes yet!</p>
                <p className="text-xs text-slate-400">
                  Any question you miss in Paper 1 practice, Study Group, or Class Exams appears here automatically.
                </p>
              </div>
            ) : (
              visibleMistakes.map((item, idx) => {
                const picked = answers[item.id];
                const correctOpt = String(item.static_correct_answer || '').trim().toUpperCase();
                const isCorrect = picked === correctOpt;
                return (
                  <div
                    key={item.id}
                    className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                        {item.subjectName}
                      </span>
                      <button
                        onClick={() => handleRemoveOne(item.id)}
                        aria-label="Remove question"
                        className="text-slate-400 hover:text-rose-400 text-sm font-bold px-1.5"
                      >
                        ×
                      </button>
                    </div>

                    <p className="text-sm text-slate-100 whitespace-pre-line">
                      <span className="font-bold text-amber-400 mr-1.5">Q{idx + 1}.</span>
                      {item.question_text}
                    </p>

                    {item.diagram_url && (
                      <img
                        src={item.diagram_url}
                        alt="Question diagram"
                        className="max-h-56 rounded-lg border border-slate-700 bg-white p-1"
                      />
                    )}

                    <div className="grid grid-cols-1 gap-2">
                      {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                        const text = item.options?.[letter];
                        if (!text) return null;
                        let style = 'bg-slate-800 border-slate-700 text-slate-200';
                        if (picked) {
                          if (letter === correctOpt) {
                            style = 'bg-emerald-950 border-emerald-500 text-emerald-200';
                          } else if (letter === picked) {
                            style = 'bg-rose-950 border-rose-500 text-rose-200';
                          }
                        }
                        return (
                          <button
                            key={letter}
                            onClick={() => handleSelectOption(item, letter)}
                            className={`w-full text-left px-3 py-2.5 rounded-lg border text-xs ${style}`}
                          >
                            <span className="font-bold mr-2">{letter}.</span>
                            {text}
                          </button>
                        );
                      })}
                    </div>

                    {picked && (
                      <div className="text-xs rounded-lg p-2.5 bg-slate-800 border border-slate-700 text-slate-300">
                        <span className="font-bold text-emerald-400">
                          {isCorrect ? 'Mastered! Clearing...' : `Answer: ${correctOpt} — `}
                        </span>
                        {!isCorrect && (item.static_explanation || 'Review this concept carefully.')}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </main>
        </div>
      </AntiPiracyWrapper>
    </SubscriptionGuard>
  );
}
