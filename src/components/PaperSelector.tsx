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
export default function PaperSelector({
  onSelectPaper,
}: {
  onSelectPaper: (paper: any) => void;
}) {
  const [eduTypes, setEduTypes] = useState<any[]>([]);
  const [levels, setLevels] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [subjects, setSubjects] = useState<any[]>([]);
  const [papers, setPapers] = useState<any[]>([]);
  const [isOffline, setIsOffline] = useState(false);
  const [subjectMap, setSubjectMap] = useState<Record<string, number>>({});
  const [paperMap, setPaperMap] = useState<Record<string, number>>({});
  const [countedSubjects, setCountedSubjects] = useState(0);

  const [eduId, setEduId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [year, setYear] = useState('');
  const [paperId, setPaperId] = useState('');

  const refreshMastery = () => {
    const mistakeSubjects = getMistakes().map((m) => m.subjectName || '');
    const res = getOverallMastery(mistakeSubjects);
    setSubjectMap(res.subjectMap);
    setPaperMap(res.paperMap);
    setCountedSubjects(res.countedSubjects);
  };

  useEffect(() => {
    refreshMastery();
    setIsOffline(!navigator.onLine);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    window.addEventListener('gce_mastery_updated', refreshMastery);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
      window.removeEventListener('gce_mastery_updated', refreshMastery);
    };
  }, []);

  useEffect(() => {
    const key = 'gce_cache_edu_types';
    const cached = readCache(key);
    if (cached.length) setEduTypes(cached);
    supabase.from('education_types').select('*').order('name').then(({ data, error }) => {
      if (!error && data) { setEduTypes(data); writeCache(key, data); }
    });
  }, []);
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
  const subjOverallPct = activeSubjLabel ? (subjectMap[activeSubjLabel] ?? 0) : 0;
  const displayPct = activeSubjLabel && year
    ? (paperMap[`${activeSubjLabel}::${String(year)}`] ?? 0)
    : subjOverallPct;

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
          {years.map((yr) => {
            const yrPct = activeSubjLabel ? paperMap[`${activeSubjLabel}::${String(yr)}`] : undefined;
            return <option key={yr} value={yr}>{yr}{typeof yrPct === 'number' ? ` (${yrPct}%)` : ''}</option>;
          })}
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
            <span className="font-semibold text-slate-200 truncate pr-2">
              📊 {activeSubjLabel}{year ? ` (${year})` : ''}
            </span>
            <span className="shrink-0 font-bold text-emerald-400">{displayPct}% Mastery</span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-500"
              style={{ width: `${Math.max(4, displayPct)}%` }}
            />
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            {year
              ? `Subject avg: ${subjOverallPct}% • Tracking ${countedSubjects}/11 GCE subjects`
              : `Tracking ${countedSubjects}/11 active GCE subjects • Pick a year to track per-year score`}
          </p>
        </div>
      )}
    </section>
  );
}
