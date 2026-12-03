'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { savePaperOffline, loadPaperOffline } from '@/lib/offlineCache';
import { getMasteryStats, isMixedYearsUnlocked, MasteryStats } from '@/lib/masteryTracker';
import SubscriptionGuard from '@/components/SubscriptionGuard';
import AntiPiracyWrapper from '@/components/AntiPiracyWrapper';
import Paper1Simulator, { QuestionItem } from '@/components/Paper1Simulator';
import { ArrowLeft, Lock, Unlock, Shuffle, CheckCircle2, Circle, WifiOff, AlertTriangle } from 'lucide-react';

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export default function MixedPracticePage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [stats, setStats] = useState<MasteryStats>({
    aGradeSubjects: [],
    studyGroupWins: 0,
    studyGroupSessions: 0,
    lastActiveAt: 0,
    relockReason: null,
    consecutiveMixedFails: 0,
  });
  const [previewLock, setPreviewLock] = useState(false);

  const [eduTypes, setEduTypes] = useState<any[]>([]);
  const [levels, setLevels] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);

  const [eduId, setEduId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [selectedPaperIds, setSelectedPaperIds] = useState<string[]>([]);

  const [questions, setQuestions] = useState<QuestionItem[]>([]);
  const [activeTitle, setActiveTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [offlineNote, setOfflineNote] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
           useEffect(() => {
    const raw = localStorage.getItem('gce_user');
    if (!raw) { router.replace('/'); return; }
    setUser(JSON.parse(raw));
    setStats(getMasteryStats());

    const cachedEdu = localStorage.getItem('gce_cache_edu_types');
    if (cachedEdu) {
      try { setEduTypes(JSON.parse(cachedEdu)); } catch {}
    }
    supabase.from('education_types').select('*').order('name').then(({ data }) => {
      if (data) setEduTypes(data);
    });
  }, [router]);

  useEffect(() => {
    if (!eduId) return;
    setLevelId(''); setDeptId(''); setSubjectId(''); setSelectedPaperIds([]); setQuestions([]);
    const key = `gce_cache_levels_${eduId}`;
    const applyFilter = (list: any[]) => {
      const edu = eduTypes.find((e) => e.id === eduId);
      const isTech = edu?.name?.toLowerCase().includes('tech');
      const filtered = isTech
        ? list.filter((l) => l.name.toLowerCase().includes('inter'))
        : list.filter((l) => l.name.toLowerCase().includes('ordinary') || l.name.toLowerCase().includes('o-level'));
      setLevels(filtered);
      const first = filtered.find((l) => l.is_active) || filtered[0];
      if (first) setLevelId(first.id);
    };
    const cached = localStorage.getItem(key);
    if (cached) { try { applyFilter(JSON.parse(cached)); } catch {} }
    supabase.from('levels').select('*').eq('education_type_id', eduId).order('name').then(({ data }) => {
      if (data) applyFilter(data);
    });
  }, [eduId, eduTypes]);

  useEffect(() => {
    if (!levelId) return;
    setDeptId(''); setSubjectId(''); setSelectedPaperIds([]); setQuestions([]);
    const cached = localStorage.getItem(`gce_cache_depts_${levelId}`);
    if (cached) { try { setDepartments(JSON.parse(cached)); } catch {} }
    supabase.from('departments').select('*').eq('level_id', levelId).order('name').then(({ data }) => {
      if (data) setDepartments(data);
    });
  }, [levelId]);

  useEffect(() => {
    if (!deptId) return;
    setSubjectId(''); setSelectedPaperIds([]); setQuestions([]);
    const cached = localStorage.getItem(`gce_cache_subjects_${deptId}`);
    if (cached) { try { setSubjects(JSON.parse(cached)); } catch {} }
    supabase.from('subjects').select('*').eq('department_id', deptId).order('name').then(({ data }) => {
      if (data) setSubjects(data);
    });
  }, [deptId]);

  useEffect(() => {
    if (!subjectId) return;
    setSelectedPaperIds([]); setQuestions([]); setErrorMsg('');
    const cached = localStorage.getItem(`gce_cache_papers_${subjectId}`);
    if (cached) {
      try { setPapers(JSON.parse(cached).filter((p: any) => Number(p.paper_number) === 1)); } catch {}
    }
    supabase
      .from('papers')
      .select('*')
      .eq('subject_id', subjectId)
      .eq('paper_number', 1)
      .eq('is_published', true)
      .order('year', { ascending: false })
      .then(({ data }) => {
        if (data) setPapers(data);
      });
  }, [subjectId]);
    function togglePaperYear(paperId: string) {
    setSelectedPaperIds((prev) =>
      prev.includes(paperId) ? prev.filter((id) => id !== paperId) : [...prev, paperId]
    );
  }

  async function startMixedPractice() {
    if (!user || selectedPaperIds.length < 2) return;
    setLoading(true);
    setErrorMsg('');
    setOfflineNote('');
    const effectiveExpiry = user.role === 'admin' ? '2099-12-31T23:59:59Z' : user.subscription_expires_at;
    const chosenPapers = papers.filter((p) => selectedPaperIds.includes(p.id));
    const collected: QuestionItem[] = [];
    let usedOffline = false;
    let missingOfflineCount = 0;

    for (const p of chosenPapers) {
      try {
        const res = await fetch('/api/questions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user_id: user.id, paper_id: p.id }),
        });
        const result = await res.json();
        if (!res.ok || !Array.isArray(result.questions)) throw new Error('Offline or unavailable');
        await savePaperOffline(p.id, { paper: p, questions: result.questions }, user.id, effectiveExpiry);
        collected.push(...result.questions);
      } catch {
        const cached = await loadPaperOffline(p.id, user.id, effectiveExpiry);
        if (cached && Array.isArray(cached.questions) && cached.questions.length > 0) {
          usedOffline = true;
          collected.push(...cached.questions);
        } else {
          missingOfflineCount += 1;
        }
      }
    }

    if (collected.length === 0) {
      setErrorMsg('Could not load questions. If offline, open those years once while online first.');
      setLoading(false);
      return;
    }

    if (usedOffline) {
      setOfflineNote(
        missingOfflineCount > 0
          ? `Offline Mode: Mixing cached years on your phone (${missingOfflineCount} uncached year skipped).`
          : 'Offline Mode: Mixing encrypted cached questions from your phone.'
      );
    }

    const subj = subjects.find((s) => s.id === subjectId);
    const subjLabel = subj ? `${subj.code ? `${subj.code} - ` : ''}${subj.name}` : 'Mixed Practice';
    const yearsStr = chosenPapers.map((p) => p.year).sort((a, b) => b - a).join(', ');
    const mixedDeck = shuffleArray(collected)
      .slice(0, 50)
      .map((q, idx) => ({ ...q, question_number: idx + 1 }));

    setActiveTitle(`${subjLabel} (${yearsStr})`);
    setQuestions(mixedDeck);
    setLoading(false);
  }

  if (!user) return null;
  const unlocked = (user.role === 'admin' && !previewLock) || isMixedYearsUnlocked(stats);
  const milestone1Done = stats.aGradeSubjects.length >= 3;
  const milestone2Done = stats.studyGroupWins >= 1;
  const milestone3Done = stats.studyGroupSessions >= 2;
      return (
    <SubscriptionGuard>
      <AntiPiracyWrapper phoneNumber={user.phone_number}>
        <main className="min-h-screen bg-slate-950 text-white max-w-3xl mx-auto px-4 py-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => router.push('/dashboard')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 border border-slate-800 px-3 py-2 text-xs font-bold text-slate-200 hover:text-white"
            >
              <ArrowLeft className="w-4 h-4" /> Dashboard
            </button>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => setPreviewLock((v) => !v)}
                className="rounded-xl bg-amber-500/20 border border-amber-400/50 px-3 py-1.5 text-[11px] font-bold text-amber-300"
              >
                {previewLock ? 'Exit Lock Preview' : 'Preview Student Lock'}
              </button>
            )}
          </div>

          <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-2">
            <div className="flex items-center gap-2">
              <Shuffle className="w-5 h-5 text-purple-400" />
              <h1 className="text-lg font-extrabold text-white">Mixed Years Practice (50 Questions)</h1>
            </div>
            <p className="text-xs text-slate-300">
              Combine 2 or more years of Paper 1 questions into one shuffled 50-question challenge. Missed questions save automatically to your Mistake Bank.
            </p>
          </section>

          {!unlocked ? (
            <section className="rounded-2xl bg-slate-900 border border-amber-500/40 p-5 space-y-4">
              <div className="flex items-center gap-2 text-amber-300 font-extrabold text-sm">
                <Lock className="w-4 h-4" />
                <span>How to Unlock Mixed Years Practice</span>
              </div>

              {stats.relockReason === 'inactive' && (
                <div className="flex items-start gap-2 rounded-xl bg-amber-950/70 border border-amber-500/50 p-3 text-xs text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    <strong>Locked due to 7 days of inactivity:</strong> To stay sharp for the GCE, complete at least <strong>1 Timed Exam Mode paper</strong> or <strong>1 Study Group session</strong> to reactivate your access.
                  </span>
                </div>
              )}

              {stats.relockReason === 'low_grades' && (
                <div className="flex items-start gap-2 rounded-xl bg-rose-950/70 border border-rose-500/50 p-3 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                  <span>
                    <strong>Locked to help rebuild your foundation:</strong> You scored below Grade C twice in a row on Mixed Years Practice. Review your Mistake Bank and earn <strong>1 fresh Grade A</strong> in Timed Exam Mode to unlock again.
                  </span>
                </div>
              )}

              <p className="text-xs text-slate-300">
                Complete these 3 steps to unlock 50 mixed questions from 2 or more available years:
              </p>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 p-3">
                  <div className="flex items-center gap-2">
                    {milestone1Done ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <Circle className="w-4 h-4 text-slate-500 shrink-0" />}
                    <span><strong>Timed Exam Mode:</strong> Score an <strong>A grade</strong> in <strong>3 different subjects</strong></span>
                  </div>
                  <span className="font-bold text-emerald-400 shrink-0 ml-2">{Math.min(3, stats.aGradeSubjects.length)} / 3</span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 p-3">
                  <div className="flex items-center gap-2">
                    {milestone2Done ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <Circle className="w-4 h-4 text-slate-500 shrink-0" />}
                    <span><strong>Study Group Champion:</strong> Finish <strong>1st place</strong> in <strong>1 Study Group session</strong></span>
                  </div>
                  <span className="font-bold text-emerald-400 shrink-0 ml-2">{Math.min(1, stats.studyGroupWins)} / 1</span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-slate-950 border border-slate-800 p-3">
                  <div className="flex items-center gap-2">
                    {milestone3Done ? <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> : <Circle className="w-4 h-4 text-slate-500 shrink-0" />}
                    <span><strong>Study Group Attendance:</strong> Complete <strong>2 Study Group sessions</strong></span>
                  </div>
                  <span className="font-bold text-emerald-400 shrink-0 ml-2">{Math.min(2, stats.studyGroupSessions)} / 2</span>
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-emerald-400">
                <Unlock className="w-4 h-4" />
                <span>Unlocked — Select a subject and pick 2 or more years</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select value={eduId} onChange={(e) => setEduId(e.target.value)} className="rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white">
                  <option value="">🎓 Education Type</option>
                  {eduTypes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select>

                <select value={levelId} onChange={(e) => setLevelId(e.target.value)} disabled={!eduId} className="rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white disabled:opacity-40">
                  <option value="">📊 Level</option>
                  {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                </select>

                <select value={deptId} onChange={(e) => setDeptId(e.target.value)} disabled={!levelId} className="rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white disabled:opacity-40">
                  <option value="">🏛️ Department</option>
                  {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>

                <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} disabled={!deptId} className="rounded-xl bg-slate-800 border border-slate-700 p-3 text-sm text-white disabled:opacity-40">
                  <option value="">📚 Subject</option>
                  {subjects.map((s) => <option key={s.id} value={s.id}>{s.code ? `${s.code} - ` : ''}{s.name}</option>)}
                </select>
              </div>

              {subjectId && papers.length < 2 && (
                <p className="text-xs text-amber-300">
                  This subject currently has fewer than 2 Paper 1 years published. Please select another subject with 2 or more years.
                </p>
              )}

              {subjectId && papers.length >= 2 && (
                <div className="space-y-3 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-300">📅 Pick 2 or more years ({selectedPaperIds.length} selected):</span>
                    <button
                      type="button"
                      onClick={() => setSelectedPaperIds(selectedPaperIds.length === papers.length ? [] : papers.map((p) => p.id))}
                      className="text-xs font-bold text-purple-300 hover:text-purple-200"
                    >
                      {selectedPaperIds.length === papers.length ? 'Clear All' : 'Select All Years'}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {papers.map((p) => {
                      const active = selectedPaperIds.includes(p.id);
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => togglePaperYear(p.id)}
                          className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                            active
                              ? 'bg-purple-600 border-purple-400 text-white'
                              : 'bg-slate-800 border-slate-700 text-slate-300'
                          }`}
                        >
                          {active ? '✓ ' : ''}{p.year}
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={selectedPaperIds.length < 2 || loading}
                    onClick={startMixedPractice}
                    className="w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-extrabold text-white shadow"
                  >
                    {loading ? 'Shuffling Questions...' : `🔀 Start Mixed Years Practice (${selectedPaperIds.length} Years)`}
                  </button>
                </div>
              )}

              {errorMsg && <p className="text-xs text-rose-400">{errorMsg}</p>}
            </section>
          )}

          {offlineNote && (
            <div className="flex items-center gap-2 rounded-xl bg-slate-900 border border-amber-600 p-3 text-xs text-amber-200">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{offlineNote}</span>
            </div>
          )}

          {unlocked && questions.length > 0 && (
            <Paper1Simulator
              questions={questions}
              durationMinutes={90}
              subjectName={activeTitle}
              isMixedYears={true}
              onExamCompleted={() => setStats(getMasteryStats())}
            />
          )}
        </main>
      </AntiPiracyWrapper>
    </SubscriptionGuard>
  );
              }
                
