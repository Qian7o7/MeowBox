export const TAG_COLOR_PALETTE = [
  '#ef4444', // 红
  '#f97316', // 橙
  '#eab308', // 黄
  '#22c55e', // 绿
  '#14b8a6', // 青
  '#3b82f6', // 蓝
  '#6e7bf2', // 靛蓝
  '#a855f7', // 紫
  '#ec4899', // 粉
  '#71717a', // 灰
];

export function getDefaultTagColor(tag: string): string {
  let hash = 0;
  for (let i = 0; i < tag.length; i++) {
    hash = (hash * 31 + tag.charCodeAt(i)) | 0;
  }
  const idx = Math.abs(hash) % TAG_COLOR_PALETTE.length;
  return TAG_COLOR_PALETTE[idx];
}

export function hexToRgba(hex: string, alpha: number): string {
  const rgb = hexToRgb(hex);
  if (!rgb) return `rgba(30, 30, 36, ${Math.max(0, Math.min(1, alpha))})`;
  return `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export const PRESET_COLOR_SWATCHES = [
  { hex: '#e5484d', name: '红' },
  { hex: '#f76b15', name: '橙' },
  { hex: '#f5d90a', name: '黄' },
  { hex: '#99d52a', name: '嫩绿' },
  { hex: '#30a46c', name: '绿' },
  { hex: '#12a594', name: '青' },
  { hex: '#0090ff', name: '蓝' },
  { hex: '#5b5bd6', name: '靛蓝' },
  { hex: '#8e4ec6', name: '紫' },
  { hex: '#e93d82', name: '粉' },
  { hex: '#9d7651', name: '棕' },
  { hex: '#1c1c1e', name: '黑' },
  { hex: '#8e8e93', name: '灰' },
  { hex: '#f2f2f7', name: '白' },
];

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RGB | null {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
  }
  if (clean.length !== 6) return null;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : { r, g, b };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

// Weighted perceptual RGB distance (CompuPhase approximation)
export function colorDistance(hex1: string, hex2: string): number {
  const c1 = hexToRgb(hex1);
  const c2 = hexToRgb(hex2);
  if (!c1 || !c2) return 9999;
  const rmean = (c1.r + c2.r) / 2;
  const dr = c1.r - c2.r;
  const dg = c1.g - c2.g;
  const db = c1.b - c2.b;
  return Math.sqrt(
    (2 + rmean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rmean) / 256) * db * db
  );
}

export async function extractImageMetadata(
  mediaUrl: string
): Promise<{ width: number; height: number; colors: string[] }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    img.onload = () => {
      const naturalW = img.naturalWidth || 0;
      const naturalH = img.naturalHeight || 0;
      if (naturalW === 0 || naturalH === 0) {
        resolve({ width: 0, height: 0, colors: [] });
        return;
      }

      try {
        const maxSide = 56;
        const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
        const cw = Math.max(1, Math.round(naturalW * scale));
        const ch = Math.max(1, Math.round(naturalH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          resolve({ width: naturalW, height: naturalH, colors: [] });
          return;
        }
        ctx.drawImage(img, 0, 0, cw, ch);
        const { data } = ctx.getImageData(0, 0, cw, ch);

        // Quantize into 24-unit buckets
        const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
        const step = 24;
        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 160) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const qr = Math.round(r / step) * step;
          const qg = Math.round(g / step) * step;
          const qb = Math.round(b / step) * step;
          const key = `${qr},${qg},${qb}`;
          const cur = buckets.get(key);
          if (cur) {
            cur.r += r;
            cur.g += g;
            cur.b += b;
            cur.count += 1;
          } else {
            buckets.set(key, { r, g, b, count: 1 });
          }
        }

        const sorted = Array.from(buckets.values()).sort((a, b) => b.count - a.count);
        const picked: string[] = [];
        for (const bucket of sorted) {
          const hex = rgbToHex(
            bucket.r / bucket.count,
            bucket.g / bucket.count,
            bucket.b / bucket.count
          );
          if (picked.every((existing) => colorDistance(existing, hex) > 68)) {
            picked.push(hex);
            if (picked.length >= 5) break;
          }
        }

        // Fill in closer colors if fewer than 5 distinct found
        if (picked.length < 5) {
          for (const bucket of sorted) {
            const hex = rgbToHex(
              bucket.r / bucket.count,
              bucket.g / bucket.count,
              bucket.b / bucket.count
            );
            if (picked.every((existing) => colorDistance(existing, hex) > 32)) {
              picked.push(hex);
              if (picked.length >= 5) break;
            }
          }
        }

        resolve({ width: naturalW, height: naturalH, colors: picked });
      } catch {
        resolve({ width: naturalW, height: naturalH, colors: [] });
      }
    };

    img.onerror = () => {
      resolve({ width: 0, height: 0, colors: [] });
    };

    img.src = mediaUrl;
  });
}

export function isLightHex(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.6;
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

export function hslToRgb(h: number, s: number, l: number): RGB {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) {
    r = c; g = x; b = 0;
  } else if (hn < 120) {
    r = x; g = c; b = 0;
  } else if (hn < 180) {
    r = 0; g = c; b = x;
  } else if (hn < 240) {
    r = 0; g = x; b = c;
  } else if (hn < 300) {
    r = x; g = 0; b = c;
  } else {
    r = c; g = 0; b = x;
  }

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}
