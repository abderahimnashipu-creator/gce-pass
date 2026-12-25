import { NextResponse } from 'next/server';

interface SlideQuiz {
  question: string;
  options: string[];
  answer: number;
}

interface StructuredSlide {
  title: string;
  bullets: string[];
  note: string;
  quiz: SlideQuiz;
}

function buildSlideQuiz(title: string, bullets: string[]): SlideQuiz {
  const cleanFact = (bullets[0] || title).replace(/^[-•*\d.)\s]+/, '').trim();
  const shortFact = cleanFact.length > 90 ? cleanFact.slice(0, 87) + '...' : cleanFact;
  const distractor1 = (bullets[1] || 'None of the concepts covered in this section')
    .replace(/^[-•*\d.)\s]+/, '')
    .slice(0, 85);
  return {
    question: `Key takeaway on "${title}": Which statement is accurate?`,
    options: [
      shortFact || `Core principle of ${title}`,
      distractor1 !== shortFact ? distractor1 : `Unrelated external factor outside ${title}`,
      `It only applies when ${title.toLowerCase()} is completely omitted`,
      `There is no verified rule governing ${title.toLowerCase()}`,
    ],
    answer: 0,
  };
}

function localFallbackParser(rawText: string, fallbackTitle: string): StructuredSlide[] {
  const blocks = rawText
    .split(/\n{2,}|(?=^#{1,3}\s)/m)
    .map((b) => b.trim())
    .filter(Boolean);

  const chunks = blocks.length > 0 ? blocks : [rawText.trim()];
  return chunks.slice(0, 20).map((block, idx) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const firstLine = lines[0]?.replace(/^#{1,3}\s*/, '') || `${fallbackTitle} (${idx + 1})`;
    const title = firstLine.length > 65 ? firstLine.slice(0, 62) + '...' : firstLine;
    const bodyLines = lines.slice(1);
    const bullets =
      bodyLines.length > 0
        ? bodyLines.slice(0, 5).map((l) => l.replace(/^[-•*\d.)\s]+/, ''))
        : [firstLine];
    return {
      title,
      bullets,
      note: bullets.join(' '),
      quiz: buildSlideQuiz(title, bullets),
    };
  });
}

export async function POST(req: Request) {
  try {
    const { rawText, title } = await req.json();
    if (!rawText || typeof rawText !== 'string') {
      return NextResponse.json({ error: 'No notes provided' }, { status: 400 });
    }
    const slides = localFallbackParser(rawText, title || 'Lesson Slide');
    return NextResponse.json({ slides });
  } catch {
    return NextResponse.json({ error: 'Failed to structure slides' }, { status: 500 });
  }
}
