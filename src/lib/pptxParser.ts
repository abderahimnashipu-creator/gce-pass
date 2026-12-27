export interface ParsedSlide {
  title: string;
  bullets: string[];
  image?: string;
  images?: string[];
  isExactVisual?: boolean;
  quiz?: {
    question: string;
    options: string[];
    correctIndex: number;
  };
}

const cleanWordCut = (txt: string, max = 120): string => {
  const clean = txt.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max).replace(/\s+\S*$/, '') + '...';
};

async function unzipNative(buffer: ArrayBuffer): Promise<Record<string, Uint8Array>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const files: Record<string, Uint8Array> = {};

  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) return files;

  const cdEntries = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();

  for (let i = 0; i < cdEntries && cdOffset + 46 <= bytes.length; i++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);
    const name = decoder.decode(bytes.slice(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const lNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen;
    const raw = bytes.slice(dataStart, dataStart + compSize);

    if (method === 0) {
      files[name] = raw;
    } else if (method === 8) {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(raw);
      writer.close();
      const out = await new Response(ds.readable).arrayBuffer();
      files[name] = new Uint8Array(out);
    }
  }
  return files;
}
export async function compressBlobToSharpWebP(blob: Blob, maxWidth = 1400, quality = 0.8): Promise<string | undefined> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(undefined);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/webp', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(undefined);
    };
    img.src = url;
  });
}

const buildSlideQuiz = (title: string, bullets: string[]) => {
  const candidates = bullets.filter((b) => b.length >= 35 && !b.includes(' | ') && !/[:;]$/.test(b.trim()));
  if (candidates.length === 0) return undefined;
  return {
    question: `Key takeaway from "${cleanWordCut(title, 65)}"?`,
    options: [
      cleanWordCut(candidates[0], 125),
      'Unrelated background observation',
      'Opposite experimental outcome',
      'Not discussed in this section',
    ],
    correctIndex: 0,
  };
};

export async function parseDocxFile(file: File): Promise<ParsedSlide[]> {
  const files = await unzipNative(await file.arrayBuffer());
  if (!files['word/document.xml']) throw new Error('Invalid .docx file.');
  const decoder = new TextDecoder();
  const parser = new DOMParser();
  const doc = parser.parseFromString(decoder.decode(files['word/document.xml']), 'application/xml');

  const paras = Array.from(doc.getElementsByTagName('w:p'))
    .map((p) => Array.from(p.getElementsByTagName('w:t')).map((t) => t.textContent || '').join('').trim())
    .filter(Boolean);

  const mediaKeys = Object.keys(files).filter((k) => /^word\/media\/.+\.(png|jpe?g|webp|gif)$/i.test(k));
  const mediaImages: string[] = [];
  for (const mk of mediaKeys.slice(0, 8)) {
    const buf = new Uint8Array(files[mk]).buffer as ArrayBuffer;
    const comp = await compressBlobToSharpWebP(new Blob([buf]), 1400, 0.8);
    if (comp) mediaImages.push(comp);
  }

  const slides: ParsedSlide[] = [];
  for (let i = 0; i < paras.length; i += 6) {
    const chunk = paras.slice(i, i + 6);
    const title = chunk[0] || `Section ${slides.length + 1}`;
    const bullets = chunk.slice(1);
    const img = mediaImages[slides.length];
    slides.push({
      title,
      bullets,
      image: img,
      images: img ? [img] : [],
      quiz: buildSlideQuiz(title, bullets),
    });
  }
  return slides.length ? slides : [{ title: file.name.replace(/\.docx$/i, ''), bullets: ['Empty Word document'] }];
}
export async function parsePptxFile(file: File): Promise<ParsedSlide[]> {
  const files = await unzipNative(await file.arrayBuffer());
  const decoder = new TextDecoder();
  const parser = new DOMParser();
  const slidePaths = Object.keys(files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));

  const slides: ParsedSlide[] = [];
  for (const path of slidePaths) {
    const doc = parser.parseFromString(decoder.decode(files[path]), 'application/xml');
    const sldNumTexts = new Set<string>();
    for (const sp of Array.from(doc.getElementsByTagName('p:sp'))) {
      if (sp.getElementsByTagName('p:ph')[0]?.getAttribute('type') === 'sldNum') {
        sldNumTexts.add(sp.textContent?.trim() || '');
      }
    }

    const lines: string[] = [];
    for (const p of Array.from(doc.getElementsByTagName('a:p'))) {
      const text = Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '').join('').replace(/^[•\-\*\u2022\u25CF\s]+/, '').trim();
      if (!text || /^\d+$/.test(text) || sldNumTexts.has(text)) continue;
      if (lines[lines.length - 1] !== text) lines.push(text);
    }

    const images: string[] = [];
    const relPath = path.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    if (files[relPath]) {
      const relDoc = parser.parseFromString(decoder.decode(files[relPath]), 'application/xml');
      const imgRels = Array.from(relDoc.getElementsByTagName('Relationship')).filter((r) => (r.getAttribute('Type') || '').endsWith('/image'));
      for (const rel of imgRels.slice(0, 6)) {
        const target = rel.getAttribute('Target')?.replace('../', 'ppt/');
        if (!target || !files[target] || !/\.(png|jpe?g|webp|gif)$/i.test(target)) continue;
        const buf = new Uint8Array(files[target]).buffer as ArrayBuffer;
        const compressed = await compressBlobToSharpWebP(new Blob([buf]), 1400, 0.8);
        if (compressed) images.push(compressed);
      }
    }

    const title = lines[0] || `Slide ${slides.length + 1}`;
    const bullets = lines.slice(1);
    slides.push({ title, bullets, image: images[0], images, quiz: buildSlideQuiz(title, bullets) });
  }
  return slides;
}

