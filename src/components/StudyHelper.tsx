"use client";
import { useState } from "react";

const HELP_TOPICS = [
  {
    q: "How does the 14-day free trial work?",
    a: "Sign up with your Cameroon phone number and a 4 to 6 digit PIN to unlock GCE O-Level, A-Level, and TVEE past papers free for 14 days."
  },
  {
    q: "How much does GCE Pass cost after the trial?",
    a: "It is 350 XAF per month or 2,100 XAF per year via MTN MoMo, and all downloaded papers work offline."
  },
  {
    q: "What study tools are included?",
    a: "You get Paper 1 timed practice, verified static answers, Mistake Bank, Study Groups, and a personal timetable."
  }
];

export default function StudyHelper() {
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(false);

  const speak = (text: string) => {
    if (muted || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const msg = new SpeechSynthesisUtterance(text);
    msg.lang = "en-US";
    window.speechSynthesis.speak(msg);
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) speak(HELP_TOPICS[idx].a);
    else if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  };

  const nextTopic = () => {
    const next = (idx + 1) % HELP_TOPICS.length;
    setIdx(next);
    speak(HELP_TOPICS[next].a);
  };

  return (
    <div className="fixed bottom-4 left-4 z-50 max-w-[270px] font-sans">
      {open && (
        <div className="mb-2 rounded-2xl border border-emerald-700 bg-[#0D4A3A] p-3.5 text-white shadow-xl">
          <div className="mb-1 flex items-center justify-between text-xs text-amber-300">
            <span>Quick Study Helper</span>
            <button onClick={() => setMuted(!muted)} className="underline">{muted ? "Sound On" : "Mute"}</button>
          </div>
          <p className="mb-1 text-sm font-semibold">{HELP_TOPICS[idx].q}</p>
          <p className="mb-3 text-xs leading-relaxed text-emerald-100">{HELP_TOPICS[idx].a}</p>
          <div className="flex gap-2">
            <button onClick={nextTopic} className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#141A18]">Next</button>
            <button onClick={toggle} className="rounded-lg bg-[#135C48] px-3 py-1.5 text-xs">Close</button>
          </div>
        </div>
      )}
      <button onClick={toggle} className="flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-[#0D4A3A] px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
        <span>🔊</span>
        <span>{open ? "Hide" : "Quick Guide"}</span>
      </button>
    </div>
  );
}
