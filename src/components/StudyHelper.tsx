"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";

const GUIDE_ITEMS = [
  { keys: ["paper", "exam", "start", "trial"], href: "/dashboard", title: "Past Papers & Free Trial", text: "Welcome to GCE Pass. Pick your Education Type, Level, Subject, and Year to practice with verified answers—free for 14 days." },
  { keys: ["group", "battle", "friend", "play"], href: "/group-battle", title: "5-Player Study Group", text: "Here is Study Group, where up to 5 students or AI partners compete live for the Champion Cup." },
  { keys: ["time", "schedule", "plan"], href: "/timetable", title: "Study Timetable", text: "In your Timetable, organize your weekly reading slots so you stay ready for exam day." },
  { keys: ["mix", "year", "offline"], href: "/mixed-practice", title: "Mixed Years Offline", text: "Mixed Years shuffles up to 50 questions across multiple years and works 100% offline." },
  { keys: ["mistake", "bank", "wrong", "price", "pay", "cost"], href: "/mistakes", title: "Mistake Bank & Plans", text: "Every missed question saves to Mistake Bank automatically. Full access is just 350 francs monthly or 2,100 francs yearly." }
];

export default function StudyHelper() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [muted, setMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const [caption, setCaption] = useState("");
    const runStep = useCallback((stepIndex: number, autoAdvance: boolean) => {
    const item = GUIDE_ITEMS[stepIndex];
    setIdx(stepIndex);
    setCaption(item.title);
    if (item.href) router.push(item.href);

    setTimeout(() => window.scrollTo({ top: 150, behavior: "smooth" }), 400);

    if (!muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const msg = new SpeechSynthesisUtterance(item.text);
      const v = window.speechSynthesis.getVoices().find((x) => x.name.includes("Google UK English") || x.name.includes("Google US English"));
      if (v) msg.voice = v;
      msg.rate = 0.96;
      msg.onend = () => {
        if (autoAdvance && stepIndex + 1 < GUIDE_ITEMS.length) setTimeout(() => runStep(stepIndex + 1, true), 700);
        else if (autoAdvance) { setOpen(false); router.push("/dashboard"); }
      };
      window.speechSynthesis.speak(msg);
    } else if (autoAdvance) {
      setTimeout(() => (stepIndex + 1 < GUIDE_ITEMS.length ? runStep(stepIndex + 1, true) : (setOpen(false), router.push("/dashboard"))), 4500);
    }
  }, [muted, router]);

  useEffect(() => () => { if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const listenVoice = () => {
    const SR = typeof window !== "undefined" && ((window as unknown as { webkitSpeechRecognition?: new () => { lang: string; start: () => void; onresult: (e: { results: { transcript: string }[][] }) => void; onend: () => void } }).webkitSpeechRecognition);
    if (!SR) { runStep((idx + 1) % GUIDE_ITEMS.length, false); return; }
    window.speechSynthesis?.cancel();
    const rec = new SR();
    rec.lang = "en-US";
    setListening(true);
    setCaption("Listening...");
    rec.onresult = (e) => {
      const said = e.results[0][0].transcript.toLowerCase();
      const found = GUIDE_ITEMS.findIndex((g) => g.keys.some((k) => said.includes(k)));
      runStep(found >= 0 ? found : (idx + 1) % GUIDE_ITEMS.length, false);
    };
    rec.onend = () => setListening(false);
    rec.start();
  };

  if (!open) {
    return (
      <button onClick={() => { setOpen(true); runStep(0, true); }} className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full border border-slate-700 bg-[#0b1528]/95 px-4 py-2.5 text-xs font-semibold text-white shadow-xl backdrop-blur-md">
        <span className="h-2 w-2 rounded-full bg-amber-400" />
        <span>STUDY GUIDE</span>
      </button>
    );
  }

  return (
    <div className="fixed bottom-16 left-3 right-3 z-50 mx-auto max-w-md rounded-2xl border border-slate-700/90 bg-[#0b1528]/95 p-3 text-white shadow-2xl backdrop-blur-md font-sans">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${listening ? "animate-pulse bg-emerald-500 text-slate-950" : "bg-sky-500/20 text-sky-400"}`}>👤</span>
          <div className="truncate">
            <p className="text-[11px] font-bold tracking-wider text-slate-300 uppercase">STUDY GUIDE</p>
            <p className="truncate text-xs text-amber-300">{caption}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button onClick={listenVoice} aria-label="Speak question" className={`flex h-8 w-8 items-center justify-center rounded-full border ${listening ? "border-emerald-400 bg-emerald-500 text-slate-950" : "border-slate-700 bg-slate-800/90 text-slate-200"}`}>🎤</button>
          <button onClick={() => { setMuted(!muted); window.speechSynthesis?.cancel(); }} aria-label="Toggle sound" className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-800/90 text-slate-200">{muted ? "🔇" : "🔊"}</button>
          <button onClick={() => { setOpen(false); window.speechSynthesis?.cancel(); }} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-800/90 text-slate-200">✕</button>
        </div>
      </div>
      <div className="mt-2.5 flex items-center gap-2">
        <button onClick={() => runStep((idx + 1) % GUIDE_ITEMS.length, false)} className="rounded-full border border-slate-700 bg-slate-800/90 px-3 py-1 text-xs font-medium text-slate-200 hover:border-amber-400">Another question</button>
        <button onClick={() => runStep(0, true)} className="rounded-full border border-amber-400/50 bg-amber-400/10 px-3 py-1 text-xs font-medium text-amber-300">Auto-tour all</button>
      </div>
    </div>
  );
}
