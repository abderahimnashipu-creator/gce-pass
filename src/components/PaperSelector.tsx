'use client';

import React, { useState, useEffect } from 'react';
import { supabase } from '@/lib/supabase';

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

function getDeptTheme(name: string) {
  const n = name.toLowerCase();
  if (n.includes('all specialties') || n.includes('shared')) {
    return { code: 'ALL', icon: '🌐', bg: 'from-indigo-600 via-emerald-700 to-teal-800', isAll: true };
  }
  if (n.includes('acc') || n.includes('account') || n.includes('commercial')) {
    return { code: 'ACC', icon: '📊', bg: 'from-emerald-600 to-teal-900', isAll: false };
  }
  if (n.includes('act') || n.includes('admin') || n.includes('office')) {
    return { code: 'ACT', icon: '🗂️', bg: 'from-sky-600 to-blue-900', isAll: false };
  }
  if (n.includes('arm') || n.includes('auto') || n.includes('mech')) {
    return { code: 'ARM', icon: '🔧', bg: 'from-amber-600 to-stone-900', isAll: false };
  }
  if (n.includes('ce-bc') || n.includes('building') || n.includes('civil')) {
    return { code: 'CE-BC', icon: '🏗️', bg: 'from-orange-600 to-amber-950', isAll: false };
  }
  if (n.includes('cj') || n.includes('carpent') || n.includes('joinery')) {
    return { code: 'CJ', icon: '🪚', bg: 'from-yellow-700 to-amber-950', isAll: false };
  }
  if (n.includes('eps') || n.includes('electr') || n.includes('power')) {
    return { code: 'EPS', icon: '⚡', bg: 'from-blue-600 to-indigo-950', isAll: false };
  }
  if (n.includes('fde') || n.includes('fashion') || n.includes('cloth')) {
    return { code: 'FDE', icon: '✂️', bg: 'from-rose-600 to-purple-950', isAll: false };
  }
  if (n.includes('home') || n.includes('domestic')) {
    return { code: 'HE', icon: '🏠', bg: 'from-teal-600 to-emerald-950', isAll: false };
  }
  if (n.includes('mktg') || n.includes('market')) {
    return { code: 'MKTG', icon: '📈', bg: 'from-purple-600 to-fuchsia-950', isAll: false };
  }
  if (n.includes('science') || n.includes('ict') || n.includes('comp')) {
    return { code: 'SCI', icon: '🔬', bg: 'from-cyan-600 to-slate-900', isAll: false };
  }
  if (n.includes('art') || n.includes('law') || n.includes('human')) {
    return { code: 'ARTS', icon: '⚖️', bg: 'from-red-600 to-slate-900', isAll: false };
  }
  const shortCode = name.split(/[\s-]+/).map((w) => w).join('').slice(0, 4).toUpperCase() || 'DEPT';
  return { code: shortCode, icon: '📘', bg: 'from-slate-700 to-slate-900', isAll: false };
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

  const [eduId, setEduId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [year, setYear] = useState('');
  const [paperId, setPaperId] = useState('');
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    setIsOffline(!navigator.onLine);
    const goOffline = () => setIsOffline(true);
    const goOnline = () => setIsOffline(false);
    window.addEventListener('offline', goOffline);
    window.addEventListener('online', goOnline);
    return () => {
      window.removeEventListener('offline', goOffline);
      window.removeEventListener('online', goOnline);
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
    setLevels(readCache(key));
    supabase.from('levels').select('*').eq('education_type_id', eduId).order('name').then(({ data, error }) => {
      if (!error && data) { setLevels(data); writeCache(key, data); }
    });
  }, [eduId]);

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
    const key = `gce_cache_papers_${subjectId}`;
    setPapers(readCache(key));
    supabase.from('papers').select('*').eq('subject_id', subjectId).eq('is_published', true).order('year', { ascending: false }).then(({ data, error }) => {
      if (!error && data) { setPapers(data); writeCache(key, data); }
    });
  }, [subjectId]);
              const years = Array.from(new Set(papers.map((p) => p.year)));
  const yearPapers = papers.filter((p) => String(p.year) === String(year));
  const selectedSubject = subjects.find((s) => s.id === subjectId);
  const selectedPaper = papers.find((p) => p.id === paperId);
  const allDept = departments.find((d) => getDeptTheme(d.name).isAll);
  const specialtyDepts = departments.filter((d) => !getDeptTheme(d.name).isAll);

  const step = !eduId ? 1 : !levelId ? 2 : !deptId ? 3 : !subjectId ? 4 : 5;

  function handleBack() {
    if (step === 5) { setSubjectId(''); setYear(''); setPaperId(''); }
    else if (step === 4) { setDeptId(''); }
    else if (step === 3) { setLevelId(''); }
    else if (step === 2) { setEduId(''); }
  }

  if (collapsed && selectedPaper && selectedSubject) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-slate-900 border border-emerald-500/40 px-4 py-3">
        <div className="min-w-0">
          <div className="truncate text-xs font-extrabold text-white">
            📘 {selectedSubject.code ? `${selectedSubject.code} - ` : ''}{selectedSubject.name}
          </div>
          <div className="text-[11px] text-emerald-300 font-semibold">
            {selectedPaper.year} • Paper {selectedPaper.paper_number}
          </div>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          className="shrink-0 rounded-xl bg-emerald-600/20 border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-300"
        >
          Change Paper
        </button>
      </div>
    );
  }

  return (
    <section className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {step > 1 && (
            <button
              type="button"
              onClick={handleBack}
              className="rounded-lg bg-slate-800 border border-slate-700 px-2.5 py-1 text-xs font-bold text-slate-200"
            >
              ← Back
            </button>
          )}
          <span className="text-xs font-extrabold text-emerald-400">Step {step} of 5</span>
        </div>
        {isOffline && (
          <span className="rounded-full bg-amber-950 border border-amber-700 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
            Offline
          </span>
        )}
      </div>

      {step === 1 && (
        <div className="space-y-2.5">
          <h2 className="text-sm font-extrabold text-white">Choose Education Type</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {eduTypes.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => setEduId(e.id)}
                className="rounded-2xl border border-slate-700 bg-slate-800/90 p-4 text-left text-sm font-extrabold text-white hover:border-emerald-400 active:scale-[0.99]"
              >
                {e.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-2.5">
          <h2 className="text-sm font-extrabold text-white">Choose Your Level</h2>
          <div className="grid grid-cols-1 gap-2.5">
            {levels.map((l) => (
              <button
                key={l.id}
                type="button"
                disabled={!l.is_active}
                onClick={() => setLevelId(l.id)}
                className="rounded-2xl border border-slate-700 bg-slate-800/90 p-4 text-left text-sm font-extrabold text-white hover:border-amber-400 disabled:opacity-40"
              >
                {l.name} {!l.is_active ? '(Coming Soon)' : ''}
              </button>
            ))}
          </div>
        </div>
      )}
                                            {step === 3 && (
        <div className="space-y-2.5">
          <h2 className="text-sm font-extrabold text-white">Choose Your Department</h2>
          {allDept && (
            <button
              type="button"
              onClick={() => setDeptId(allDept.id)}
              className="w-full text-left rounded-2xl bg-gradient-to-r from-indigo-600 via-emerald-700 to-teal-800 p-3.5 border border-emerald-400/40 shadow-md active:scale-[0.99]"
            >
              <div className="flex items-center justify-between">
                <span className="rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                  🌐 ALL SPECIALTIES
                </span>
                <span className="text-lg">📚</span>
              </div>
              <div className="mt-1.5 text-sm font-extrabold text-white">{allDept.name}</div>
              <div className="text-[11px] text-emerald-100/85">Shared subjects (English, Math, Law, etc.)</div>
            </button>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            {specialtyDepts.map((d) => {
              const theme = getDeptTheme(d.name);
              return (
                <button
                  key={d.id}
                  type="button"
                  onClick={() => setDeptId(d.id)}
                  className="overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-800/90 text-left shadow active:scale-[0.98]"
                >
                  <div className={`flex items-center justify-between bg-gradient-to-br ${theme.bg} px-3 py-2`}>
                    <span className="text-xs font-black text-white">{theme.code}</span>
                    <span className="text-lg">{theme.icon}</span>
                  </div>
                  <div className="p-2.5">
                    <div className="line-clamp-2 text-xs font-bold leading-snug text-slate-100">{d.name}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-2.5">
          <h2 className="text-sm font-extrabold text-white">Choose Your Subject</h2>
          <div className="grid grid-cols-1 gap-2">
            {subjects.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSubjectId(s.id)}
                className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-800/90 p-3.5 text-left hover:border-emerald-400/60"
              >
                <span className="text-xs font-bold text-slate-100 pr-2">{s.name}</span>
                {s.code && (
                  <span className="shrink-0 rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-extrabold text-emerald-300">
                    {s.code}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {step === 5 && (
        <div className="space-y-3">
          <h2 className="text-sm font-extrabold text-white">
            {selectedSubject?.code ? `${selectedSubject.code} — ` : ''}{selectedSubject?.name}
          </h2>
          <div className="space-y-1.5">
            <label className="block text-[11px] font-bold uppercase text-slate-400">Select Year</label>
            <div className="flex flex-wrap gap-2">
              {years.map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => { setYear(String(yr)); setPaperId(''); }}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold ${
                    String(year) === String(yr)
                      ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                      : 'border-slate-700 bg-slate-800 text-slate-200'
                  }`}
                >
                  {yr}
                </button>
              ))}
            </div>
          </div>

          {year && (
            <div className="space-y-1.5 pt-1">
              <label className="block text-[11px] font-bold uppercase text-slate-400">Select Paper</label>
              <div className="grid grid-cols-3 gap-2">
                {yearPapers.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setPaperId(p.id);
                      setCollapsed(true);
                      const label = selectedSubject ? `${selectedSubject.code ? `${selectedSubject.code} - ` : ''}${selectedSubject.name}` : 'General Practice';
                      onSelectPaper({ ...p, subject_name: label });
                    }}
                    className="rounded-xl border border-amber-400/50 bg-amber-400 py-2.5 text-center text-xs font-extrabold text-slate-950 active:scale-95"
                  >
                    Paper {p.paper_number}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
