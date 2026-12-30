import type { NotanConfig } from '../types';

export const DEFAULT_NOTAN_CONFIG: NotanConfig = {
  enabled: false,
  levels: 2,
  thresholds: [128],
  blur: 1.5,
  invert: false,
};

export function defaultThresholdsForLevels(levels: 2 | 3 | 4 | 5): number[] {
  switch (levels) {
    case 2:
      return [128];
    case 3:
      return [85, 170];
    case 4:
      return [64, 128, 192];
    case 5:
      return [51, 102, 153, 204];
  }
}

export function normalizeThresholds(
  levels: 2 | 3 | 4 | 5,
  input?: number[],
  minGap = 2
): number[] {
  const needed = levels - 1;
  if (!input || input.length !== needed) {
    return defaultThresholdsForLevels(levels);
  }
  const sorted = input
    .map((v) => Math.max(1, Math.min(254, Math.round(v))))
    .sort((a, b) => a - b);

  // Enforce forward strict separation
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] < sorted[i - 1] + minGap) {
      sorted[i] = Math.min(254, sorted[i - 1] + minGap);
    }
  }
  // Enforce backward strict separation if clamped at upper bound
  for (let i = sorted.length - 2; i >= 0; i--) {
    if (sorted[i] > sorted[i + 1] - minGap) {
      sorted[i] = Math.max(1, sorted[i + 1] - minGap);
    }
  }
  return sorted;
}

export function updateThresholdMonotonic(
  thresholds: number[],
  idx: number,
  rawVal: number,
  minGap = 2
): number[] {
  const next = [...thresholds];
  const lower = idx === 0 ? 1 : next[idx - 1] + minGap;
  const upper = idx === next.length - 1 ? 254 : next[idx + 1] - minGap;
  next[idx] = Math.max(lower, Math.min(upper, Math.round(rawVal)));
  return next;
}

export function computeAutoThresholds(img: HTMLImageElement, levels: 2 | 3 | 4 | 5): number[] {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) return defaultThresholdsForLevels(levels);

  const scale = Math.min(1, 256 / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return defaultThresholdsForLevels(levels);

  ctx.drawImage(img, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const hist = new Uint32Array(256);
  let total = 0;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 20) continue;
    const lum = Math.min(
      255,
      Math.max(0, Math.round(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]))
    );
    hist[lum]++;
    total++;
  }

  if (total === 0) return defaultThresholdsForLevels(levels);

  const thresholds: number[] = [];
  for (let k = 1; k < levels; k++) {
    const target = (total * k) / levels;
    let acc = 0;
    let t = 128;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) {
        t = Math.max(1, Math.min(254, v));
        break;
      }
    }
    thresholds.push(t);
  }
  return normalizeThresholds(levels, thresholds, 2);
}

export function renderNotanToCanvas(
  img: HTMLImageElement,
  canvas: HTMLCanvasElement,
  cfg: NotanConfig,
  maxDim = 1200
): void {
  const nw = img.naturalWidth || img.width;
  const nh = img.naturalHeight || img.height;
  if (!nw || !nh) return;

  const scale = Math.min(1, maxDim / Math.max(nw, nh));
  const w = Math.max(1, Math.round(nw * scale));
  const h = Math.max(1, Math.round(nh * scale));

  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;

  ctx.clearRect(0, 0, w, h);
  ctx.save();
  ctx.filter = cfg.blur > 0 ? `blur(${cfg.blur * scale}px)` : 'none';
  ctx.drawImage(img, 0, 0, w, h);
  ctx.restore();

  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  const levels = cfg.levels;
  const thresholds = normalizeThresholds(levels, cfg.thresholds, 2);
  const invert = Boolean(cfg.invert);
  const denom = Math.max(1, levels - 1);

  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
    let bucket = 0;
    while (bucket < thresholds.length && lum >= thresholds[bucket]) {
      bucket++;
    }
    let val = Math.round((bucket / denom) * 255);
    if (invert) val = 255 - val;
    d[i] = val;
    d[i + 1] = val;
    d[i + 2] = val;
  }

  ctx.putImageData(imgData, 0, 0);
}

const imageLoadCache = new Map<string, Promise<HTMLImageElement | null>>();

export function loadImageCrossOrigin(url: string): Promise<HTMLImageElement | null> {
  const existing = imageLoadCache.get(url);
  if (existing) return existing;

  const p = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      imageLoadCache.delete(url);
      resolve(null);
    };
    img.src = url;
  });

  if (imageLoadCache.size > 40) {
    const firstKey = imageLoadCache.keys().next().value;
    if (firstKey) imageLoadCache.delete(firstKey);
  }
  imageLoadCache.set(url, p);
  return p;
}

export async function renderNotanDataUrl(
  imageUrl: string,
  cfg: NotanConfig,
  maxDim = 1200
): Promise<string | null> {
  const img = await loadImageCrossOrigin(imageUrl);
  if (!img) return null;
  const c = document.createElement('canvas');
  renderNotanToCanvas(img, c, cfg, maxDim);
  try {
    return c.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function computeAutoThresholdsFromUrl(
  imageUrl: string,
  levels: 2 | 3 | 4 | 5
): Promise<number[]> {
  const img = await loadImageCrossOrigin(imageUrl);
  if (!img) return defaultThresholdsForLevels(levels);
  return computeAutoThresholds(img, levels);
}
