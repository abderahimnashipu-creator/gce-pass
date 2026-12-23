  function resetTest(newMode: 'practice' | 'exam') {
    setMode(newMode);
    setAnswers({});
    setSubmitted(false);
    setSecondsLeft(durationMinutes * 60);
    if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  }

  const score = questions.reduce((acc, q) => (answers[q.id]?.toUpperCase() === q.static_correct_answer.toUpperCase() ? acc + 1 : acc), 0);
  const percentage = questions.length > 0 ? Math.round((score / questions.length) * 100) : 0;
  const gceInfo = getGceGradeInfo(percentage);

  async function shareOnWhatsApp() {
    const siteUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const text = `🏆 I just scored ${score}/${questions.length} (${percentage}% - ${gceInfo.grade}: ${gceInfo.label}) on Cameroon GCE Paper 1 using GCE Pass!\n\nCan you beat my score? Try now:\n${siteUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try { await navigator.share({ text }); return; } catch (err: any) { if (err?.name === 'AbortError') return; }
    }
    window.location.href = 'whatsapp://send?text=' + encodeURIComponent(text);
  }

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;

  return (
    <div className="space-y-6 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-900 border border-slate-800 p-4">
        <div className="flex gap-2">
          <button onClick={() => resetTest('practice')} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${mode === 'practice' ? 'bg-green-600 text-white' : 'bg-slate-800 text-slate-300'}`}>Practice Mode</button>
          <button onClick={() => resetTest('exam')} className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${mode === 'exam' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>Timed Exam Mode</button>
        </div>
        {mode === 'exam' && !submitted && (
          <div className="flex items-center gap-2 text-sm font-mono font-bold text-amber-400">
            <Clock className="w-4 h-4" />
            <span>{String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}</span>
          </div>
        )}
        <button onClick={() => resetTest(mode)} className="flex items-center gap-1 text-xs text-slate-400 hover:text-white">
          <RotateCcw className="w-3.5 h-3.5" /> Reset
        </button>
      </div>

      {mode === 'exam' && submitted && (
        <div className={`rounded-2xl border p-5 text-center space-y-3 ${gceInfo.bannerStyle}`}>
          <div className="text-xs uppercase tracking-wider text-slate-300 font-semibold">Exam Completed</div>
          <div className="text-3xl font-extrabold text-white">{score} / {questions.length} ({percentage}%)</div>
          <div className="flex justify-center">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-4 py-1 text-sm font-extrabold shadow-sm ${gceInfo.badgeStyle}`}>
              <Award className="w-4 h-4" /> {gceInfo.grade} — {gceInfo.label}
            </span>
          </div>
          <div className="max-w-xs mx-auto space-y-2 pt-1">
            <ScorecardShare subject={subjectName} score={score} total={questions.length} modeLabel={isMixedYears ? 'Mixed Years Paper 1' : 'Timed GCE Paper 1'} />
            <button type="button" onClick={shareOnWhatsApp} className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 px-4 py-2 text-xs font-bold text-slate-200 border border-slate-700 transition">
              <Share2 className="w-3.5 h-3.5" /> Quick Text Challenge
            </button>
          </div>
          <p className="text-xs text-slate-300">Missed questions were saved to My Mistake Bank for offline review.</p>
        </div>
      )}

      <div className="space-y-5">
        {questions.map((q) => {
          const picked = answers[q.id];
          const revealAnswer = (mode === 'practice' && Boolean(picked)) || (mode === 'exam' && submitted);
          const options = [
            { key: 'A', text: q.option_a },
            { key: 'B', text: q.option_b },
            { key: 'C', text: q.option_c },
            { key: 'D', text: q.option_d },
          ];

          return (
            <div key={q.id} className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3">
                  <span className="shrink-0 rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-green-400">Q{q.question_number}</span>
                  <div className="text-sm text-slate-100"><MathText text={q.question_text} /></div>
                </div>
                <button type="button" onClick={() => speakText(`Question ${q.question_number}. ${q.question_text}`)} aria-label="Read question aloud" className="shrink-0 rounded-lg bg-slate-800 p-1.5 text-slate-300 hover:text-amber-400">
                  <Volume2 className="w-4 h-4" />
                </button>
              </div>

              {q.diagram_url && <img src={q.diagram_url} alt={`Diagram for Question ${q.question_number}`} className="max-h-60 rounded-xl border border-slate-700 bg-white p-2 object-contain" />}

              <div className="grid grid-cols-1 gap-2.5">
                {options.map((opt) => {
                  if (!opt.text) return null;
                  const isSelected = picked === opt.key;
                  const isCorrect = opt.key === q.static_correct_answer.toUpperCase();
                  let btnStyle = 'border-slate-700 bg-slate-800/60 text-slate-200 hover:border-slate-500';
                  if (revealAnswer) {
                    if (isCorrect) btnStyle = 'border-green-500 bg-green-500/20 text-green-200 font-semibold';
                    else if (isSelected && !isCorrect) btnStyle = 'border-red-500 bg-red-500/20 text-red-200';
                  } else if (isSelected) btnStyle = 'border-amber-400 bg-amber-400/20 text-amber-200 font-semibold';

                  return (
                    <button key={opt.key} type="button" onClick={() => handleSelect(q.id, opt.key)} className={`flex items-center justify-between rounded-xl border p-3 text-left text-sm transition ${btnStyle}`}>
                      <div className="flex items-start gap-2.5"><span className="font-bold">{opt.key}.</span><MathText text={opt.text} /></div>
                      {revealAnswer && isCorrect && <CheckCircle className="w-4 h-4 text-green-400 shrink-0" />}
                      {revealAnswer && isSelected && !isCorrect && <XCircle className="w-4 h-4 text-red-400 shrink-0" />}
                    </button>
                  );
                })}
              </div>

              {revealAnswer && (
                <div className="rounded-xl bg-slate-950 border border-slate-800 p-4 text-xs space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-green-400">Verified Answer: {q.static_correct_answer}</span>
                    <button type="button" onClick={() => speakText(`The correct answer is ${q.static_correct_answer}. ${q.static_explanation}`)} className="inline-flex items-center gap-1 text-[11px] text-amber-300 hover:underline">
                      <Volume2 className="w-3.5 h-3.5" /> Listen
                    </button>
                  </div>
                  <div className="text-slate-300"><MathText text={q.static_explanation} /></div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {mode === 'exam' && !submitted && questions.length > 0 && (
        <button type="button" onClick={finishExam} className="w-full py-3.5 rounded-2xl bg-green-600 hover:bg-green-500 font-bold text-white shadow-lg">Submit Exam</button>
      )}
    </div>
  );
}
'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';
import { getOverallMastery, recordSubjectOpened } from '@/lib/masteryTracker';
import { getMistakes } from '@/lib/mistakeBank';

function readCache(key: string): any[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function writeCache(key: string, data: any[]) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {}
}

function formatEduLabel(name: string) {
  const n = name.toLowerCase();
  if (n.includes('tech') || n.includes('tvee')) return `⚙️ ${name}`;
  if (n.includes('gen')) return `📘 ${name}`;
  return `🎓 ${name}`;
}

function formatLevelLabel(name: string, isActive: boolean) {
  const n = name.toLowerCase();
  const suffix = !isActive ? ' (Soon)' : '';
  if (n.includes('inter')) return `🏅 ${name} (Technical Form 5)${suffix}`;
  if (n.includes('ordinary') || n.includes('o-level')) return `📗 ${name} (General Form 5)${suffix}`;
  if (n.includes('adv') || n.includes('a-level')) return `🎓 ${name}${suffix}`;
  return `📊 ${name}${suffix}`;
}

function formatDeptLabel(name: string) {
  const n = name.toLowerCase();
  if (n.includes('all specialties') || n.includes('shared')) return `🌐 ${name}`;
  if (n.includes('acc') || n.includes('account')) return `📊 ${name}`;
  if (n.includes('act') || n.includes('admin')) return `🗂️ ${name}`;
  if (n.includes('arm') || n.includes('auto')) return `🔧 ${name}`;
  if (n.includes('ce-bc') || n.includes('building')) return `🏗️ ${name}`;
  if (n.includes('cj') || n.includes('carpent')) return `🪚 ${name}`;
  if (n.includes('eps') || n.includes('electr')) return `⚡ ${name}`;
  if (n.includes('fde') || n.includes('fashion')) return `✂️ ${name}`;
  if (n.includes('home')) return `🏠 ${name}`;
  if (n.includes('mktg') || n.includes('market')) return `📈 ${name}`;
  if (n.includes('science') || n.includes('ict')) return `🔬 ${name}`;
  if (n.includes('art') || n.includes('law')) return `⚖️ ${name}`;
  return `🏛️ ${name}`;
}
  useEffect(() => {
    if (!eduId) return;
    setLevelId(''); setDeptId(''); setSubjectId(''); setYear(''); setPaperId('');
    const key = `gce_cache_levels_${eduId}`;
    const applyAutoLevel = (list: any[]) => {
      const selectedEdu = eduTypes.find((e) => e.id === eduId);
      const isTech = selectedEdu?.name?.toLowerCase().includes('tech');
      const filtered = isTech
        ? list.filter((l) => l.name.toLowerCase().includes('inter'))
        : list.filter((l) => l.name.toLowerCase().includes('ordinary') || l.name.toLowerCase().includes('o-level'));
      setLevels(filtered);
      const preferred = filtered.find((l) => l.is_active) || filtered[0];
      if (preferred) setLevelId(preferred.id);
    };
    const cached = readCache(key);
    if (cached.length) applyAutoLevel(cached);
    supabase.from('levels').select('*').eq('education_type_id', eduId).order('name').then(({ data, error }) => {
      if (!error && data) { writeCache(key, data); applyAutoLevel(data); }
    });
  }, [eduId, eduTypes]);

  useEffect(() => {
    if (!levelId) return;
    setDeptId(''); setSubjectId(''); setYear(''); setPaperId('');
    const key = `gce_cache_depts_${levelId}`;
    setDepartments(readCache(key));
    supabase.from('departments').select('*').eq('level_id', levelId).order('name').then(({ data, error }) => {
      if (!error && data) { setDepartments(data); writeCache(key, data); }
    });
  }, [levelId]);

  useEffect(() => {
    if (!deptId) return;
    setSubjectId(''); setYear(''); setPaperId('');
    const key = `gce_cache_subjects_${deptId}`;
    setSubjects(readCache(key));
    supabase.from('subjects').select('*').eq('department_id', deptId).order('name').then(({ data, error }) => {
      if (!error && data) { setSubjects(data); writeCache(key, data); }
    });
  }, [deptId]);

  useEffect(() => {
    if (!subjectId) return;
    setYear(''); setPaperId('');
    const subj = subjects.find((s) => s.id === subjectId);
    const subjLabel = subj ? `${subj.code ? `${subj.code} - ` : ''}${subj.name}` : '';
    if (subjLabel) {
      recordSubjectOpened(subjLabel);
      refreshMastery();
    }
    const key = `gce_cache_papers_${subjectId}`;
    setPapers(readCache(key));
    supabase.from('papers').select('*').eq('subject_id', subjectId).eq('is_published', true).order('year', { ascending: false }).then(({ data, error }) => {
      if (!error && data) { setPapers(data); writeCache(key, data); }
    });
  }, [subjectId, subjects]);

  const years = Array.from(new Set(papers.map((p) => p.year)));
  const yearPapers = papers.filter((p) => String(p.year) === String(year));
  const activeSubj = subjects.find((s) => s.id === subjectId);
  const activeSubjLabel = activeSubj ? `${activeSubj.code ? `${activeSubj.code} - ` : ''}${activeSubj.name}` : '';
  const activeSubjPct = activeSubjLabel ? (subjectMap[activeSubjLabel] ?? 0) : 0;

  const getSelectStyle = (active: boolean, filled: boolean) =>
    `rounded-xl bg-slate-800 border p-3 text-sm text-white transition disabled:opacity-40 ${
      active
        ? 'border-emerald-400 ring-1 ring-emerald-400/30'
        : filled
        ? 'border-emerald-600/50 bg-slate-800/90'
        : 'border-slate-700'
    }`;

  return (
    <section className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-white">Select Your Past Paper</h2>
        <div className="flex items-center gap-2">
          {eduId && (
            <button
              type="button"
              onClick={() => { setEduId(''); setLevelId(''); setDeptId(''); setSubjectId(''); setYear(''); setPaperId(''); }}
              className="rounded-lg bg-amber-500/20 border border-amber-400/60 px-2.5 py-1 text-xs font-extrabold text-amber-300 transition hover:bg-amber-500/30 active:scale-95"
            >
              ↻ Reset
            </button>
          )}
          {isOffline && (
            <span className="rounded-full bg-amber-950 border border-amber-700 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
              Offline Mode
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <select value={eduId} onChange={(e) => setEduId(e.target.value)} className={getSelectStyle(!eduId, !!eduId)}>
          <option value="">🎓 Education Type</option>
          {eduTypes.map((e) => <option key={e.id} value={e.id}>{formatEduLabel(e.name)}</option>)}
        </select>

        <select value={levelId} onChange={(e) => setLevelId(e.target.value)} disabled={!eduId} className={getSelectStyle(!!eduId && !levelId, !!levelId)}>
          <option value="">📊 Level</option>
          {levels.map((l) => <option key={l.id} value={l.id} disabled={!l.is_active}>{formatLevelLabel(l.name, l.is_active)}</option>)}
        </select>

        <select
          value={deptId}
          onChange={(e) => {
            const val = e.target.value;
            setDeptId(val);
            const selectedDept = departments.find((d) => d.id === val);
            if (selectedDept?.name) {
              try {
                localStorage.setItem('gce_last_department', selectedDept.name);
              } catch {}
            }
          }}
          disabled={!levelId}
          className={getSelectStyle(!!levelId && !deptId, !!deptId)}
        >
          <option value="">🏛️ Department</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{formatDeptLabel(d.name)}</option>)}
        </select>

        <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} disabled={!deptId} className={getSelectStyle(!!deptId && !subjectId, !!subjectId)}>
          <option value="">📚 Subject</option>
          {subjects.map((s) => {
            const lbl = `${s.code ? `${s.code} - ` : ''}${s.name}`;
            const pct = subjectMap[lbl];
            return <option key={s.id} value={s.id}>{lbl}{typeof pct === 'number' ? ` (${pct}%)` : ''}</option>;
          })}
        </select>

        <select value={year} onChange={(e) => { setYear(e.target.value); setPaperId(''); }} disabled={!subjectId} className={getSelectStyle(!!subjectId && !year, !!year)}>
          <option value="">📅 Year</option>
          {years.map((yr) => <option key={yr} value={yr}>{yr}</option>)}
        </select>

        <select
          value={paperId}
          onChange={(e) => {
            setPaperId(e.target.value);
            const found = papers.find((p) => p.id === e.target.value);
            if (found) {
              if (activeSubjLabel) recordSubjectOpened(activeSubjLabel);
              onSelectPaper({ ...found, subject_name: activeSubjLabel || 'General Practice' });
            }
          }}
          disabled={!year}
          className={getSelectStyle(!!year && !paperId, !!paperId)}
        >
          <option value="">📝 Paper (1, 2 or 3)</option>
          {yearPapers.map((p) => <option key={p.id} value={p.id}>Paper {p.paper_number}</option>)}
        </select>
      </div>

      {activeSubjLabel && (
        <div className="rounded-xl border border-emerald-500/25 bg-slate-950/70 p-3">
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="font-semibold text-slate-200 truncate pr-2">📊 {activeSubjLabel}</span>
            <span className="shrink-0 font-bold text-emerald-400">{activeSubjPct}% Mastery</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(4, activeSubjPct)}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            Tracking {countedSubjects}/11 active GCE subjects • Complete a Paper 1 test to raise this bar
          </p>
        </div>
      )}
    </section>
  );
}
