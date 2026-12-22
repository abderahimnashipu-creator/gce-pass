"use client";
import { useState } from "react";

interface ScorecardProps {
  subject: string;
  score: number;
  total: number;
  modeLabel?: string;
}

export default function ScorecardShare({ subject, score, total, modeLabel = "Paper 1 Practice" }: ScorecardProps) {
  const [busy, setBusy] = useState(false);
  const pct = total > 0 ? Math.round((score / total) * 100) : 0;
  const grade = pct >= 80 ? "A GRADE" : pct >= 70 ? "B GRADE" : pct >= 60 ? "C GRADE" : "KEEP PUSHING";

  const shareCard = async () => {
    setBusy(true);
    try {
      const c = document.createElement("canvas");
      c.width = 800; c.height = 460;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#020617"; ctx.fillRect(0, 0, 800, 460);
      ctx.strokeStyle = "#fbbf24"; ctx.lineWidth = 6; ctx.strokeRect(18, 18, 764, 424);
      ctx.fillStyle = "#10b981"; ctx.font = "bold 24px sans-serif"; ctx.fillText("GCE PASS CAMEROON • OFFICIAL SCORECARD", 48, 72);
      ctx.fillStyle = "#f8fafc"; ctx.font = "bold 36px sans-serif"; ctx.fillText(subject.slice(0, 32), 48, 145);
      ctx.fillStyle = "#94a3b8"; ctx.font = "22px sans-serif"; ctx.fillText(modeLabel, 48, 185);
      ctx.fillStyle = "#fbbf24"; ctx.font = "bold 88px sans-serif"; ctx.fillText(`${pct}%`, 48, 305);
      ctx.fillStyle = "#34d399"; ctx.font = "bold 28px sans-serif"; ctx.fillText(`${score} / ${total} Correct • ${grade}`, 48, 360);
      ctx.fillStyle = "#cbd5e1"; ctx.font = "18px sans-serif"; ctx.fillText("Practice Cameroon GCE Past Questions Offline • gce-pass.vercel.app", 48, 412);
            const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/png"));
      const msg = `🏆 I just scored ${pct}% (${score}/${total}) in ${subject} on GCE Pass Cameroon! Try the 14-day free trial: ${window.location.origin}`;

      if (blob && typeof navigator !== "undefined" && navigator.canShare) {
        const file = new File([blob], "gce-pass-scorecard.png", { type: "image/png" });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file], text: msg });
          setBusy(false);
          return;
        }
      }
      window.location.href = `whatsapp://send?text=${encodeURIComponent(msg)}`;
    } catch {}
    setBusy(false);
  };

  return (
    <button onClick={shareCard} disabled={busy} className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-amber-400 px-4 py-3 text-xs font-extrabold text-slate-950 shadow-lg">
      {busy ? "Generating Scorecard..." : "🏆 Share Official Scorecard on WhatsApp"}
    </button>
  );
}