export async function parsePdfAsExactSlides(file: File, onProgress?: (done: number, total: number) => void): Promise<ParsedSlide[]> {
  const cdns = [
    { lib: ['https:', '', 'unpkg.com', 'pdfjs-dist@3.11.174', 'build', 'pdf.min.js'].join('/'), worker: ['https:', '', 'unpkg.com', 'pdfjs-dist@3.11.174', 'build', 'pdf.worker.min.js'].join('/') },
    { lib: ['https:', '', 'cdn.jsdelivr.net', 'npm', 'pdfjs-dist@3.11.174', 'build', 'pdf.min.js'].join('/'), worker: ['https:', '', 'cdn.jsdelivr.net', 'npm', 'pdfjs-dist@3.11.174', 'build', 'pdf.worker.min.js'].join('/') },
  ];
  let activeWorker = cdns[0].worker;
  if (!(window as unknown as Record<string, unknown>).pdfjsLib) {
    let loaded = false;
    for (const c of cdns) {
      try {
        await new Promise<void>((resolve, reject) => {
          const s = document.createElement('script');
          s.src = c.lib;
          s.crossOrigin = 'anonymous';
          s.onload = () => resolve();
          s.onerror = () => reject(new Error('CDN failed'));
          document.head.appendChild(s);
        });
        activeWorker = c.worker;
        loaded = true;
        break;
      } catch {}
    }
    if (!loaded) throw new Error('Check internet connection and retry PDF upload.');
  }
  const pdfjsLib = (window as unknown as { pdfjsLib: any }).pdfjsLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc = activeWorker;
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const total = pdf.numPages;
  const slides: ParsedSlide[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(2.2, 1400 / Math.max(baseVp.width, 1));
    const vp = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
    const textContent = await page.getTextContent();
    const rawItems = (textContent.items as { str: string }[]).map((it) => it.str.trim()).filter((s) => s && !/^\d+$/.test(s));
    const title = rawItems[0] || `Slide ${i}`;
    const bullets = rawItems.slice(1, 10);
    const imgData = canvas.toDataURL('image/webp', 0.8);
    slides.push({ title, bullets, image: imgData, images: [imgData], isExactVisual: true, quiz: buildSlideQuiz(title, bullets) });
    onProgress?.(i, total);
  }
  return slides;
}
export async function parseSpreadsheetFile(file: File): Promise<ParsedSlide[]> {
  const cleanName = file.name.replace(/\.(xlsx|csv)$/i, '');
  if (file.name.toLowerCase().endsWith('.csv')) {
    const text = await file.text();
    const rows = text.split(/\r?\n/).map((r) => r.split(',').map((c) => c.trim()).filter(Boolean).join(' | ')).filter(Boolean);
    const slides: ParsedSlide[] = [];
    for (let i = 0; i < rows.length; i += 10) {
      slides.push({ title: `${cleanName} (Rows ${i + 1}–${Math.min(rows.length, i + 10)})`, bullets: rows.slice(i, i + 10) });
    }
    return slides.length ? slides : [{ title: cleanName, bullets: ['Empty CSV file'] }];
  }

  const files = await unzipNative(await file.arrayBuffer());
  const decoder = new TextDecoder();
  const parser = new DOMParser();
  const shared: string[] = [];
  if (files['xl/sharedStrings.xml']) {
    const ssDoc = parser.parseFromString(decoder.decode(files['xl/sharedStrings.xml']), 'application/xml');
    Array.from(ssDoc.getElementsByTagName('si')).forEach((si) => {
      shared.push(Array.from(si.getElementsByTagName('t')).map((t) => t.textContent || '').join(''));
    });
  }

  const sheetKey = Object.keys(files).find((k) => /^xl\/worksheets\/sheet\d+\.xml$/.test(k));
  if (!sheetKey) throw new Error('No worksheet found in Excel file.');
  const shDoc = parser.parseFromString(decoder.decode(files[sheetKey]), 'application/xml');
  const rows: string[] = [];
  Array.from(shDoc.getElementsByTagName('row')).forEach((row) => {
    const vals = Array.from(row.getElementsByTagName('c')).map((c) => {
      const t = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent || '';
      return t === 's' ? shared[Number(v)] || '' : v;
    }).filter(Boolean);
    if (vals.length) rows.push(vals.join(' | '));
  });

  const slides: ParsedSlide[] = [];
  for (let i = 0; i < rows.length; i += 10) {
    slides.push({ title: `${cleanName} (Rows ${i + 1}–${Math.min(rows.length, i + 10)})`, bullets: rows.slice(i, i + 10) });
  }
  return slides.length ? slides : [{ title: cleanName, bullets: ['Empty Excel sheet'] }];
}
