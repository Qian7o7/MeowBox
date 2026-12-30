import { net } from 'electron';

const DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export interface GenericUrlCandidate {
  url: string;
  name?: string;
}

export interface GenericUrlFetchResult {
  title: string;
  referer: string;
  items: GenericUrlCandidate[];
}

function decodeEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function stripTags(input: string): string {
  return decodeEntities(input).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

function resolveAbsoluteUrl(raw: string, base: string): string | null {
  const cleaned = decodeEntities(raw || '').trim();
  if (!cleaned || cleaned.startsWith('data:') || cleaned.startsWith('blob:')) return null;
  try {
    const u = new URL(cleaned, base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.toString();
  } catch {
    return null;
  }
}

function isDirectRasterImageUrl(rawUrl: string): boolean {
  try {
    const pathname = new URL(rawUrl).pathname.toLowerCase();
    return /\.(png|jpe?g|webp|gif|bmp|avif)$/.test(pathname);
  } catch {
    return false;
  }
}

function hasTooSmallDimension(tag: string): boolean {
  const wMatch = /\bwidth=["']?(\d+)(?:px)?["']?/i.exec(tag);
  const hMatch = /\bheight=["']?(\d+)(?:px)?["']?/i.exec(tag);
  const w = wMatch ? Number(wMatch[1]) : 0;
  const h = hMatch ? Number(hMatch[1]) : 0;
  if ((w > 0 && w < 80) || (h > 0 && h < 80)) return true;
  return false;
}

function isLikelyContentImage(url: string, tagContext?: string): boolean {
  const lower = url.toLowerCase();
  if (lower.startsWith('data:image/svg')) return false;
  if (/\.(svg|ico)(\?|$)/i.test(lower)) return false;
  if (
    /favicon|sprite|spacer|blank\.gif|1x1|pixel|tracking|analytics/i.test(lower)
  ) {
    return false;
  }
  try {
    const pathname = new URL(url).pathname.toLowerCase();
    const filename = pathname.split('/').pop() || '';
    if (/(^|[-_])logo([-_.]|$)/i.test(filename) && !/\d{3,}/.test(filename)) {
      return false;
    }
  } catch {
    return false;
  }
  if (tagContext && hasTooSmallDimension(tagContext)) {
    return false;
  }
  return true;
}

function pickBestSrcset(srcsetRaw: string, base: string): string | null {
  const decoded = decodeEntities(srcsetRaw);
  const parts = decoded.split(',');
  let bestUrl: string | null = null;
  let bestScore = -1;

  for (const part of parts) {
    const tokens = part.trim().split(/\s+/);
    const resolved = tokens[0] ? resolveAbsoluteUrl(tokens[0], base) : null;
    if (!resolved) continue;
    let score = 1;
    if (tokens[1]) {
      const wMatch = /^(\d+)w$/i.exec(tokens[1]);
      const xMatch = /^([\d.]+)x$/i.exec(tokens[1]);
      if (wMatch) score = Number(wMatch[1]);
      else if (xMatch) score = Number(xMatch[1]) * 1000;
    }
    if (score > bestScore) {
      bestScore = score;
      bestUrl = resolved;
    }
  }

  return bestUrl;
}

function collectJsonLdImages(node: unknown, base: string, out: (url: string, name?: string) => void, depth = 0): void {
  if (!node || depth > 8) return;
  if (Array.isArray(node)) {
    for (const item of node) collectJsonLdImages(item, base, out, depth + 1);
    return;
  }
  if (typeof node !== 'object') return;
  const obj = node as Record<string, unknown>;
  const hintName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 64) : undefined;

  for (const key of ['image', 'contentUrl', 'thumbnailUrl']) {
    const val = obj[key];
    if (typeof val === 'string') {
      const abs = resolveAbsoluteUrl(val, base);
      if (abs) out(abs, hintName);
    } else if (Array.isArray(val)) {
      for (const el of val) {
        if (typeof el === 'string') {
          const abs = resolveAbsoluteUrl(el, base);
          if (abs) out(abs, hintName);
        } else {
          collectJsonLdImages(el, base, out, depth + 1);
        }
      }
    } else if (val && typeof val === 'object') {
      collectJsonLdImages(val, base, out, depth + 1);
    }
  }

  for (const [k, v] of Object.entries(obj)) {
    if (k === 'image' || k === 'contentUrl' || k === 'thumbnailUrl') continue;
    if (v && typeof v === 'object') {
      collectJsonLdImages(v, base, out, depth + 1);
    }
  }
}

function extractAttr(tag: string, attrName: string): string | null {
  const re = new RegExp(`\\b${attrName}=["']([^"']+)["']`, 'i');
  const m = re.exec(tag);
  return m ? decodeEntities(m[1]).trim() : null;
}

function extractTitle(body: string, fallback: string): string {
  const ogMatch =
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i.exec(body) ||
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i.exec(body);
  if (ogMatch && ogMatch[1].trim()) {
    return stripTags(ogMatch[1]).slice(0, 60) || fallback;
  }
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(body);
  if (titleMatch && titleMatch[1].trim()) {
    return stripTags(titleMatch[1]).slice(0, 60) || fallback;
  }
  return fallback;
}

/**
 * Fetches and parses image URLs from standard multi-line direct image links,
 * public RSS/Atom XML feeds, or standard HTML pages.
 * Strictly site-neutral: contains no hardcoded site domains or private APIs.
 */
export async function fetchGenericUrlCandidates(
  rawInput: string,
  maxCount = 60
): Promise<GenericUrlFetchResult> {
  const limit = Math.max(1, Math.min(200, Math.round(maxCount || 60)));
  const tokens = (rawInput || '')
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => /^https?:\/\//i.test(s));

  if (tokens.length === 0) {
    throw new Error('请输入至少一条有效的 http:// 或 https:// 链接');
  }

  const seen = new Set<string>();
  const directItems: GenericUrlCandidate[] = [];
  const pageUrls: string[] = [];

  for (const raw of tokens) {
    try {
      const normalized = new URL(raw).toString();
      if (isDirectRasterImageUrl(normalized)) {
        if (!seen.has(normalized)) {
          seen.add(normalized);
          directItems.push({ url: normalized });
        }
      } else if (!pageUrls.includes(normalized)) {
        pageUrls.push(normalized);
      }
    } catch {
      // skip malformed URL
    }
  }

  if (directItems.length > 0 && (tokens.length > 1 || pageUrls.length === 0)) {
    const firstOrigin = new URL(directItems[0].url).origin + '/';
    return {
      title: '链接导入图片',
      referer: firstOrigin,
      items: directItems.slice(0, limit),
    };
  }

  const targetUrl = pageUrls[0] || tokens[0];
  const res = await net.fetch(targetUrl, {
    headers: {
      'User-Agent': DESKTOP_UA,
      Accept:
        'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/*,*/*;q=0.8',
    },
    redirect: 'follow',
  });

  if (!res.ok) {
    throw new Error(`请求页面失败（HTTP ${res.status}）`);
  }

  const finalUrl = res.url || targetUrl;
  const referer = new URL(finalUrl).origin + '/';
  const contentType = (res.headers.get('content-type') || '').toLowerCase();

  if (contentType.startsWith('image/')) {
    return {
      title: '链接导入图片',
      referer,
      items: [{ url: finalUrl }],
    };
  }

  const body = await res.text();
  const trimmedHead = body.trimStart().slice(0, 200).toLowerCase();
  const items: GenericUrlCandidate[] = [];
  const collected = new Set<string>();

  const pushCandidate = (rawUrl: string | null, name?: string, tagContext?: string) => {
    if (!rawUrl || items.length >= limit) return;
    if (collected.has(rawUrl)) return;
    if (!isLikelyContentImage(rawUrl, tagContext)) return;
    collected.add(rawUrl);
    items.push({
      url: rawUrl,
      ...(name && name.trim() ? { name: name.trim().slice(0, 64) } : {}),
    });
  };

  // Standard RSS / Atom XML feed parsing
  const isXmlFeed =
    contentType.includes('xml') ||
    contentType.includes('rss') ||
    contentType.includes('atom') ||
    trimmedHead.startsWith('<?xml') ||
    trimmedHead.startsWith('<rss') ||
    trimmedHead.startsWith('<feed');

  if (isXmlFeed) {
    const feedTitle = extractTitle(body, '订阅链接导入');

    const mediaTagRegex = /<(?:enclosure|media:content|media:thumbnail)\b[^>]*>/gi;
    let m: RegExpExecArray | null;
    while ((m = mediaTagRegex.exec(body)) !== null) {
      const tag = m[0];
      const typeAttr = (extractAttr(tag, 'type') || '').toLowerCase();
      const rawUrl = extractAttr(tag, 'url');
      if (!rawUrl) continue;
      if (typeAttr && !typeAttr.startsWith('image/')) continue;
      const abs = resolveAbsoluteUrl(rawUrl, finalUrl);
      if (abs && (typeAttr.startsWith('image/') || isDirectRasterImageUrl(abs))) {
        pushCandidate(abs, undefined, tag);
      }
    }

    const contentBlockRegex = /<(?:description|content|content:encoded|summary)\b[^>]*>([\s\S]*?)<\/(?:description|content|content:encoded|summary)>/gi;
    while ((m = contentBlockRegex.exec(body)) !== null) {
      const inner = decodeEntities(m[1]);
      const imgRegex = /<img\b[^>]*>/gi;
      let im: RegExpExecArray | null;
      while ((im = imgRegex.exec(inner)) !== null) {
        const tag = im[0];
        const srcset = extractAttr(tag, 'srcset');
        const best = srcset ? pickBestSrcset(srcset, finalUrl) : null;
        const src = best || resolveAbsoluteUrl(extractAttr(tag, 'src') || '', finalUrl);
        const alt = extractAttr(tag, 'alt') || undefined;
        pushCandidate(src, alt, tag);
      }
    }

    return { title: feedTitle, referer, items };
  }

  // Standard HTML page parsing
  const pageTitle = extractTitle(body, '网页链接导入');

  // 1. Standard JSON-LD structured data
  const jsonLdRegex = /<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let jm: RegExpExecArray | null;
  while ((jm = jsonLdRegex.exec(body)) !== null) {
    try {
      const parsed: unknown = JSON.parse(jm[1].trim());
      collectJsonLdImages(parsed, finalUrl, (url, name) => pushCandidate(url, name));
    } catch {
      // ignore invalid JSON-LD block
    }
  }

  // 2. <picture><source srcset="...">
  const sourceRegex = /<source\b[^>]*>/gi;
  let sm: RegExpExecArray | null;
  while ((sm = sourceRegex.exec(body)) !== null) {
    const tag = sm[0];
    const typeAttr = (extractAttr(tag, 'type') || '').toLowerCase();
    if (typeAttr && !typeAttr.startsWith('image/')) continue;
    const srcset = extractAttr(tag, 'srcset');
    if (srcset) {
      const best = pickBestSrcset(srcset, finalUrl);
      pushCandidate(best, undefined, tag);
    }
  }

  // 3. Standard <img> tags
  const imgRegex = /<img\b[^>]*>/gi;
  let im: RegExpExecArray | null;
  while ((im = imgRegex.exec(body)) !== null) {
    const tag = im[0];
    const srcset = extractAttr(tag, 'srcset') || extractAttr(tag, 'data-srcset');
    const bestFromSrcset = srcset ? pickBestSrcset(srcset, finalUrl) : null;
    const fallbackRaw =
      extractAttr(tag, 'data-original') ||
      extractAttr(tag, 'data-src') ||
      extractAttr(tag, 'data-lazy-src') ||
      extractAttr(tag, 'src');
    const resolved = bestFromSrcset || (fallbackRaw ? resolveAbsoluteUrl(fallbackRaw, finalUrl) : null);
    const alt = extractAttr(tag, 'alt') || undefined;
    pushCandidate(resolved, alt, tag);
  }

  // 4. Standard OpenGraph / Twitter card meta fallback
  const metaMatches = [
    /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/gi,
    /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/gi,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/gi,
  ];
  for (const re of metaMatches) {
    let mm: RegExpExecArray | null;
    while ((mm = re.exec(body)) !== null) {
      const abs = resolveAbsoluteUrl(mm[1], finalUrl);
      pushCandidate(abs);
    }
  }

  return { title: pageTitle, referer, items };
}
