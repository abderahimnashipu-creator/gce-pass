'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import AdminQuestionEditor from '@/components/AdminQuestionEditor';
import { Camera, Image as ImageIcon, Sparkles, ArrowLeft, Trash2, ClipboardPaste, CheckCircle2, BarChart3 } from 'lucide-react';

const shrink = (file: File): Promise<string> =>
  new Promise((res) => {
    const r = new FileReader();
    r.onload = (e) => {
      const img = new window.Image();
      img.onload = () => {
        const s = Math.min(1, 1300 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = img.width * s;
        c.height = img.height * s;
        c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.7));
      };
      img.src = e.target?.result as string;
    };
    r.readAsDataURL(file);
  });

export default function AdminUploadPage() {
  const router = useRouter();
  const [user, setUser] = useState<any>(null);
  const [stats, setStats] = useState<any>(null);
  const [showStats, setShowStats] = useState(false);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [eduTypes, setEduTypes] = useState<any[]>([]);
  const [levels, setLevels] = useState<any[]>([]);
  const [departments, setDepartments] = useState<any[]>([]);
  const [eduId, setEduId] = useState('');
  const [levelId, setLevelId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [subjectName, setSubjectName] = useState('');
  const [subjectCode, setSubjectCode] = useState('');
  const [year, setYear] = useState('2026');
  const [paperNumber, setPaperNumber] = useState(1);
  const [images, setImages] = useState<string[]>([]);
  const [jsonInput, setJsonInput] = useState('');
  const [questions, setQuestions] = useState<any[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function toggleStats() {
    if (showStats) { setShowStats(false); return; }
    setShowStats(true);
    if (!user?.id) return;
    setLoadingStats(true);
    setStatsError(null);
    try {
      const res = await fetch('/api/admin/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminUserId: user.id }),
      });
      const data = await res.json();
      if (!res.ok) setStatsError(data.error || 'Could not load stats');
      else setStats(data);
    } catch {
      setStatsError('Network error loading stats');
    } finally {
      setLoadingStats(false);
    }
  }

  useEffect(() => {
    const raw = localStorage.getItem('gce_user');
    if (!raw) { router.replace('/'); return; }
    const parsed = JSON.parse(raw);
    if (parsed.role !== 'admin') { router.replace('/dashboard'); return; }
    setUser(parsed);
    supabase.from('education_types').select('*').then(({ data }) => data && setEduTypes(data));
  }, [router]);
    useEffect(() => {
    if (eduId) supabase.from('levels').select('*').eq('education_type_id', eduId).then(({ data }) => setLevels(data || []));
  }, [eduId]);

  useEffect(() => {
    if (levelId) supabase.from('departments').select('*').eq('level_id', levelId).then(({ data }) => setDepartments(data || []));
  }, [levelId]);

  async function handlePhotos(files: FileList | null) {
    if (!files) return;
    const out = await Promise.all(Array.from(files).map(shrink));
    setImages((p) => [...p, ...out]);
  }

  async function handleExtract() {
    if (!images.length || !subjectName) return setMessage('Enter Subject Name and select at least 1 photo.');
    setExtracting(true); setMessage(null);
    const allQuestions: any[] = [];
    let previousContext = '';
    try {
      for (let i = 0; i < images.length; i++) {
        setMessage(`Extracting page ${i + 1} of ${images.length}...`);
        const res = await fetch('/api/admin/extract', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ images: [images[i]], paperNumber, subjectName, year, previousContext }),
        });
        const data = await res.json();
        if (!res.ok) { setMessage(`Page ${i + 1}: ${data.error || 'Extraction failed.'}`); return; }
        const pageQs = data.questions || [];
        allQuestions.push(...pageQs);
        previousContext = pageQs.slice(-3).map((q: any) => `Q${q.question_number}: ${q.question_text}`).join('\n');
      }
      setQuestions(allQuestions);
      setMessage(`Extracted ${allQuestions.length} questions across ${images.length} page(s)!`);
    } catch { setMessage('Network error during extraction. Check connection and retry.'); }
    finally { setExtracting(false); }
  }

  function normalizeOptions(rawOpts: any) {
    if (!rawOpts) return { A: '', B: '', C: '', D: '' };
    if (Array.isArray(rawOpts)) {
      const strip = (s: any) => String(s ?? '').replace(/^[A-Da-d][\.\)\:\-]\s*/, '').trim();
      return {
        A: strip(rawOpts.at(0)),
        B: strip(rawOpts.at(1)),
        C: strip(rawOpts.at(2)),
        D: strip(rawOpts.at(3)),
      };
    }
    return {
      A: String(rawOpts.A ?? rawOpts.a ?? ''),
      B: String(rawOpts.B ?? rawOpts.b ?? ''),
      C: String(rawOpts.C ?? rawOpts.c ?? ''),
      D: String(rawOpts.D ?? rawOpts.d ?? ''),
    };
    }
    function parseAndLoadJson(rawText: string, append = false) {
    setMessage(null);
    try {
      const fixed = rawText.replace(/\]\s*\[/g, ',');
      const start = fixed.indexOf('[');
      const end = fixed.lastIndexOf(']');
      if (start === -1 || end === -1 || end <= start) {
        setMessage('Invalid JSON: copy the full [...] list from Gemini chat.');
        return;
      }
      const list = JSON.parse(fixed.slice(start, end + 1));
      if (!Array.isArray(list) || list.length === 0) {
        setMessage('No questions found inside JSON.');
        return;
      }
      const normalized = list.map((q: any, idx: number) => {
        const opts = normalizeOptions(q.options);
        const rawAns = String(q.static_correct_answer ?? '').trim();
        return {
          question_number: Number(q.question_number ?? idx + 1),
          question_text: String(q.question_text ?? ''),
          options: opts,
          option_a: opts.A,
          option_b: opts.B,
          option_c: opts.C,
          option_d: opts.D,
          static_correct_answer: Number(paperNumber) === 1 ? rawAns.toUpperCase() : rawAns,
          static_explanation: String(q.static_explanation ?? ''),
          diagram_url: q.diagram_url || '',
          has_diagram: Boolean(q.has_diagram || q.diagram_url),
        };
      });

      const base = append ? questions : [];
      const map = new Map<number, any>();
      [...base, ...normalized].forEach((item) => map.set(item.question_number, item));
      const combined = Array.from(map.values()).sort((a, b) => a.question_number - b.question_number);
      setQuestions(combined);
      setMessage(`Loaded ${combined.length} unique questions! Review below and tap Publish.`);
    } catch {
      setMessage('Could not read JSON. Make sure you copied the entire JSON block cleanly.');
    }
  }

  async function handleClipboardPaste(append = false) {
    try {
      const text = await navigator.clipboard.readText();
      setJsonInput(text);
      parseAndLoadJson(text, append);
    } catch {
      setMessage('Tap inside the box below, paste manually, then tap Load Box.');
    }
  }

  async function handlePublish() {
    setPublishing(true); setMessage(null);
    try {
      const res = await fetch('/api/admin/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminUserId: user.id,
          levelId,
          departmentId: deptId,
          newDeptName: newDeptName.trim(),
          subjectName,
          subjectCode,
          year,
          paperNumber,
          questions,
        }),
      });
      const data = await res.json();
      if (!res.ok) setMessage(data.error || 'Publish failed.');
      else {
        setMessage('Success! Paper is now live.');
        setQuestions([]);
        setImages([]);
        setJsonInput('');
      }
    } catch { setMessage('Publish network error.'); }
    finally { setPublishing(false); }
  }

  if (!user) return null;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 space-y-6">
      <div className="flex items-center justify-between">
        <button onClick={() => router.push('/dashboard')} className="flex items-center gap-1.5 text-xs text-slate-400">
          <ArrowLeft className="w-4 h-4" /> Back to Dashboard
        </button>
        <button
          onClick={toggleStats}
          className="flex items-center gap-1.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 px-3 py-1.5 text-xs font-bold text-emerald-300"
        >
          <BarChart3 className="w-3.5 h-3.5" />
          {showStats ? 'Hide Stats' : 'Stats'}
        </button>
      </div>

      {showStats && (
        <div className="rounded-2xl bg-slate-900 border border-emerald-500/30 p-3.5 space-y-3">
          {loadingStats && <p className="text-center text-xs text-slate-400">Loading stats...</p>}
          {statsError && <p className="text-center text-xs font-bold text-rose-400">{statsError}</p>}
          {stats && !loadingStats && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">Total Users</p>
                <p className="text-base font-extrabold text-white">{stats.totalUsers}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">New (24h)</p>
                <p className="text-base font-extrabold text-sky-400">+{stats.newLast24h}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">Active Trials</p>
                <p className="text-base font-extrabold text-amber-400">{stats.activeTrials}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">Active Paid</p>
                <p className="text-base font-extrabold text-emerald-400">{stats.activePaid}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">Repeat Renewals</p>
                <p className="text-base font-extrabold text-purple-400">{stats.repeatRenewals}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">Expired Users</p>
                <p className="text-base font-extrabold text-rose-400">{stats.expiredUsers}</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-emerald-900/60 p-2.5">
                <p className="text-[11px] text-slate-400">Total Revenue</p>
                <p className="text-sm font-extrabold text-emerald-400">{Number(stats.totalRevenueXaf).toLocaleString()} XAF</p>
                <p className="text-[10px] text-slate-400">{stats.monthlyPlans} Mo • {stats.annualPlans} Yr</p>
              </div>
              <div className="rounded-xl bg-slate-950 border border-slate-800 p-2.5">
                <p className="text-[11px] text-slate-400">Live Class Rooms</p>
                <p className="text-base font-extrabold text-amber-300">{stats.activeClasses}</p>
              </div>
            </div>
          )}
        </div>
      )}
                      <div className="rounded-2xl bg-slate-900 border border-slate-800 p-5 space-y-4">
        <h1 className="text-lg font-extrabold text-white">Snap &amp; Upload Past Paper</h1>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <select value={eduId} onChange={(e) => { setEduId(e.target.value); setLevelId(''); setDeptId(''); }} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white">
            <option value="">1. Education Type</option>
            {eduTypes.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </select>

          <select value={levelId} onChange={(e) => { setLevelId(e.target.value); setDeptId(''); }} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white">
            <option value="">2. Level</option>
            {levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>

          <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white">
            <option value="">3. Existing Department (or type new)</option>
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>

          <input placeholder="Or New Department Name" value={newDeptName} onChange={(e) => setNewDeptName(e.target.value)} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white" />
          <input placeholder="Subject Name (e.g. Resource Management on Home Studies)" value={subjectName} onChange={(e) => setSubjectName(e.target.value)} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white" />
          <input placeholder="Subject Code (e.g. 5040)" value={subjectCode} onChange={(e) => setSubjectCode(e.target.value)} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white" />
          <input placeholder="Year (e.g. 2026)" value={year} onChange={(e) => setYear(e.target.value)} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white" />

          <select value={paperNumber} onChange={(e) => setPaperNumber(Number(e.target.value))} className="rounded-xl bg-slate-800 border border-slate-700 p-2.5 text-white">
            <option value={1}>Paper 1 (MCQ)</option>
            <option value={2}>Paper 2 (Structured / Essay)</option>
            <option value={3}>Paper 3 (Practical)</option>
          </select>
        </div>

        <div className="rounded-2xl bg-emerald-950/25 border border-emerald-500/40 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-400">Option 1: Paste JSON from Gemini Chat (100% Free)</span>
            <button type="button" onClick={() => { setJsonInput(''); setQuestions([]); setMessage(null); }} className="flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-500/40 px-2.5 py-1 text-xs font-bold text-rose-300">
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button type="button" onClick={() => handleClipboardPaste(false)} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 py-2.5 px-3 text-xs font-extrabold text-slate-950">
              <ClipboardPaste className="w-4 h-4 shrink-0" /> <span>1-Tap Paste<br />(New)</span>
            </button>
            <button type="button" onClick={() => handleClipboardPaste(true)} className="flex items-center justify-center gap-2 rounded-xl bg-sky-400 hover:bg-sky-300 py-2.5 px-3 text-xs font-extrabold text-slate-950">
              <ClipboardPaste className="w-4 h-4 shrink-0" /> <span>1-Tap Append<br />(+Batch)</span>
            </button>
            <button type="button" onClick={() => parseAndLoadJson(jsonInput, false)} className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 border border-slate-700 py-2.5 px-3 text-xs font-bold text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" /> <span>Load Box<br />(New)</span>
            </button>
            <button type="button" onClick={() => parseAndLoadJson(jsonInput, true)} className="flex items-center justify-center gap-2 rounded-xl bg-slate-800 border border-slate-700 py-2.5 px-3 text-xs font-bold text-slate-200">
              <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" /> <span>Append Box<br />(+Batch)</span>
            </button>
          </div>

          <textarea
            rows={4}
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            placeholder="Or long-press here to paste the JSON array from Gemini chat..."
            className="w-full rounded-xl bg-slate-950 border border-slate-800 p-3 text-xs font-mono text-slate-200"
          />
        </div>

        <div className="rounded-2xl bg-slate-950/60 border border-dashed border-slate-700 p-4 space-y-3 text-center">
          <span className="block text-xs font-semibold text-slate-300">Option 2: Direct Gemini API Photo Upload</span>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 py-4 text-xs font-bold text-white cursor-pointer">
              <Camera className="w-5 h-5 text-emerald-400" />
              <span>Snap Camera</span>
              <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => handlePhotos(e.target.files)} className="hidden" />
            </label>
            <label className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-slate-900 border border-slate-700 py-4 text-xs font-bold text-white cursor-pointer">
              <ImageIcon className="w-5 h-5 text-sky-400" />
              <span>Pick Gallery</span>
              <input type="file" accept="image/*" multiple onChange={(e) => handlePhotos(e.target.files)} className="hidden" />
            </label>
          </div>
          <p className="text-xs text-slate-400">{images.length} page(s) selected</p>
        </div>

        <button onClick={handleExtract} disabled={extracting || !images.length} className="w-full flex items-center justify-center gap-2 rounded-xl bg-amber-400 hover:bg-amber-300 py-3.5 text-sm font-extrabold text-slate-950 disabled:opacity-60">
          <Sparkles className="w-4 h-4" />
          {extracting ? 'Extracting & Solving...' : 'Extract & Solve with Gemini AI'}
        </button>

        {message && <div className="rounded-xl bg-slate-800/90 border border-slate-700 p-3 text-center text-xs font-bold text-amber-300">{message}</div>}
      </div>

      {questions.length > 0 && (
        <AdminQuestionEditor
          questions={questions}
          setQuestions={setQuestions}
          paperNumber={paperNumber}
          onPublish={handlePublish}
          publishing={publishing}
        />
      )}
    </div>
  );
      }
    
