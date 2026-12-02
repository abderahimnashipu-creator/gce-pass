export interface MistakeItem {
  id: string;
  subjectName: string;
  question_text: string;
  options: { A: string; B: string; C: string; D: string };
  static_correct_answer: string;
  static_explanation?: string;
  diagram_url?: string | null;
  savedAt: number;
}

const STORAGE_KEY = 'gce_pass_mistake_bank_v1';

function normalizeMistake(rawItem: any): MistakeItem | null {
  if (!rawItem || !rawItem.id || !rawItem.question_text) return null;
  const opts = rawItem.options || {
    A: rawItem.option_a || '',
    B: rawItem.option_b || '',
    C: rawItem.option_c || '',
    D: rawItem.option_d || '',
  };
  return {
    id: String(rawItem.id),
    subjectName: String(rawItem.subjectName || rawItem.subject || 'General Practice'),
    question_text: String(rawItem.question_text),
    options: {
      A: String(opts.A || ''),
      B: String(opts.B || ''),
      C: String(opts.C || ''),
      D: String(opts.D || ''),
    },
    static_correct_answer: String(rawItem.static_correct_answer || ''),
    static_explanation: rawItem.static_explanation || '',
    diagram_url: rawItem.diagram_url ?? null,
    savedAt: typeof rawItem.savedAt === 'number' ? rawItem.savedAt : Date.now(),
  };
}

export function getMistakes(): MistakeItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeMistake).filter((x): x is MistakeItem => x !== null);
  } catch {
    return [];
  }
}

export function saveMistakes(items: MistakeItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getMistakes();
    const map = new Map<string, MistakeItem>();
    existing.forEach((m) => map.set(m.id, m));
    items.forEach((item) => {
      const clean = normalizeMistake(item);
      if (clean) map.set(clean.id, clean);
    });
    const merged = Array.from(map.values()).slice(-300);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // Ignore storage quota errors safely
  }
}

export function removeMistake(id: string): MistakeItem[] {
  const updated = getMistakes().filter((m) => m.id !== id);
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }
  return updated;
}

export function removeSubjectMistakes(subjectName: string): MistakeItem[] {
  const updated = getMistakes().filter((m) => m.subjectName !== subjectName);
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  }
  return updated;
}
  
