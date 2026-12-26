import { ParsedSlide } from './pptxParser';

export interface AttendanceRecord {
  name: string;
  role: string;
  joinedAt: string;
  durationMin: number;
}

const esc = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

async function toWordSafeJpegBase64(dataUrl?: string): Promise<string> {
  if (!dataUrl) return '';
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxW = 540;
      const scale = img.width > maxW ? maxW / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve('');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const out = canvas.toDataURL('image/jpeg', 0.8);
      resolve(out.split(',')[1] || '');
    };
    img.onerror = () => resolve('');
    img.src = dataUrl;
  });
}

function triggerMhtmlWordDownload(
  filename: string,
  bodyHtml: string,
  parts: { id: string; base64: string }[] = []
) {
  const boundary = '----=_NextPart_SALAM_CLASSROOM_001';
  const htmlDoc =
    '<html><head><meta charset="utf-8"><style>' +
    'body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111827;line-height:1.5;}' +
    'p{margin:0 0 8pt 0;}</style></head><body>' +
    bodyHtml +
    '</body></html>';

  const mhtmlLines = [
    'MIME-Version: 1.0',
    `Content-Type: multipart/related; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset="utf-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    htmlDoc,
  ];

  for (const part of parts) {
    mhtmlLines.push(
      `--${boundary}`,
      'Content-Type: image/jpeg',
      'Content-Transfer-Encoding: base64',
      `Content-Location: http://salam.local{part.id}.jpg`,
      '',
      part.base64
    );
  }
  mhtmlLines.push(`--${boundary}--`);

  const blob = new Blob(['\uFEFF' + mhtmlLines.join('\r\n')], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export async function downloadStudyPackDoc(opts: {
  title: string;
  roomCode: string;
  teacherName: string;
  slides: ParsedSlide[];
}) {
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const slideParts: string[] = [];
  const imageParts: { id: string; base64: string }[] = [];

  for (let idx = 0; idx < opts.slides.length; idx++) {
    const s = opts.slides[idx];
    const imgs = s.images?.length ? s.images : s.image ? [s.image] : [];
    const imgTags: string[] = [];
    for (let j = 0; j < imgs.length; j++) {
      const b64 = await toWordSafeJpegBase64(imgs[j]);
      if (b64) {
        const id = `slide_${idx + 1}_${j + 1}`;
        imageParts.push({ id, base64: b64 });
        imgTags.push(`<p><img src="http://salam.local{id}.jpg" width="460" /></p>`);
      }
    }
    const bulletsHtml = s.isExactVisual
      ? ''
      : (s.bullets || []).map((b) => `<p>&bull; ${esc(b)}</p>`).join('');
    slideParts.push(
      `<p><b>SLIDE ${idx + 1}: ${esc(s.title)}</b></p>` +
      imgTags.join('') +
      (bulletsHtml || (!imgTags.length ? '<p><i>[Visual slide — refer to class session]</i></p>' : '')) +
      '<p>&nbsp;</p>'
    );
  }

  const quizBlocks = opts.slides
    .filter((s) => s.quiz && s.quiz.options?.length)
    .map((s, idx) => {
      const q = s.quiz!;
      const ans = q.options[q.correctIndex] || q.options[0] || '';
      return `<p><b>Q${idx + 1}.</b> ${esc(q.question)}<br/><b>Answer:</b> ${esc(ans)}</p>`;
    })
    .join('');

  const html =
    `<p><b>${esc(opts.title.toUpperCase())}</b><br/>` +
    `Salam Classroom Studio &bull; Room ${esc(opts.roomCode)} &bull; Instructor: ${esc(opts.teacherName)} &bull; ${esc(dateStr)}</p>` +
    `<hr/><p><b>LECTURE NOTES, DIAGRAMS &amp; KEY CONCEPTS</b></p><p>&nbsp;</p>` +
    `${slideParts.join('')}<hr/><p><b>REVISION QUIZ &amp; VERIFIED ANSWERS</b></p><p>&nbsp;</p>` +
    `${quizBlocks || '<p>No quiz items recorded for this session.</p>'}`;

  triggerMhtmlWordDownload(`${opts.roomCode}_Study_Pack.doc`, html, imageParts);
}

export function downloadAttendanceRegisterDoc(opts: {
  title: string;
  roomCode: string;
  teacherName: string;
  records: AttendanceRecord[];
}) {
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const rows = opts.records
    .map(
      (r, idx) =>
        `<p><b>${idx + 1}. ${esc(r.name)}</b> &mdash; Role: ${esc(r.role)} | Joined: ${esc(r.joinedAt)} | Duration: ${Math.max(1, r.durationMin)} min | Status: <b>PRESENT</b></p>`
    )
    .join('');

  const html =
    `<p><b>OFFICIAL CLASS ATTENDANCE REGISTER</b><br/>` +
    `Session: ${esc(opts.title)} &bull; Room: ${esc(opts.roomCode)} &bull; Date: ${esc(dateStr)}<br/>` +
    `Lead Instructor: <b>${esc(opts.teacherName)}</b> &bull; Total Verified Participants: <b>${opts.records.length}</b></p><hr/><p>&nbsp;</p>` +
    `${rows || '<p>No participant records logged.</p>'}<p>&nbsp;</p><hr/>` +
    `<p><b>Instructor Signature:</b> ___________________________ &nbsp;&nbsp;&nbsp; <b>Date:</b> ${esc(dateStr)}</p>`;

  triggerMhtmlWordDownload(`${opts.roomCode}_Attendance_Register.doc`, html);
}
