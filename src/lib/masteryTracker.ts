export interface MasteryStats {
  aGradeSubjects: string[];
  studyGroupWins: number;
  studyGroupSessions: number;
  lastActiveAt: number;
  relockReason: 'inactive' | 'low_grades' | null;
  consecutiveMixedFails: number;
}

const STORAGE_KEY = 'gce_mastery_stats_v1';
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export function getMasteryStats(): MasteryStats {
  const empty: MasteryStats = {
    aGradeSubjects: [],
    studyGroupWins: 0,
    studyGroupSessions: 0,
    lastActiveAt: 0,
    relockReason: null,
    consecutiveMixedFails: 0,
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

export function recordTimedExamResult(subjectName: string, grade: string, isMixedYears = false) {
  if (typeof window === 'undefined') return;
  const stats = getMasteryStats();
  stats.lastActiveAt = Date.now();
  const isAGrade = grade === 'A';
  const isPassCOrAbove = grade === 'A' || grade === 'B' || grade === 'C';

  if (isMixedYears) {
    if (isPassCOrAbove) {
      stats.consecutiveMixedFails = 0;
    } else {
      stats.consecutiveMixedFails += 1;
      if (stats.consecutiveMixedFails >= 2) {
        stats.relockReason = 'low_grades';
        stats.consecutiveMixedFails = 0;
      }
    }
  } else {
    const clean = (subjectName || '').trim();
    if (isAGrade && clean && !stats.aGradeSubjects.includes(clean)) {
      stats.aGradeSubjects.push(clean);
    }
    if (stats.relockReason === 'inactive') {
      stats.relockReason = null;
    } else if (stats.relockReason === 'low_grades' && isAGrade) {
      stats.relockReason = null;
    }
  }
  saveStats(stats);
}

export function recordStudyGroupResult(won: boolean) {
  if (typeof window === 'undefined') return;
  const stats = getMasteryStats();
  stats.lastActiveAt = Date.now();
  stats.studyGroupSessions += 1;
  if (won) stats.studyGroupWins += 1;
  if (stats.relockReason === 'inactive') {
    stats.relockReason = null;
  }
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
  
