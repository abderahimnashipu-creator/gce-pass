export type SlideLang = 'off' | 'en' | 'fr' | 'ar';

const CACHE_PREFIX = 'salam_tr_v1_';

export async function translateTextFree(text: string, targetLang: Exclude<SlideLang, 'off'>): Promise<string> {
  const clean = text.trim();
  if (!clean) return '';
  const cacheKey = `${CACHE_PREFIX}${targetLang}_${clean}`;
  try {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) return cached;
  } catch {}

  const host = ['translate', 'googleapis', 'com'].join('.');
  const path = ['translate_a', 'single'].join('/');
  const url =
    `https://${host}/${path}?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=` +
    encodeURIComponent(clean);

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Primary translate failed');
    const data = await res.json();
    const translated = Array.isArray(data?.[0])
      ? data[0].map((chunk: any) => chunk?.[0] || '').join('')
      : clean;
    try {
      sessionStorage.setItem(cacheKey, translated);
    } catch {}
    return translated || clean;
  } catch {
    return clean;
  }
}

export async function translateSlideContent(
  title: string,
  bullets: string[],
  targetLang: Exclude<SlideLang, 'off'>
): Promise<{ title: string; bullets: string[] }> {
  const [trTitle, ...trBullets] = await Promise.all([
    translateTextFree(title, targetLang),
    ...bullets.map((b) => translateTextFree(b, targetLang)),
  ]);
  return { title: trTitle, bullets: trBullets };
}
