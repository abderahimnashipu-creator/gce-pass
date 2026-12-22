"use client";
import { useState, useEffect } from "react";
import Link from "next/link";

export default function ReadinessCard() {
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(1);
  const [weakTopic, setWeakTopic] = useState("Start a paper to unlock");
  const [dueCount, setDueCount] = useState(0);

  useEffect(() => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const lastDay = localStorage.getItem("gce_last_study_day");
      const savedStreak = Number(localStorage.getItem("gce_study_streak") || "1");
      if (lastDay !== today) {
        const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
        const nextStreak = lastDay === yesterday ? savedStreak + 1 : 1;
        localStorage.setItem("gce_last_study_day", today);
        localStorage.setItem("gce_study_streak", String(nextStreak));
        setStreak(nextStreak);
      } else setStreak(savedStreak);
            const raw = JSON.parse(localStorage.getItem("gce_mastery_stats_v1") || "{}");
      const entries = Object.values(raw) as { attempts?: number; correct?: number; subjectName?: string }[];
      if (entries.length > 0) {
        let totA = 0, totC = 0, lowestRate = 101, weakest = "General Revision";
        entries.forEach((e) => {
          const a = e.attempts || 0, c = e.correct || 0;
          totA += a; totC += c;
          if (a > 0 && (c / a) * 100 < lowestRate) { lowestRate = (c / a) * 100; weakest = e.subjectName || weakest; }
        });
        setScore(totA > 0 ? Math.min(100, Math.round((totC / totA) * 100)) : 0);
        setWeakTopic(weakest);
        setDueCount(Math.max(0, totA - totC));
      }
    } catch {}
  }, []);

  return (
    <div className="mb-4 rounded-2xl border border-emerald-500/30 bg-slate-900/90 p-4 shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Exam Readiness • {streak} Day Streak 🔥</p>
          <p className="mt-0.5 text-2xl font-extrabold text-white">{score}% <span className="text-xs font-normal text-slate-400">Mastery</span></p>
          <p className="mt-1 text-xs text-slate-300 truncate max-w-[200px]">Focus: <span className="text-emerald-300">{weakTopic}</span></p>
        </div>
        <Link href="/mistakes" className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2.5 text-center text-xs font-bold text-slate-950 shadow">
          ⚡ 5-Min Drill<br /><span className="text-[10px] font-medium">({dueCount} due)</span>
        </Link>
      </div>
    </div>
  );
}
