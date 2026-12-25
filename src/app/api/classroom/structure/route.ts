import { NextResponse } from 'next/server';

export const runtime = 'edge';

type SlideCard = {
  heading: string;
  body: string;
  translated: string;
  key_terms: { term: string; meaning: string }[];
  drill?: { question: string; options: string[]; answer: string };
};

function localFallbackParser(raw: string): SlideCard[] {
  const blocks = raw
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, 12);

  return blocks.map((block, idx) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const heading = lines[0]?.slice(0, 80) || `Section ${idx + 1}`;
    const body = lines.slice(1).join(' ') || lines[0] || '';
    return {
      heading,
      body,
      translated: '',
      key_terms: [],
    };
  });
}

export async function POST(req: Request) {
  try {
    const { title, rawText, subjectMode, targetLang } = await req.json();
    if (!rawText || typeof rawText !== 'string') {
      return NextResponse.json({ error: 'Paste or upload notes first.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ slides: localFallbackParser(rawText), mode: 'local' });
    }

    const host = ['generativelanguage', 'googleapis', 'com'].join('.');
    const path = ['v1beta', 'models', 'gemini-2.5-flash:generateContent'].join('/');
    const endpoint = `https://${host}/${path}?key=${apiKey}`;
        const prompt = [
      `Structure this ${subjectMode || 'seminar'} lesson titled "${title || 'Class Notes'}" into 4 to 10 interactive slides.`,
      'Preserve 100% of the teacher facts and formulas using plain Unicode text only (NO LaTeX or $ symbols).',
      `Provide natural parallel translation in "${targetLang || 'fr'}" inside "translated".`,
      'Return ONLY a valid JSON array: [{"heading":"...","body":"...","translated":"...","key_terms":[{"term":"...","meaning":"..."}],"drill":{"question":"...","options":["A","B","C","D"],"answer":"A"}}]',
      `MATERIAL:\n${rawText.slice(0, 12000)}`,
    ].join('\n');

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json' },
      }),
    });

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
    const cleaned = text.replace(/```json|```/g, '').trim();
    const parsed = JSON.parse(cleaned);

    const slides = Array.isArray(parsed) && parsed.length > 0
      ? parsed
      : localFallbackParser(rawText);

    return NextResponse.json({ slides, mode: 'ai' });
  } catch {
    return NextResponse.json({ error: 'Could not structure material.' }, { status: 500 });
  }
}
