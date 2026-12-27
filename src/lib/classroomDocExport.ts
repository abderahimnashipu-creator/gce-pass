import { ParsedSlide } from './pptxParser';

export interface AttendanceRecord {
  name: string;
  role: string;
  joinedAt: string;
  durationMin: number;
  distanceM?: number;
  geoNote?: string;
  status?: 'PRESENT' | 'ABSENT';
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

  const host = ['salam', 'local'].join('.');
  for (const part of parts) {
    mhtmlLines.push(
      `--${boundary}`,
      'Content-Type: image/jpeg',
      'Content-Transfer-Encoding: base64',
      `Content-Location: http://${host}/${part.id}.jpg`,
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
  const host = ['salam', 'local'].join('.');

  for (let idx = 0; idx < opts.slides.length; idx++) {
    const s = opts.slides[idx];
    const imgs = s.images?.length ? s.images : s.image ? [s.image] : [];
    const imgTags: string[] = [];
    for (let j = 0; j < imgs.length; j++) {
      const b64 = await toWordSafeJpegBase64(imgs[j]);
      if (b64) {
        const id = `slide_${idx + 1}_${j + 1}`;
        imageParts.push({ id, base64: b64 });
        imgTags.push(`<p><img src="http://${host}/${id}.jpg" width="460" /></p>`);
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
  geoRequired?: boolean;
}) {
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const presentCount = opts.records.filter((r) => (r.status || 'PRESENT') === 'PRESENT').length;
  const rows = opts.records
    .map((r, idx) => {
      const st = r.status || 'PRESENT';
      const geoTag = r.geoNote ? ` | Location: ${esc(r.geoNote)}` : '';
      return (
        `<p><b>${idx + 1}. ${esc(r.name)}</b> &mdash; Role: ${esc(r.role)} | Joined: ${esc(r.joinedAt)} | Duration: ${Math.max(1, r.durationMin)} min${geoTag} | Status: <b>${st}</b></p>`
      );
    })
    .join('');

  const html =
    `<p><b>OFFICIAL CLASS ATTENDANCE REGISTER${opts.geoRequired ? ' (GPS CAMPUS VERIFIED &le;300m)' : ''}</b><br/>` +
    `Session: ${esc(opts.title)} &bull; Room: ${esc(opts.roomCode)} &bull; Date: ${esc(dateStr)}<br/>` +
    `Lead Instructor: <b>${esc(opts.teacherName)}</b> &bull; Present: <b>${presentCount}</b> / Total Joined: <b>${opts.records.length}</b></p><hr/><p>&nbsp;</p>` +
    `${rows || '<p>No participant records logged.</p>'}<p>&nbsp;</p><hr/>` +
    `<p><b>Instructor Signature:</b> ___________________________ &nbsp;&nbsp;&nbsp; <b>Date:</b> ${esc(dateStr)}</p>`;

  triggerMhtmlWordDownload(`${opts.roomCode}_Attendance_Register.doc`, html);
}
export function downloadCertificateDoc(opts: {
  studentName: string;
  title: string;
  roomCode: string;
  teacherName: string;
  durationMin?: number;
}) {
  const canvas = document.createElement('canvas');
  canvas.width = 1400;
  canvas.height = 980;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#090D16';
  ctx.fillRect(0, 0, 1400, 980);

  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 10;
  ctx.strokeRect(36, 36, 1328, 908);

  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 2;
  ctx.strokeRect(54, 54, 1292, 872);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#10B981';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('SALAM CLASSROOM STUDIO  •  ACADEMIC & EXECUTIVE DIVISION', 700, 125);

  ctx.fillStyle = '#FBBF24';
  ctx.font = 'bold 58px sans-serif';
  ctx.fillText('CERTIFICATE OF ATTENDANCE', 700, 205);

  const certId = `CERT-${opts.roomCode}-${new Date().getFullYear()}`;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '22px monospace';
  ctx.fillText(`VERIFICATION ID: ${certId}`, 700, 250);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '28px sans-serif';
  ctx.fillText('This is to formally certify that', 700, 335);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 62px sans-serif';
  ctx.fillText(opts.studentName.toUpperCase(), 700, 420);

  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(320, 442);
  ctx.lineTo(1080, 442);
  ctx.stroke();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '26px sans-serif';
  ctx.fillText('has actively attended and completed the live interactive academic session on', 700, 505);

  ctx.fillStyle = '#34D399';
  ctx.font = 'bold 34px sans-serif';
  const cleanTitle = opts.title.length > 58 ? opts.title.slice(0, 55) + '...' : opts.title;
  ctx.fillText(`“${cleanTitle}”`, 700, 565);

  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const mins = Math.max(1, opts.durationMin || 15);
  ctx.fillStyle = '#111827';
  ctx.fillRect(180, 620, 1040, 96);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(180, 620, 1040, 96);

  ctx.fillStyle = '#FBBF24';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(`DATE: ${dateStr}     |     ROOM: ${opts.roomCode}     |     DURATION: ${mins} MIN`, 700, 676);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 26px sans-serif';
  ctx.fillText(opts.teacherName, 410, 815);
  ctx.fillText('Salam Classroom Registry', 990, 815);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '20px sans-serif';
  ctx.fillText('Lead Instructor / Facilitator', 410, 850);
  ctx.fillText('Verified Digital Attendance Record', 990, 850);

  const link = document.createElement('a');
  const safeName = opts.studentName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  link.download = `${opts.roomCode}_Certificate_${safeName}.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
