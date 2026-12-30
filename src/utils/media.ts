import type { LibraryAsset } from '../types';

export function getMediaUrl(filePath: string): string {
  return `meowbox-media://file?path=${encodeURIComponent(filePath)}`;
}

export function getThumbUrl(
  asset: Pick<LibraryAsset, 'id' | 'filePath' | 'hasThumb' | 'mediaType' | 'ext'>
): string {
  if (
    asset.hasThumb ||
    asset.mediaType === 'video' ||
    asset.mediaType === 'psd' ||
    /^(MP4|WEBM|MOV|PSD)$/i.test(asset.ext || '')
  ) {
    return `meowbox-media://thumb?id=${encodeURIComponent(asset.id)}&path=${encodeURIComponent(asset.filePath)}`;
  }
  return getMediaUrl(asset.filePath);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatAspectRatio(w: number, h: number): string {
  if (!w || !h) return '—';
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const d = gcd(w, h);
  const rw = Math.round(w / d);
  const rh = Math.round(h / d);
  if (rw > 32 || rh > 32) {
    return `${(w / h).toFixed(2)}:1`;
  }
  return `${rw}:${rh}`;
}

export function uid(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}
