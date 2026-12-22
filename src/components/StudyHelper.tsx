"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

const TOUR_STEPS = [
  { href: "/dashboard", match: "Exam Readiness", title: "Exam Readiness & 5-Min Drill", desc: "Track your daily study streak, mastery percentage, and launch a 5-minute drill from your missed questions." },
  { href: "/dashboard", match: "Education Type", title: "Past Papers & Audio Read-Aloud", desc: "Select your Education Type, Level, Subject, and Year—with built-in audio read-aloud and WhatsApp scorecards." },
  { href: "/group-battle", match: "", title: "5-Player Live Study Group", desc: "Compete with classmates or AI study partners in real time and earn the Champion Cup." },
  { href: "/timetable", match: "", title: "Offline Revision Timetable", desc: "Schedule your weekly reading slots so you stay consistent right up to exam day." },
  { href: "/mixed-practice", match: "", title: "Multi-Year Mixed Practice", desc: "Combine questions across multiple exam years and practice 100% offline." },
  { href: "/mistakes", match: "", title: "Automated Mistake Bank", desc: "Every missed question is stored here automatically so you can review and master weak areas." }
];

export default function StudyHelper() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
    useEffect(() => {
    document.querySelectorAll("[data-tour-active]").forEach((el) => {
      el.removeAttribute("data-tour-active");
      (el as HTMLElement).style.outline = "";
      (el as HTMLElement).style.boxShadow = "";
    });
    if (!open) { setSpeaking(false); return; }

    const step = TOUR_STEPS[idx];
    if (step.href) router.push(step.href);

    const advance = () => {
      if (idx + 1 < TOUR_STEPS.length) setIdx(idx + 1);
      else { setOpen(false); router.push("/dashboard"); }
    };

    const scrollTimer = setTimeout(() => {
      const target = step.match
        ? (Array.from(document.querySelectorAll("select, button, p, h2")).find((el) => el.textContent?.includes(step.match)) as HTMLElement | undefined)
        : undefined;
      if (target) {
        const box = (target.closest("div.rounded-2xl") as HTMLElement) || target;
        box.setAttribute("data-tour-active", "true");
        box.style.outline = "2px solid #fbbf24";
        box.style.boxShadow = "0 0 24px rgba(251,191,36,0.45)";
        box.scrollIntoView({ behavior: "smooth", block: "center" });
      } else window.scrollTo({ top: 140, behavior: "smooth" });
    }, 450);

    if (!muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const msg = new SpeechSynthesisUtterance(`${step.title}. ${step.desc}`);
      const voices = window.speechSynthesis.getVoices();
      const preferred = voices.find((v) => v.name.includes("Google UK English") || v.name.includes("Google US English"));
      if (preferred) msg.voice = preferred;
      msg.rate = 0.96;
      msg.onstart = () => setSpeaking(true);
      msg.onend = () => { setSpeaking(false); setTimeout(advance, 800); };
      window.speechSynthesis.speak(msg);
      return () => { clearTimeout(scrollTimer); window.speechSynthesis.cancel(); setSpeaking(false); };
    } else {
      const muteTimer = setTimeout(advance, 4500);
      return () => { clearTimeout(scrollTimer); clearTimeout(muteTimer); };
    }
  }, [open, idx, muted, router]);

  const progress = Math.round(((idx + 1) / TOUR_STEPS.length) * 100);

  return (
    <div className="fixed bottom-3 left-3 right-3 z-50 pointer-events-none sm:right-auto sm:w-[340px] font-sans">
      {open && (
        <div className="pointer-events-auto mb-2 overflow-hidden rounded-2xl border border-slate-700/90 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur-md">
          <div className="h-1 w-full bg-slate-800">
            <div className="h-full bg-gradient-to-r from-emerald-400 to-amber-400 transition-all duration-500" style={{ width: `${progress}%` }} />
          </div>
          <div className="p-3.5">
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span className="flex items-center gap-1.5 text-amber-400">
                <span className={`h-2 w-2 rounded-full ${speaking ? "animate-ping bg-emerald-400" : "bg-amber-400"}`} />
                PLATFORM TOUR • {idx + 1} OF {TOUR_STEPS.length}
              </span>
              <button onClick={() => setMuted(!muted)} className="text-slate-300 hover:text-white underline">{muted ? "Unmute" : "Mute"}</button>
            </div>
            <p className="mb-1 text-sm font-semibold tracking-tight text-white">{TOUR_STEPS[idx].title}</p>
            <p className="mb-3 text-xs leading-relaxed text-slate-300">{TOUR_STEPS[idx].desc}</p>
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {idx > 0 && <button onClick={() => setIdx(idx - 1)} className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200">← Back</button>}
                <button onClick={() => (idx + 1 < TOUR_STEPS.length ? setIdx(idx + 1) : (setOpen(false), router.push("/dashboard")))} className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-semibold text-slate-950">{idx + 1 === TOUR_STEPS.length ? "Finish" : "Next →"}</button>
              </div>
              <button onClick={() => { setOpen(false); window.speechSynthesis?.cancel(); }} className="rounded-lg px-2 py-1 text-xs text-slate-400 hover:text-white">End Tour</button>
            </div>
          </div>
        </div>
      )}
      <button onClick={() => (open ? (setOpen(false), window.speechSynthesis?.cancel()) : (setIdx(0), setOpen(true)))} className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-slate-900/95 px-3 py-1.5 text-[11px] font-semibold text-white shadow-lg backdrop-blur-md">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
        <span>{open ? "Close" : "Tour"}</span>
      </button>
    </div>
  );
}
