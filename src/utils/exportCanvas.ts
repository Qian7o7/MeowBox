import type { BoardData } from '../types';
import { hexToRgba } from './color';
import { computeBounds } from './geometry';
import { getMediaUrl } from './media';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export async function exportBoardToPng(
  board: BoardData,
  globalGrayscale: boolean
): Promise<string | null> {
  const bounds = computeBounds(board.items);
  if (!bounds) return null;

  const padding = 64;
  const rawW = bounds.width + padding * 2;
  const rawH = bounds.height + padding * 2;
  const maxDim = 4096;
  const scale = Math.min(2, maxDim / Math.max(rawW, rawH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rawW * scale));
  canvas.height = Math.max(1, Math.round(rawH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#111113';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.scale(scale, scale);
  ctx.translate(-bounds.x + padding, -bounds.y + padding);

  const sorted = [...board.items].sort((a, b) => a.zIndex - b.zIndex);

  for (const item of sorted) {
    ctx.save();
    const cx = item.x + item.width / 2;
    const cy = item.y + item.height / 2;
    ctx.translate(cx, cy);
    if (item.rotation) {
      ctx.rotate((item.rotation * Math.PI) / 180);
    }

    if (item.type === 'frame') {
      drawRoundedRect(ctx, -item.width / 2, -item.height / 2, item.width, item.height, 10);
      ctx.fillStyle = `${item.color}18`;
      ctx.fill();
      ctx.strokeStyle = `${item.color}88`;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = item.color;
      ctx.font = '600 13px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textBaseline = 'bottom';
      ctx.fillText(item.title || '分组', -item.width / 2 + 4, -item.height / 2 - 6);
    } else if (item.type === 'image') {
      if (item.mediaType === 'video') continue;
      const img = await loadImage(getMediaUrl(item.filePath));
      if (img) {
        ctx.globalAlpha = item.opacity ?? 1;
        if (globalGrayscale || item.grayscale) {
          ctx.filter = 'grayscale(100%)';
        }
        ctx.scale(item.flipX ? -1 : 1, item.flipY ? -1 : 1);
        if (item.crop) {
          const sx = item.crop.x * img.naturalWidth;
          const sy = item.crop.y * img.naturalHeight;
          const sw = item.crop.width * img.naturalWidth;
          const sh = item.crop.height * img.naturalHeight;
          ctx.drawImage(img, sx, sy, sw, sh, -item.width / 2, -item.height / 2, item.width, item.height);
        } else {
          ctx.drawImage(img, -item.width / 2, -item.height / 2, item.width, item.height);
        }
      }
    } else if (item.type === 'palette') {
      drawRoundedRect(ctx, -item.width / 2, -item.height / 2, item.width, item.height, 10);
      ctx.fillStyle = '#1b1b22';
      ctx.fill();
      ctx.strokeStyle = '#32323e';
      ctx.lineWidth = 1;
      ctx.stroke();

      const headerH = 26;
      ctx.fillStyle = '#d4d4de';
      ctx.font = '600 12px "Segoe UI", "Microsoft YaHei", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(item.title || '色卡', -item.width / 2 + 10, -item.height / 2 + headerH / 2);

      const colors = item.colors || [];
      if (colors.length > 0) {
        const pad = 8;
        const innerW = item.width - pad * 2;
        const innerH = item.height - headerH - pad;
        if (item.layout === 'vertical') {
          const rowH = innerH / colors.length;
          colors.forEach((hex, idx) => {
            ctx.fillStyle = hex;
            ctx.fillRect(-item.width / 2 + pad, -item.height / 2 + headerH + idx * rowH, innerW, rowH - 2);
          });
        } else {
          const colW = innerW / colors.length;
          colors.forEach((hex, idx) => {
            ctx.fillStyle = hex;
            ctx.fillRect(-item.width / 2 + pad + idx * colW, -item.height / 2 + headerH, colW - 2, innerH);
          });
        }
      }
    } else if (item.type === 'note') {
      const bgColor = item.bgColor ?? '#1e1e24';
      const bgOpacity = item.bgOpacity ?? (item.color ? 0.92 : 0);
      const textColor = item.textColor ?? '#ffffff';
      const fs = item.fontSize || 16;

      if (bgOpacity > 0.01) {
        drawRoundedRect(ctx, -item.width / 2, -item.height / 2, item.width, item.height, 8);
        ctx.fillStyle = hexToRgba(bgColor, bgOpacity);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      ctx.fillStyle = textColor;
      ctx.font = `${fs}px "Segoe UI", "Microsoft YaHei", sans-serif`;
      ctx.textBaseline = 'top';
      const pad = 14;
      const maxWidth = item.width - pad * 2;
      const lines = (item.text || '').split('\n');
      let ly = -item.height / 2 + pad;
      for (const rawLine of lines) {
        let line = '';
        for (const ch of rawLine) {
          const test = line + ch;
          if (ctx.measureText(test).width > maxWidth && line) {
            ctx.fillText(line, -item.width / 2 + pad, ly);
            line = ch;
            ly += fs * 1.45;
          } else {
            line = test;
          }
        }
        ctx.fillText(line, -item.width / 2 + pad, ly);
        ly += fs * 1.45;
        if (ly > item.height / 2 - pad) break;
      }
    }

    ctx.restore();
  }

  ctx.restore();
  return canvas.toDataURL('image/png');
}
