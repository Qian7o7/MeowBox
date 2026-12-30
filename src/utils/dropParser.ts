function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function isSupportedDroppedUrl(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  const lower = s.toLowerCase();
  if (
    lower.startsWith('meowbox-media:') ||
    lower.startsWith('blob:') ||
    lower.startsWith('javascript:') ||
    lower.startsWith('data:text/')
  ) {
    return false;
  }
  return (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('data:image/')
  );
}

function isLikelyDirectImageUrl(raw: string): boolean {
  const lower = raw.toLowerCase();
  if (lower.startsWith('data:image/')) return true;
  try {
    const pathname = new URL(raw).pathname.toLowerCase();
    return /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/.test(pathname);
  } catch {
    return false;
  }
}

function pickBestSrcsetUrl(srcsetRaw: string): string | null {
  const decoded = decodeHtmlEntities(srcsetRaw);
  const parts = decoded.split(',');
  let bestUrl: string | null = null;
  let bestScore = -1;

  for (const part of parts) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0]?.trim();
    if (!url || !isSupportedDroppedUrl(url)) continue;
    let score = 1;
    if (tokens[1]) {
      const wMatch = /^(\d+)w$/i.exec(tokens[1]);
      const xMatch = /^([\d.]+)x$/i.exec(tokens[1]);
      if (wMatch) score = Number(wMatch[1]);
      else if (xMatch) score = Number(xMatch[1]) * 1000;
    }
    if (score > bestScore) {
      bestScore = score;
      bestUrl = url;
    }
  }

  return bestUrl;
}

export function hasDroppableExternalPayload(dt: DataTransfer | null): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types || []);
  return (
    types.includes('Files') ||
    types.includes('text/uri-list') ||
    types.includes('text/html') ||
    types.includes('text/plain') ||
    types.includes('text/x-moz-url') ||
    types.includes('application/x-meowbox-assets')
  );
}

export function extractDroppedImageUrls(dt: DataTransfer): {
  urls: string[];
  referer?: string;
} {
  const directUrls: string[] = [];
  const pageUrls: string[] = [];
  const seen = new Set<string>();
  let referer: string | undefined;

  const pushUrl = (raw: string, forceDirect = false) => {
    const cleaned = decodeHtmlEntities(raw).trim();
    if (!isSupportedDroppedUrl(cleaned) || seen.has(cleaned)) return;
    seen.add(cleaned);
    if (forceDirect || isLikelyDirectImageUrl(cleaned)) {
      directUrls.push(cleaned);
    } else {
      pageUrls.push(cleaned);
    }
  };

  // 1. text/html (most reliable when dragging from Chrome/Edge/Firefox)
  const html = dt.getData('text/html');
  if (html) {
    const imgTagRegex = /<img\b[^>]*>/gi;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = imgTagRegex.exec(html)) !== null) {
      const tag = tagMatch[0];
      const srcsetMatch = /\bsrcset=["']([^"']+)["']/i.exec(tag);
      const bestFromSrcset = srcsetMatch ? pickBestSrcsetUrl(srcsetMatch[1]) : null;
      if (bestFromSrcset) {
        pushUrl(bestFromSrcset, true);
        continue;
      }
      const srcMatch = /\bsrc=["']([^"']+)["']/i.exec(tag);
      if (srcMatch) {
        pushUrl(srcMatch[1], true);
      }
    }

    // CSS background-image: url(...)
    const bgRegex = /background-image\s*:\s*url\((["']?)([^"')]+)\1\)/gi;
    let bgMatch: RegExpExecArray | null;
    while ((bgMatch = bgRegex.exec(html)) !== null) {
      pushUrl(bgMatch[2], true);
    }

    // Check <a href="..."> both for referer and fallback
    const hrefMatch = /<a[^>]+href=["'](https?:\/\/[^"']+)["']/i.exec(html);
    if (hrefMatch) {
      const link = decodeHtmlEntities(hrefMatch[1]).trim();
      try {
        referer = new URL(link).origin + '/';
      } catch {
        // ignore
      }
      if (directUrls.length === 0) {
        pushUrl(link, false);
      }
    }
  }

  // 2. text/x-moz-url (Firefox)
  const mozUrl = dt.getData('text/x-moz-url');
  if (mozUrl) {
    const firstLine = mozUrl.split(/\r?\n/)[0]?.trim();
    if (firstLine) pushUrl(firstLine);
  }

  // 3. text/uri-list
  const uriList = dt.getData('text/uri-list');
  if (uriList) {
    for (const line of uriList.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      pushUrl(trimmed);
    }
  }

  // 4. text/plain fallback
  if (directUrls.length === 0 && pageUrls.length === 0) {
    const plain = dt.getData('text/plain');
    if (plain) {
      const trimmed = plain.trim();
      if (isSupportedDroppedUrl(trimmed)) {
        pushUrl(trimmed);
      }
    }
  }

  // Prefer direct image URLs over HTML page URLs
  const ordered = directUrls.length > 0 ? directUrls : pageUrls;

  // Derive referer if still unset
  if (!referer) {
    const firstHttp = ordered.find((u) => /^https?:\/\//i.test(u));
    if (firstHttp) {
      try {
        referer = new URL(firstHttp).origin + '/';
      } catch {
        // ignore
      }
    }
  }

  return { urls: ordered, referer };
}

export async function extractVirtualImageFiles(
  files: File[]
): Promise<{ name: string; mime: string; bytes: Uint8Array }[]> {
  const results: { name: string; mime: string; bytes: Uint8Array }[] = [];
  for (const f of files.slice(0, 12)) {
    const diskPath = window.meowbox.getPathForFile(f);
    if (diskPath) continue;
    if (!f.size || f.size === 0) continue;
    if (f.type && !f.type.startsWith('image/')) continue;
    try {
      const buf = await f.arrayBuffer();
      if (buf.byteLength === 0) continue;
      results.push({
        name: f.name || '',
        mime: f.type || 'image/png',
        bytes: new Uint8Array(buf),
      });
    } catch {
      // ignore unreadable virtual file
    }
  }
  return results;
}
