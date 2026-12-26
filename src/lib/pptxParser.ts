import JSZip from 'jszip';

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
  const zip = await JSZip.loadAsync(file);
  const slidePaths = Object.keys(zip.files)
    .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
    .sort((a, b) => Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0));

  const parser = new DOMParser();
  const slides: ParsedSlide[] = [];

  for (const path of slidePaths) {
    const xmlText = await zip.files[path].async('text');
    const doc = parser.parseFromString(xmlText, 'application/xml');
    const shapes = Array.from(doc.getElementsByTagName('p:sp'));
    const lines: string[] = [];

    for (const sp of shapes) {
      const ph = sp.getElementsByTagName('p:ph')[0];
      if (ph?.getAttribute('type') === 'sldNum') continue;
      const paras = Array.from(sp.getElementsByTagName('a:p'));
      for (const p of paras) {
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
    if (zip.files[relPath]) {
      const relDoc = parser.parseFromString(await zip.files[relPath].async('text'), 'application/xml');
      const imgRel = Array.from(relDoc.getElementsByTagName('Relationship')).find((r) =>
        (r.getAttribute('Type') || '').endsWith('/image')
      );
      const target = imgRel?.getAttribute('Target')?.replace('../', 'ppt/');
      if (target && zip.files[target]) {
        const blob = await zip.files[target].async('blob');
        image = await compressBlobToSharpWebP(blob, 1600, 0.82);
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
        options: [
          cleanWordCut(bestFact, 120),
          'Unrelated background detail',
          'Opposite assumption',
          'Not covered in this slide',
        ],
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

  const buf = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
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
    const ctx = canvas.getContext('2d')!;
    await page.render({ canvasContext: ctx, viewport: vp }).promise;

    const textContent = await page.getTextContent();
    const rawItems = (textContent.items as { str: string }[])
      .map((it) => it.str.trim())
      .filter((s) => s && !/^\d+$/.test(s));

    const title = rawItems[0] || `Slide ${i}`;
    const bullets = rawItems.slice(1, 8);
    const image = canvas.toDataURL('image/webp', 0.8);

    slides.push({
      title,
      bullets,
      image,
      quiz: {
        question: `Key point on Slide ${i}: "${cleanWordCut(title, 60)}"?`,
        options: [
          cleanWordCut(bullets[0] || title, 120),
          'Unrelated background detail',
          'Opposite assumption',
          'Not covered on this slide',
        ],
        correctIndex: 0,
      },
    });
    onProgress?.(i, total);
  }
  return slides;
}
