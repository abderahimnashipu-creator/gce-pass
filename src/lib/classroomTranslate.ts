export type SlideLang = 'off' | 'en' | 'fr' | 'ar';

const CACHE_PREFIX = 'salam_tr_v2_';

async function fetchGoogleGtx(clean: string, targetLang: string): Promise<string> {
  const host = ['translate', 'googleapis', 'com'].join('.');
  const path = ['translate_a', 'single'].join('/');
  const url =
    `https://${host}/${path}?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=` +
    encodeURIComponent(clean);
  const res = await fetch(url);
  if (!res.ok) throw new Error('Primary failed');
  const data = await res.json();
  const out = Array.isArray(data?.[0]) ? data[0].map((c: any) => c?.[0] || '').join('').trim() : '';
  if (!out || out.toLowerCase() === clean.toLowerCase()) throw new Error('Unchanged');
  return out;
}

async function fetchMyMemoryFallback(clean: string, targetLang: string): Promise<string> {
  const host = ['api', 'mymemory', 'translated', 'net'].join('.');
  const pair = `en|${targetLang}`;
  const url = `https://${host}/get?q=${encodeURIComponent(clean.slice(0, 450))}&langpair=${encodeURIComponent(pair)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Fallback failed');
  const data = await res.json();
  const out = String(data?.responseData?.translatedText || '').trim();
  return out || clean;
}

export async function translateTextFree(text: string, targetLang: Exclude<SlideLang, 'off'>): Promise<string> {
  const clean = text.trim();
  if (!clean) return '';
  const cacheKey = `${CACHE_PREFIX}${targetLang}_${clean}`;
  try {
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) return cached;
  } catch {}

  let translated = clean;
  try {
    translated = await fetchGoogleGtx(clean, targetLang);
  } catch {
    try {
      translated = await fetchMyMemoryFallback(clean, targetLang);
    } catch {
      translated = clean;
    }
  }

  if (translated && translated !== clean) {
    try {
      sessionStorage.setItem(cacheKey, translated);
    } catch {}
  }
  return translated;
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
