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
  const shortCode = name.split(/[\s-]+/).map((w) => w[0]).join('').slice(0, 4).toUpperCase() || 'DEPT';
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
      if (!error && data) {
        setEduTypes(data);
        writeCache(key, data);
      }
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
  const selectedDept = departments.find((d) => d.id === deptId);
  const selectedSubject = subjects.find((s) => s.id === subjectId);
  const allDept = departments.find((d) => getDeptTheme(d.name).isAll);
  const specialtyDepts = departments.filter((d) => !getDeptTheme(d.name).isAll);

  return (
    <section className="rounded-2xl bg-slate-900 border border-slate-800 p-4 sm:p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-extrabold text-white">Select Your Past Paper</h2>
        {isOffline && (
          <span className="rounded-full bg-amber-950 border border-amber-700 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
            Offline Mode
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">1. Education Type</label>
        <div className="grid grid-cols-2 gap-2">
          {eduTypes.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => setEduId(e.id)}
              className={`rounded-xl border px-3 py-2.5 text-left text-xs font-bold transition ${
                eduId === e.id
                  ? 'border-emerald-400 bg-emerald-600/25 text-white shadow-sm'
                  : 'border-slate-700 bg-slate-800/80 text-slate-300 hover:border-slate-500'
              }`}
            >
              {e.name}
            </button>
          ))}
        </div>
      </div>

      {eduId && (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">2. Level</label>
          <div className="flex flex-wrap gap-2">
            {levels.map((l) => (
              <button
                key={l.id}
                type="button"
                disabled={!l.is_active}
                onClick={() => setLevelId(l.id)}
                className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition disabled:opacity-40 ${
                  levelId === l.id
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-800 text-slate-300 hover:border-slate-500'
                }`}
              >
                {l.name} {!l.is_active ? '(Soon)' : ''}
              </button>
            ))}
          </div>
        </div>
      )}

      {levelId && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">3. Department</label>
            {selectedDept && (
              <button
                type="button"
                onClick={() => { setDeptId(''); setSubjectId(''); setYear(''); setPaperId(''); }}
                className="text-[11px] font-bold text-emerald-400 hover:underline"
              >
                Change
              </button>
            )}
          </div>

          {selectedDept ? (
            <div className={`flex items-center justify-between rounded-xl bg-gradient-to-r ${getDeptTheme(selectedDept.name).bg} p-3 border border-emerald-400/50`}>
              <div className="flex items-center gap-2.5">
                <span className="text-xl">{getDeptTheme(selectedDept.name).icon}</span>
                <div>
                  <div className="text-xs font-extrabold text-white">{selectedDept.name}</div>
                  <div className="text-[10px] text-white/75">Selected Department</div>
                </div>
              </div>
              <span className="rounded-lg bg-black/35 px-2 py-0.5 text-[10px] font-extrabold text-amber-300">
                {getDeptTheme(selectedDept.name).code}
              </span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {allDept && (
                <button
                  type="button"
                  onClick={() => setDeptId(allDept.id)}
                  className="w-full text-left rounded-2xl bg-gradient-to-r from-indigo-600 via-emerald-700 to-teal-800 p-3.5 border border-emerald-400/40 shadow-md transition active:scale-[0.99]"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400 px-2.5 py-0.5 text-[10px] font-black text-slate-950">
                      🌐 ALL SPECIALTIES
                    </span>
                    <span className="text-lg">📚</span>
                  </div>
                  <div className="mt-1.5 text-sm font-extrabold text-white">{allDept.name}</div>
                  <div className="text-[11px] text-emerald-100/85">Shared core subjects (English, Math, Entrepreneurship, Law, etc.)</div>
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
                      className="group overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-800/90 text-left shadow transition hover:border-emerald-400/60 active:scale-[0.98]"
                    >
                      <div className={`flex items-center justify-between bg-gradient-to-br ${theme.bg} px-3 py-2.5`}>
                        <span className="text-sm font-black tracking-tight text-white">{theme.code}</span>
                        <span className="text-xl">{theme.icon}</span>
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
        </div>
      )}
                    {deptId && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">4. Subject</label>
            {selectedSubject && (
              <button
                type="button"
                onClick={() => { setSubjectId(''); setYear(''); setPaperId(''); }}
                className="text-[11px] font-bold text-emerald-400 hover:underline"
              >
                Change
              </button>
            )}
          </div>

          {selectedSubject ? (
            <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-slate-800 p-3">
              <div className="text-xs font-extrabold text-white">
                {selectedSubject.code ? `${selectedSubject.code} — ` : ''}{selectedSubject.name}
              </div>
              <span className="text-[11px] font-bold text-emerald-400">✓</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {subjects.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSubjectId(s.id)}
                  className="flex items-center justify-between rounded-xl border border-slate-700 bg-slate-800/90 p-3 text-left transition hover:border-emerald-400/60 active:scale-[0.99]"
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
          )}
        </div>
      )}

      {subjectId && (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">5. Year</label>
          <div className="flex flex-wrap gap-2">
            {years.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => { setYear(String(yr)); setPaperId(''); }}
                className={`rounded-xl border px-3.5 py-2 text-xs font-extrabold transition ${
                  String(year) === String(yr)
                    ? 'border-emerald-400 bg-emerald-500 text-slate-950'
                    : 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-500'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>
      )}

      {year && (
        <div className="space-y-1.5">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400">6. Paper</label>
          <div className="grid grid-cols-3 gap-2">
            {yearPapers.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setPaperId(p.id);
                  const subj = subjects.find((s) => s.id === subjectId);
                  const subjLabel = subj ? `${subj.code ? `${subj.code} - ` : ''}${subj.name}` : 'General Practice';
                  onSelectPaper({ ...p, subject_name: subjLabel });
                }}
                className={`rounded-xl border py-2.5 px-2 text-center text-xs font-extrabold transition ${
                  paperId === p.id
                    ? 'border-amber-400 bg-amber-400 text-slate-950'
                    : 'border-slate-700 bg-slate-800 text-white hover:border-emerald-400'
                }`}
              >
                Paper {p.paper_number}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
            }
