export interface ParsedSlide {
  title: string;
  points: string[];
  image?: string;
  quiz?: {
    question: string;
    options: string[];
    answer: number;
  };
}

interface ZipEntry {
  name: string;
  method: number;
  compSize: number;
  uncompSize: number;
  offset: number;
}

function readZipEntries(buf: ArrayBuffer): Map<string, ZipEntry> {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const decoder = new TextDecoder('utf-8');
  let eocdOffset = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocdOffset = i; break; }
  }
  const map = new Map<string, ZipEntry>();
  if (eocdOffset < 0) return map;

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let ptr = view.getUint32(eocdOffset + 16, true);

  for (let i = 0; i < totalEntries; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const uncompSize = view.getUint32(ptr + 24, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const localHeaderOffset = view.getUint32(ptr + 42, true);
    const name = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    map.set(name, { name, method, compSize, uncompSize, offset: localHeaderOffset });
    ptr += 46 + nameLen + extraLen + commentLen;
  }
  return map;
}

async function extractEntryBytes(buf: ArrayBuffer, entry: ZipEntry): Promise<Uint8Array> {
  const view = new DataView(buf);
  const nameLen = view.getUint16(entry.offset + 26, true);
  const extraLen = view.getUint16(entry.offset + 28, true);
  const dataStart = entry.offset + 30 + nameLen + extraLen;
  const compressed = new Uint8Array(buf, dataStart, entry.compSize);
  if (entry.method === 0) return compressed;
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(compressed as BufferSource);

  writer.close();
  const out = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(out);
}
async function compressImageBytes(bytes: Uint8Array, mime: string): Promise<string | undefined> {
  try {
    const blob = new Blob([bytes as BlobPart], { type: mime });

    const url = URL.createObjectURL(blob);
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const el = new Image();
      el.onload = () => res(el);
      el.onerror = rej;
      el.src = url;
    });
    const maxW = 720;
    const scale = img.width > maxW ? maxW / img.width : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) { URL.revokeObjectURL(url); return undefined; }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    URL.revokeObjectURL(url);
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    return undefined;
  }
}

export async function parsePptxFile(file: File): Promise<ParsedSlide[]> {
  const buf = await file.arrayBuffer();
  const entries = readZipEntries(buf);
  const decoder = new TextDecoder('utf-8');
  const parser = new DOMParser();

  const slideNames = Array.from(entries.keys())
    .filter((k) => /^ppt\/slides\/slide\d+\.xml$/.test(k))
    .sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

  const slides: ParsedSlide[] = [];

  for (const slidePath of slideNames) {
    const xmlStr = decoder.decode(await extractEntryBytes(buf, entries.get(slidePath)!));
    const doc = parser.parseFromString(xmlStr, 'application/xml');
    const paragraphs = Array.from(doc.getElementsByTagName('a:p'))
      .map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent || '').join('').trim())
      .filter((line) => line.length > 0);

    const title = paragraphs[0] || `Slide ${slides.length + 1}`;
    const points = paragraphs.slice(1, 7).map((line) => line.replace(/^[•\-–*▪▸]+\s*/, '').trim());


    let image: string | undefined;
    const relPath = slidePath.replace('ppt/slides/', 'ppt/slides/_rels/') + '.rels';
    const relEntry = entries.get(relPath);
    if (relEntry) {
      const relDoc = parser.parseFromString(decoder.decode(await extractEntryBytes(buf, relEntry)), 'application/xml');
      const imgRel = Array.from(relDoc.getElementsByTagName('Relationship')).find((r) =>
        (r.getAttribute('Type') || '').includes('/image')
      );
      if (imgRel) {
        const target = (imgRel.getAttribute('Target') || '').replace(/^\.\.\//, 'ppt/');
        const mediaEntry = entries.get(target);
        if (mediaEntry) {
          const ext = target.split('.').pop()?.toLowerCase() || 'png';
          const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
          image = await compressImageBytes(await extractEntryBytes(buf, mediaEntry), mime);
        }
      }
    }

    const samplePoint = points[0] || title;
    slides.push({
      title,
      points: points.length ? points : ['Visual diagram / slide discussion'],
      image,
      quiz: {
        question: `Key takeaway from "${title.slice(0, 45)}"?`,
        options: [samplePoint.slice(0, 55), 'Unrelated background detail', 'Opposite assumption', 'Not covered in this slide'],
        answer: 0,
      },
    });
  }

  return slides;
}
