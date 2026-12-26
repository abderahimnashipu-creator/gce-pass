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

function triggerWordDownload(filename: string, bodyHtml: string) {
  const docHtml =
    '\uFEFF' +
    '<html xmlns:o="urn:schemas-microsoft-com:office:office" ' +
    'xmlns:w="urn:schemas-microsoft-com:office:word" ' +
    'xmlns="http://w3.org">' +
    '<head><meta charset="utf-8"><title>' + esc(filename) + '</title>' +
    '<style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt;color:#111827;line-height:1.45;}' +
    'table{border-collapse:collapse;width:100%;}th,td{vertical-align:top;}</style></head>' +
    '<body>' + bodyHtml + '</body></html>';

  const blob = new Blob([docHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export function downloadStudyPackDoc(opts: {
  title: string;
  roomCode: string;
  teacherName: string;
  slides: ParsedSlide[];
}) {
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const slideBlocks = opts.slides
    .map((s, idx) => {
      const items = (s.bullets || []).map((b) => `<li>${esc(b)}</li>`).join('');
      return (
        `<p><b>Slide ${idx + 1}: ${esc(s.title)}</b></p>` +
        (items ? `<ul>${items}</ul>` : '<p><i>Visual slide — refer to class presentation.</i></p>') +
        '<br/>'
      );
    })
    .join('');

  const quizRows = opts.slides
    .filter((s) => s.quiz && s.quiz.options?.length)
    .map((s, idx) => {
      const q = s.quiz!;
      const ans = q.options[q.correctIndex] || q.options[0] || '';
      return `<tr><td><b>${idx + 1}</b></td><td>${esc(q.question)}</td><td><b>${esc(ans)}</b></td></tr>`;
    })
    .join('');

  const html =
    `<table border="1" cellpadding="10" cellspacing="0" bgcolor="#0F172A">` +
    `<tr><td><font color="#FBBF24" size="4"><b>${esc(opts.title)}</b></font><br/>` +
    `<font color="#E2E8F0" size="2">Salam Classroom Studio &bull; Room ${esc(opts.roomCode)} &bull; Instructor: ${esc(opts.teacherName)} &bull; ${esc(dateStr)}</font></td></tr></table><br/>` +
    `<h3>Lecture Notes &amp; Key Concepts</h3>${slideBlocks}<hr/><br/>` +
    `<h3>Revision Quiz &amp; Verified Answers</h3>` +
    `<table border="1" cellpadding="7" cellspacing="0">` +
    `<tr bgcolor="#E2E8F0"><th width="8%">#</th><th width="52%">Question</th><th width="40%">Verified Answer</th></tr>` +
    `${quizRows || '<tr><td colspan="3">No quiz items recorded for this session.</td></tr>'}</table>`;

  triggerWordDownload(`${opts.roomCode}_Study_Pack.doc`, html);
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
        `<tr><td>${idx + 1}</td><td><b>${esc(r.name)}</b></td><td>${esc(r.role)}</td>` +
        `<td>${esc(r.joinedAt)}</td><td>${Math.max(1, r.durationMin)} min</td><td>Present</td></tr>`
    )
    .join('');

  const html =
    `<table border="1" cellpadding="10" cellspacing="0" bgcolor="#0F172A">` +
    `<tr><td><font color="#FBBF24" size="4"><b>OFFICIAL CLASS ATTENDANCE REGISTER</b></font><br/>` +
    `<font color="#E2E8F0" size="2">${esc(opts.title)} &bull; Room ${esc(opts.roomCode)} &bull; ${esc(dateStr)}</font></td></tr></table><br/>` +
    `<p><b>Lead Instructor:</b> ${esc(opts.teacherName)} &nbsp;|&nbsp; <b>Total Verified Participants:</b> ${opts.records.length}</p><br/>` +
    `<table border="1" cellpadding="7" cellspacing="0">` +
    `<tr bgcolor="#E2E8F0"><th width="7%">#</th><th width="33%">Participant Full Name</th><th width="16%">Role</th><th width="16%">Joined At</th><th width="14%">Duration</th><th width="14%">Status</th></tr>` +
    `${rows || '<tr><td colspan="6">No participant records logged.</td></tr>'}</table><br/><br/>` +
    `<p><b>Instructor Signature:</b> ___________________________ &nbsp;&nbsp;&nbsp; <b>Date:</b> ${esc(dateStr)}</p>`;

  triggerWordDownload(`${opts.roomCode}_Attendance_Register.doc`, html);
}
export function downloadCertificateDoc(opts: {
  studentName: string;
  title: string;
  roomCode: string;
  teacherName: string;
  durationMin?: number;
}) {
  const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
  const certId = `CERT-${opts.roomCode}-${new Date().getFullYear()}`;
  const mins = Math.max(1, opts.durationMin || 15);

  const html =
    `<table border="4" bordercolor="#0F172A" cellpadding="6" cellspacing="0" width="100%"><tr><td>` +
    `<table border="1" bordercolor="#B45309" cellpadding="18" cellspacing="0" width="100%" bgcolor="#FFFDF7">` +
    `<tr><td align="center">` +
    `<p><font color="#B45309" size="2"><b>SALAM CLASSROOM STUDIO &bull; ACADEMIC &amp; EXECUTIVE TRAINING DIVISION</b></font></p>` +
    `<p><font color="#0F172A" size="6"><b>CERTIFICATE OF ATTENDANCE</b></font></p>` +
    `<p><font color="#475569" size="2">Document Verification ID: <b>${esc(certId)}</b></font></p>` +
    `<hr width="60%"/><br/>` +
    `<p><font color="#334155" size="3">This is to formally certify that</font></p>` +
    `<p><font color="#0F172A" size="6"><b><u>&nbsp;&nbsp;${esc(opts.studentName)}&nbsp;&nbsp;</u></b></font></p><br/>` +
    `<p><font color="#334155" size="3">has actively attended and completed the live interactive academic session on</font></p>` +
    `<p><font color="#065F46" size="4"><b>&ldquo;${esc(opts.title)}&rdquo;</b></font></p><br/>` +
    `<table border="1" bordercolor="#CBD5E1" cellpadding="7" cellspacing="0" width="85%" bgcolor="#FFFFFF">` +
    `<tr bgcolor="#F1F5F9"><td align="center"><b>Session Date</b></td><td align="center"><b>Room Reference</b></td><td align="center"><b>Verified Duration</b></td></tr>` +
    `<tr><td align="center">${esc(dateStr)}</td><td align="center">${esc(opts.roomCode)}</td><td align="center">${mins} Minutes</td></tr>` +
    `</table><br/><br/>` +
    `<table border="0" cellpadding="8" cellspacing="0" width="90%"><tr>` +
    `<td width="50%" align="center"><b>${esc(opts.teacherName)}</b><br/>____________________________<br/><font size="2" color="#475569">Lead Instructor / Session Facilitator</font></td>` +
    `<td width="50%" align="center"><b>Salam Classroom Registry</b><br/>____________________________<br/><font size="2" color="#475569">Verified Digital Attendance Record</font></td>` +
    `</tr></table>` +
    `</td></tr></table></td></tr></table>`;

  const safeName = opts.studentName.replace(/[^a-zA-Z0-9_-]+/g, '_');
  triggerWordDownload(`${opts.roomCode}_Certificate_${safeName}.doc`, html);
}
