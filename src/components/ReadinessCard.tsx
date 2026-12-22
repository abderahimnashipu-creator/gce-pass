"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { getMistakes } from "@/lib/mistakeBank";

export default function ReadinessCard() {
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(1);
  const [weakTopic, setWeakTopic] = useState("All topics looking good!");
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

      const mistakes = getMistakes();
      setDueCount(mistakes.length);

      const counts: Record<string, number> = {};
      mistakes.forEach((m) => { const s = m.subjectName || "Revision"; counts[s] = (counts[s] || 0) + 1; });
      const topWeak = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
      if (topWeak) setWeakTopic(`${topWeak[0]} (${topWeak[1]} missed)`);

      const raw = JSON.parse(localStorage.getItem("gce_mastery_stats_v1") || "{}");
      const vals = Object.values(raw) as any[];
      const mastered = vals.filter((v) => (v?.streak || v?.correct || 0) >= 2).length;
      const totalTracked = Math.max(vals.length, mistakes.length);
      if (totalTracked > 0) setScore(Math.min(100, Math.round(((totalTracked - mistakes.length + mastered) / (totalTracked + mastered)) * 100)));
    } catch {}
  }, []);

  return (
    <div className="rounded-2xl border border-emerald-500/30 bg-slate-950/90 p-3.5 shadow-lg">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Exam Readiness • {streak} Day Streak 🔥</p>
          <p className="mt-0.5 text-2xl font-extrabold text-white">{score}% <span className="text-xs font-normal text-slate-400">Mastery</span></p>
          <p className="mt-1 text-xs text-slate-300 truncate">Focus: <span className="text-emerald-300">{weakTopic}</span></p>
        </div>
        <Link href="/mistakes" className="shrink-0 rounded-xl bg-amber-400 px-3.5 py-2.5 text-center text-xs font-bold text-slate-950 shadow">
          ⚡ 5-Min Drill<br /><span className="text-[10px] font-medium">({dueCount} due)</span>
        </Link>
      </div>
    </div>
  );
}
