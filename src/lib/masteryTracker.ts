export interface MasteryStats {
  aGradeSubjects: string[];
  studyGroupWins: number;
  studyGroupSessions: number;
  lastActiveAt: number;
  relockReason: 'inactive' | 'low_grades' | null;
  consecutiveMixedFails: number;
  openedSubjects?: string[];
  subjectMastery?: Record<string, number>;
  paperScores?: Record<string, number>;
}

const STORAGE_KEY = 'gce_mastery_stats_v1';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_GCE_SUBJECTS = 11;

export function getMasteryStats(): MasteryStats {
  const empty: MasteryStats = {
    aGradeSubjects: [],
    studyGroupWins: 0,
    studyGroupSessions: 0,
    lastActiveAt: 0,
    relockReason: null,
    consecutiveMixedFails: 0,
    openedSubjects: [],
    subjectMastery: {},
    paperScores: {},
  };
  if (typeof window === 'undefined') return empty;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return empty;
    const p = JSON.parse(raw);
    const stats: MasteryStats = {
      aGradeSubjects: Array.isArray(p.aGradeSubjects) ? p.aGradeSubjects : [],
      studyGroupWins: Number(p.studyGroupWins) || 0,
      studyGroupSessions: Number(p.studyGroupSessions) || 0,
      lastActiveAt: Number(p.lastActiveAt) || 0,
      relockReason: p.relockReason === 'inactive' || p.relockReason === 'low_grades' ? p.relockReason : null,
      consecutiveMixedFails: Number(p.consecutiveMixedFails) || 0,
      openedSubjects: Array.isArray(p.openedSubjects) ? p.openedSubjects : [],
      subjectMastery: p.subjectMastery && typeof p.subjectMastery === 'object' ? p.subjectMastery : {},
      paperScores: p.paperScores && typeof p.paperScores === 'object' ? p.paperScores : {},
    };
    const baseDone = stats.aGradeSubjects.length >= 3 && stats.studyGroupWins >= 1 && stats.studyGroupSessions >= 2;
    if (baseDone && !stats.relockReason && stats.lastActiveAt > 0 && Date.now() - stats.lastActiveAt > SEVEN_DAYS_MS) {
      stats.relockReason = 'inactive';
      localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
    }
    return stats;
  } catch {
    return empty;
  }
}

function saveStats(stats: MasteryStats) {
  if (typeof window === 'undefined') return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
}

function recomputeSubjectAvg(stats: MasteryStats, cleanSubj: string) {
  const prefix = `${cleanSubj}::`;
  const yearVals = Object.entries(stats.paperScores || {})
    .filter(([k]) => k.startsWith(prefix))
    .map(([, v]) => v);
  if (yearVals.length > 0) {
    stats.subjectMastery![cleanSubj] = Math.round(yearVals.reduce((a, b) => a + b, 0) / yearVals.length);
  }
}
export function recordSubjectOpened(subjectName: string) {
  if (typeof window === 'undefined') return;
  const clean = (subjectName || '').trim();
  if (!clean) return;
  const stats = getMasteryStats();
  if (!stats.openedSubjects) stats.openedSubjects = [];
  if (!stats.subjectMastery) stats.subjectMastery = {};
  if (!stats.openedSubjects.includes(clean)) stats.openedSubjects.push(clean);
  if (typeof stats.subjectMastery[clean] !== 'number') stats.subjectMastery[clean] = 0;
  stats.lastActiveAt = Date.now();
  saveStats(stats);
}

export function recordSubjectScore(subjectName: string, percentage: number, year?: string | number) {
  if (typeof window === 'undefined') return;
  const clean = (subjectName || '').trim();
  if (!clean) return;
  const stats = getMasteryStats();
  if (!stats.openedSubjects) stats.openedSubjects = [];
  if (!stats.subjectMastery) stats.subjectMastery = {};
  if (!stats.paperScores) stats.paperScores = {};
  if (!stats.openedSubjects.includes(clean)) stats.openedSubjects.push(clean);

  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const yearKey = year ? `${clean}::${String(year)}` : `${clean}::default`;
  stats.paperScores[yearKey] = Math.max(stats.paperScores[yearKey] ?? 0, clamped);
  recomputeSubjectAvg(stats, clean);
  stats.lastActiveAt = Date.now();
  saveStats(stats);
}

