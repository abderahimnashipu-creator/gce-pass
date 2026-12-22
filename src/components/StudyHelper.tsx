"use client";
import { useState, useEffect } from "react";

const TOUR_STEPS = [
  { match: "Study Group", title: "5-Player Study Group", desc: "Practice live with friends or AI partners and win the Champion Cup." },
  { match: "Timetable", title: "Personal Study Timetable", desc: "Plan your daily revision schedule and stay on track for exam day." },
  { match: "Mixed Years", title: "Mixed Years Practice", desc: "Shuffle up to 50 past questions across multiple years offline." },
  { match: "Mistake Bank", title: "My Mistake Bank", desc: "Every question you miss is saved here automatically so you can master it." },
  { match: "Select Your Past Paper", title: "Past Papers & Answers", desc: "Pick your Education Type, Level, Subject, and Year to start practicing." }
];

export default function StudyHelper() {
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(false);
    useEffect(() => {
    document.querySelectorAll("[data-tour-active]").forEach((el) => {
      el.removeAttribute("data-tour-active");
      (el as HTMLElement).style.outline = "";
      (el as HTMLElement).style.boxShadow = "";
      (el as HTMLElement).style.transition = "";
    });
    if (!open) return;

    const target = Array.from(document.querySelectorAll("a, button, h2, h3")).find((el) =>
      el.textContent?.includes(TOUR_STEPS[idx].match)
    ) as HTMLElement | undefined;

    if (target) {
      target.setAttribute("data-tour-active", "true");
      target.style.transition = "all 0.3s ease";
      target.style.outline = "3px solid #fbbf24";
      target.style.boxShadow = "0 0 20px rgba(251,191,36,0.75)";
      target.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (!muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const msg = new SpeechSynthesisUtterance(`${TOUR_STEPS[idx].title}. ${TOUR_STEPS[idx].desc}`);
      msg.lang = "en-US";
      window.speechSynthesis.speak(msg);
    }
  }, [open, idx, muted]);

  const closeTour = () => {
    setOpen(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-[270px] font-sans">
      {open && (
        <div className="mb-2 rounded-2xl border border-amber-400/60 bg-[#0D4A3A] p-3.5 text-white shadow-2xl">
          <div className="mb-1 flex items-center justify-between text-xs text-amber-300">
            <span>Step {idx + 1} of {TOUR_STEPS.length}</span>
            <button onClick={() => setMuted(!muted)} className="underline">{muted ? "Sound On" : "Mute"}</button>
          </div>
          <p className="mb-1 text-sm font-bold">{TOUR_STEPS[idx].title}</p>
          <p className="mb-3 text-xs leading-relaxed text-emerald-100">{TOUR_STEPS[idx].desc}</p>
          <div className="flex gap-2">
            <button onClick={() => setIdx((idx + 1) % TOUR_STEPS.length)} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#141A18]">Next Feature →</button>
            <button onClick={closeTour} className="rounded-lg bg-[#135C48] px-3 py-1.5 text-xs">Done</button>
          </div>
        </div>
      )}
      <button onClick={() => (open ? closeTour() : (setIdx(0), setOpen(true)))} className="flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-[#0D4A3A] px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <span>✨</span>
        <span>{open ? "Stop Tour" : "Tour App"}</span>
      </button>
    </div>
  );
}
