export interface ParsedSlide {
  title: string;
  bullets: string[];
  image?: string;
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
  let offset = 0;

  while (offset + 30 <= bytes.length) {
    if (view.getUint32(offset, true) !== 0x04034b50) break;
    const method = view.getUint16(offset + 8, true);
    const compSize = view.getUint32(offset + 18, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLen));
    const dataStart = offset + 30 + nameLen + extraLen;
    const raw = bytes.slice(dataStart, dataStart + compSize);
    offset = dataStart + compSize;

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
async function compressBlobToSharpWebP(blob: Blob, maxWidth = 1600, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = img.width > maxWidth ? maxWidth / img.width : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d');
      if (!ctx) return reject(new Error('No canvas context'));
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/webp', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image decode failed'));
    };
    img.src = url;
  });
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
    const shapes = Array.from(doc.getElementsByTagName('p:sp'));
    const lines: string[] = [];

    for (const sp of shapes) {
      const ph = sp.getElementsByTagName('p:ph')[0];
      if (ph?.getAttribute('type') === 'sldNum') continue;
      for (const p of Array.from(sp.getElementsByTagName('a:p'))) {
        const text = Array.from(p.getElementsByTagName('a:t'))
          .map((t) => t.textContent || '')
          .join('')
          .replace(/^[•\-\*\u2022\u25CF\s]+/, '')
          .trim();
        if (!text || /^\d+$/.test(text)) continue;
        lines.push(text);
      }
    }

    let image: string | undefined;
    const relPath = path.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    if (files[relPath]) {
      const relDoc = parser.parseFromString(decoder.decode(files[relPath]), 'application/xml');
      const imgRel = Array.from(relDoc.getElementsByTagName('Relationship')).find((r) =>
        (r.getAttribute('Type') || '').endsWith('/image')
      );
      const target = imgRel?.getAttribute('Target')?.replace('../', 'ppt/');
      if (target && files[target]) {
                image = await compressBlobToSharpWebP(new Blob([new Uint8Array(files[target]).buffer as ArrayBuffer]), 1600, 0.82);

      }
    }

    const title = lines[0] || `Slide ${slides.length + 1}`;
    const bullets = lines.slice(1);
    const bestFact = bullets.find((b) => b.length > 25) || bullets[0] || title;

    slides.push({
      title,
      bullets,
      image,
      quiz: {
        question: `Key takeaway from "${cleanWordCut(title, 65)}"?`,
        options: [cleanWordCut(bestFact, 120), 'Unrelated background detail', 'Opposite assumption', 'Not covered in this slide'],
        correctIndex: 0,
      },
    });
  }
  return slides;
}
export async function parsePdfAsExactSlides(
  file: File,
  onProgress?: (done: number, total: number) => void
): Promise<ParsedSlide[]> {
  const pdfjsCdn = ['https:', '', 'cloudflare.com', 'ajax', 'libs', 'pdf.js', '3.11.174', 'pdf.min.js'].join('/');
  const workerCdn = ['https:', '', 'cloudflare.com', 'ajax', 'libs', 'pdf.js', '3.11.174', 'pdf.worker.min.js'].join('/');

  if (!(window as unknown as Record<string, unknown>).pdfjsLib) {
    await new Promise<void>((resolve, reject) => {
      const s = document.createElement('script');
      s.src = pdfjsCdn;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error('Could not load PDF renderer'));
      document.head.appendChild(s);
    });
  }

  const pdfjsLib = (window as unknown as { pdfjsLib: any }).pdfjsLib;
  pdfjsLib.GlobalWorkerOptions.workerSrc = workerCdn;

  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const total = pdf.numPages;
  const slides: ParsedSlide[] = [];

  for (let i = 1; i <= total; i++) {
    const page = await pdf.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(2.4, 1600 / Math.max(baseVp.width, 1));
    const vp = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;

    const textContent = await page.getTextContent();
    const rawItems = (textContent.items as { str: string }[])
      .map((it) => it.str.trim())
      .filter((s) => s && !/^\d+$/.test(s));

    const title = rawItems[0] || `Slide ${i}`;
    const bullets = rawItems.slice(1, 8);
    slides.push({
      title,
      bullets,
      image: canvas.toDataURL('image/webp', 0.8),
      quiz: {
        question: `Key point on Slide ${i}: "${cleanWordCut(title, 60)}"?`,
        options: [cleanWordCut(bullets[0] || title, 120), 'Unrelated background detail', 'Opposite assumption', 'Not covered on this slide'],
        correctIndex: 0,
      },
    });
    onProgress?.(i, total);
  }
  return slides;
}
