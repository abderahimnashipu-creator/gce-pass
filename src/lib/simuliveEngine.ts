export type SimuliveEvent =
  | { t: number; type: 'slide'; slide: number }
  | { t: number; type: 'laser'; laser: { x: number; y: number } | null }
  | { t: number; type: 'strokes'; blank: boolean; strokes: any[] }
  | { t: number; type: 'blank'; blankBoard: boolean }
  | { t: number; type: 'quiz'; quizOpen: boolean; quizRevealed?: boolean };

export interface SimuliveBundle {
  audioDataUrl?: string;
  durationSec: number;
  events: SimuliveEvent[];
}

export function encodeAudioBlobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Audio encode failed'));
    reader.readAsDataURL(blob);
  });
}

export function buildInviteShareText(opts: {
  title: string;
  roomCode: string;
  scheduledAt?: string;
  origin: string;
}) {
  const link = `${opts.origin}/classroom?code=${encodeURIComponent(opts.roomCode)}`;
  const whenLine = opts.scheduledAt
    ? `🗓️ Scheduled: ${new Date(opts.scheduledAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}\n`
    : '🔴 Live Now\n';
  return (
    `🎓 *SALAM CLASSROOM INVITATION*\n` +
    `📌 *${opts.title}*\n` +
    whenLine +
    `🔑 Room Code: *${opts.roomCode}*\n` +
    `👉 Join here: ${link}`
  );
}
