"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const TOUR_STEPS = [
  { href: "/dashboard", match: "Education Type", title: "1. Past Papers & Answers", desc: "Opening the Dashboard—pick your Education Type, Level, Subject, and Year to practice." },
  { href: "/group-battle", match: "", title: "2. 5-Player Study Group", desc: "Opening Study Group—practice live with friends or AI partners to win the Champion Cup." },
  { href: "/timetable", match: "", title: "3. Personal Timetable", desc: "Opening your Study Timetable—plan your daily revision schedule for exam day." },
  { href: "/mixed-practice", match: "", title: "4. Mixed Years Practice", desc: "Opening Mixed Years—shuffle up to 50 past questions across multiple years offline." },
  { href: "/mistakes", match: "", title: "5. My Mistake Bank", desc: "Opening Mistake Bank—every question you miss is saved here automatically to master." }
];

export default function StudyHelper() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(false);
    useEffect(() => {
    if (!open) return;
    const step = TOUR_STEPS[idx];
    if (step.href) router.push(step.href);

    const advance = () => {
      if (idx + 1 < TOUR_STEPS.length) setIdx(idx + 1);
      else { setOpen(false); router.push("/dashboard"); }
    };

    const scrollTimer = setTimeout(() => {
      const target = step.match
        ? (Array.from(document.querySelectorAll("select, button, h2")).find((el) => el.textContent?.includes(step.match)) as HTMLElement | undefined)
        : undefined;
      if (target) { target.style.outline = "3px solid #fbbf24"; target.scrollIntoView({ behavior: "smooth", block: "center" }); }
      else window.scrollTo({ top: 180, behavior: "smooth" });
    }, 500);

    if (!muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const msg = new SpeechSynthesisUtterance(`${step.title}. ${step.desc}`);
      msg.lang = "en-US";
      msg.onend = () => setTimeout(advance, 800);
      window.speechSynthesis.speak(msg);
      return () => { clearTimeout(scrollTimer); window.speechSynthesis.cancel(); };
    } else {
      const muteTimer = setTimeout(advance, 4500);
      return () => { clearTimeout(scrollTimer); clearTimeout(muteTimer); };
    }
  }, [open, idx, muted, router]);

  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-[285px] font-sans">
      {open && (
        <div className="mb-2 rounded-2xl border border-amber-400/60 bg-[#0D4A3A] p-3.5 text-white shadow-2xl">
          <div className="mb-1 flex items-center justify-between text-xs text-amber-300">
            <span>Live Tour ({idx + 1}/{TOUR_STEPS.length})</span>
            <button onClick={() => setMuted(!muted)} className="underline">{muted ? "Sound On" : "Mute"}</button>
          </div>
          <p className="mb-1 text-sm font-bold">{TOUR_STEPS[idx].title}</p>
          <p className="mb-3 text-xs leading-relaxed text-emerald-100">{TOUR_STEPS[idx].desc}</p>
          <div className="flex gap-2">
            <button onClick={() => (idx + 1 < TOUR_STEPS.length ? setIdx(idx + 1) : (setOpen(false), router.push("/dashboard")))} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#141A18]">Next →</button>
            <button onClick={() => { setOpen(false); window.speechSynthesis?.cancel(); }} className="rounded-lg bg-[#135C48] px-3 py-1.5 text-xs">Stop</button>
          </div>
        </div>
      )}
      <button onClick={() => (open ? (setOpen(false), window.speechSynthesis?.cancel()) : (setIdx(0), setOpen(true)))} className="flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-[#0D4A3A] px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <span>✨</span>
        <span>{open ? "Stop Tour" : "Tour App"}</span>
      </button>
    </div>
  );
}
