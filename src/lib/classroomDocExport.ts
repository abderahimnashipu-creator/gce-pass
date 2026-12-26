import { ParsedSlide } from './pptxParser';

export interface AttendanceRecord {
  peerId: string;
  name: string;
  joinedAt: number;
  lastSeen: number;
}

export interface QARecord {
  name: string;
  text: string;
  time: string;
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerWordDownload(filename: string, innerHtml: string) {
  const docHtml = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://w3.org">
<head><meta charset="utf-8"><title>${escapeHtml(filename)}</title>
<style>
  body { font-family: Calibri, Arial, sans-serif; color: #1e293b; line-height: 1.5; margin: 28px; }
  .banner { background: #0f172a; color: #ffffff; padding: 18px 22px; border-left: 6px solid #f59e0b; margin-bottom: 20px; }
  .banner h1 { margin: 0 0 4px 0; font-size: 20pt; color: #ffffff; }
  .banner p { margin: 0; font-size: 10pt; color: #cbd5e1; }
  .card { border: 1px solid #cbd5e1; background: #f8fafc; padding: 14px 16px; margin-bottom: 14px; }
  .card h2 { margin: 0 0 8px 0; font-size: 13pt; color: #0f172a; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
  ul { margin: 6px 0 0 18px; padding: 0; }
  li { margin-bottom: 4px; font-size: 11pt; }
  table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10.5pt; }
  th { background: #0f172a; color: #ffffff; text-align: left; padding: 8px; border: 1px solid #0f172a; }
  td { padding: 7px 8px; border: 1px solid #cbd5e1; }
  .cert-box { border: 4px double #b45309; padding: 32px; text-align: center; background: #fffbeb; }
</style>
</head><body>${innerHtml}</body></html>`;

  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function downloadStudyPackDoc(opts: {
  title: string;
  roomCode: string;
  slides: ParsedSlide[];
  qaList?: QARecord[];
}) {
  const { title, roomCode, slides, qaList = [] } = opts;
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const slidesHtml = slides
    .map(
      (s, i) => `<div class="card">
        <h2>Slide ${i + 1}: ${escapeHtml(s.title)}</h2>
        ${s.image ? `<p><img src="${s.image}" style="max-width:460px;height:auto;border:1px solid #cbd5e1;" /></p>` : ''}
        <ul>${s.points.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul>
      </div>`
    )
    .join('');

  const quizRows = slides
    .filter((s) => s.quiz)
    .map(
      (s, i) => `<tr>
        <td>${i + 1}</td>
        <td>${escapeHtml(s.quiz!.question)}</td>
        <td><strong>${escapeHtml(s.quiz!.options[s.quiz!.answer] || '')}</strong></td>
      </tr>`
    )
    .join('');

  const qaHtml = qaList.length
    ? `<div class="card"><h2>Class Q&amp;A Highlights</h2><ul>${qaList
        .map((q) => `<li><strong>${escapeHtml(q.name)}</strong> (${escapeHtml(q.time)}): ${escapeHtml(q.text)}</li>`)
        .join('')}</ul></div>`
    : '';

  triggerWordDownload(
    `${title.replace(/[^a-z0-9]+/gi, '_')}_Study_Pack.doc`,
    `<div class="banner">
      <h1>${escapeHtml(title)}</h1>
      <p>Salam Classroom Studio • Room ${escapeHtml(roomCode)} • ${escapeHtml(dateStr)}</p>
    </div>
    ${slidesHtml}
    ${qaHtml}
    ${quizRows ? `<h2>Revision Quiz &amp; Verified Answers</h2><table><tr><th>#</th><th>Question</th><th>Correct Answer</th></tr>${quizRows}</table>` : ''}`
  );
}

export function downloadAttendanceDoc(opts: {
  title: string;
  roomCode: string;
  records: AttendanceRecord[];
}) {
  const { title, roomCode, records } = opts;
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const rows = records
    .map((r, i) => {
      const mins = Math.max(1, Math.round((r.lastSeen - r.joinedAt) / 60000));
      const joined = new Date(r.joinedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      return `<tr><td>${i + 1}</td><td><strong>${escapeHtml(r.name)}</strong></td><td>${escapeHtml(joined)}</td><td>${mins} min</td><td>Present</td></tr>`;
    })
    .join('');

  triggerWordDownload(
    `${roomCode}_Attendance_Register.doc`,
    `<div class="banner">
      <h1>Official Class Attendance Register</h1>
      <p>${escapeHtml(title)} • Room ${escapeHtml(roomCode)} • ${escapeHtml(dateStr)} • Total: ${records.length}</p>
    </div>
    <table><tr><th>#</th><th>Participant Name</th><th>Joined At</th><th>Duration</th><th>Status</th></tr>${rows}</table>`
  );
}

export function downloadCertificateDoc(opts: {
  studentName: string;
  title: string;
  roomCode: string;
}) {
  const { studentName, title, roomCode } = opts;
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  triggerWordDownload(
    `${studentName.replace(/[^a-z0-9]+/gi, '_')}_Certificate.doc`,
    `<div class="cert-box">
      <p style="letter-spacing:3px;color:#b45309;font-weight:bold;font-size:10pt;">SALAM CLASSROOM STUDIO • VERIFIED PARTICIPATION</p>
      <h1 style="font-size:24pt;color:#0f172a;margin:10px 0;">Certificate of Attendance</h1>
      <p style="font-size:11pt;color:#475569;">This certifies that</p>
      <h2 style="font-size:20pt;color:#0f172a;border-bottom:2px solid #f59e0b;display:inline-block;padding:4px 24px;">${escapeHtml(studentName)}</h2>
      <p style="font-size:11pt;color:#475569;margin-top:14px;">actively participated in the live interactive seminar</p>
      <h3 style="font-size:15pt;color:#0f172a;margin:6px 0 18px 0;">${escapeHtml(title)}</h3>
      <p style="font-size:10pt;color:#64748b;">Date: ${escapeHtml(dateStr)} &nbsp;|&nbsp; Verification Code: <strong>${escapeHtml(roomCode)}</strong></p>
    </div>`
  );
}