export function getOverallMastery(extraSubjects: string[] = []): {
  overallPct: number;
  countedSubjects: number;
  subjectMap: Record<string, number>;
  paperMap: Record<string, number>;
} {
  const stats = getMasteryStats();
  const opened = stats.openedSubjects || [];
  const merged = new Set<string>([...opened, ...extraSubjects.map((s) => s.trim()).filter(Boolean)]);
  const subjectMap: Record<string, number> = { ...(stats.subjectMastery || {}) };
  merged.forEach((subj) => {
    if (typeof subjectMap[subj] !== 'number') {
      subjectMap[subj] = stats.aGradeSubjects.includes(subj) ? 85 : 0;
    }
  });
  const allScores = Array.from(merged)
    .map((s) => subjectMap[s] ?? 0)
    .sort((a, b) => b - a)
    .slice(0, MAX_GCE_SUBJECTS);
  const countedSubjects = allScores.length;
  const overallPct = countedSubjects > 0 ? Math.round(allScores.reduce((sum, v) => sum + v, 0) / countedSubjects) : 0;
  return { overallPct, countedSubjects, subjectMap, paperMap: stats.paperScores || {} };
}

export function recordTimedExamResult(subjectName: string, grade: string, isMixedYears = false, percentage?: number, year?: string | number) {
  if (typeof window === 'undefined') return;
  const stats = getMasteryStats();
  if (!stats.openedSubjects) stats.openedSubjects = [];
  if (!stats.subjectMastery) stats.subjectMastery = {};
  if (!stats.paperScores) stats.paperScores = {};
  stats.lastActiveAt = Date.now();
  const isAGrade = grade === 'A';
  const isPassCOrAbove = grade === 'A' || grade === 'B' || grade === 'C';
  const clean = (subjectName || '').trim();

  if (clean && !isMixedYears) {
    if (!stats.openedSubjects.includes(clean)) stats.openedSubjects.push(clean);
    if (typeof percentage === 'number') {
      const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
      const yearKey = year ? `${clean}::${String(year)}` : `${clean}::default`;
      stats.paperScores[yearKey] = Math.max(stats.paperScores[yearKey] ?? 0, clamped);
      recomputeSubjectAvg(stats, clean);
    }
  }

  if (isMixedYears) {
    if (isPassCOrAbove) stats.consecutiveMixedFails = 0;
    else {
      stats.consecutiveMixedFails += 1;
      if (stats.consecutiveMixedFails >= 2) {
        stats.relockReason = 'low_grades';
        stats.consecutiveMixedFails = 0;
      }
    }
  } else {
    if (isAGrade && clean && !stats.aGradeSubjects.includes(clean)) stats.aGradeSubjects.push(clean);
    if (stats.relockReason === 'inactive') stats.relockReason = null;
    else if (stats.relockReason === 'low_grades' && isAGrade) stats.relockReason = null;
  }
  saveStats(stats);
}

export function recordStudyGroupResult(won: boolean) {
  if (typeof window === 'undefined') return;
  const stats = getMasteryStats();
  stats.lastActiveAt = Date.now();
  stats.studyGroupSessions += 1;
  if (won) stats.studyGroupWins += 1;
  if (stats.relockReason === 'inactive') stats.relockReason = null;
  saveStats(stats);
}

export function isMixedYearsUnlocked(stats: MasteryStats): boolean {
  return (
    stats.aGradeSubjects.length >= 3 &&
    stats.studyGroupWins >= 1 &&
    stats.studyGroupSessions >= 2 &&
    stats.relockReason === null
  );
}
