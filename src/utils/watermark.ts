export type WatermarkType = 'text' | 'image';

export type WatermarkPosition =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left'
  | 'center'
  | 'tile'
  | 'custom';

export type WatermarkAnchor =
  | 'tl'
  | 'tc'
  | 'tr'
  | 'ml'
  | 'mc'
  | 'mr'
  | 'bl'
  | 'bc'
  | 'br'
  | 'custom';

export type WatermarkBlendMode =
  | 'source-over'
  | 'overlay'
  | 'soft-light'
  | 'screen'
  | 'multiply';

export interface TextWatermarkConfig {
  text: string;
  color: string;
  fontSizeRatio: number; // 1..15 (% of image short side)
  shadow: boolean;
  opacity: number; // 0.05..1
  position: WatermarkPosition;
  customX: number; // 0..100 (% of width)
  customY: number; // 0..100 (% of height)
  rotation: number; // -180..180 degrees
  marginPercent: number; // 0..15 (% of image short side)
  tileGap: number; // 1.5..6
}

export interface ImageWatermarkConfig {
  imagePath: string;
  sizePercent: number; // 3..100 (% of target image width)
  xPercent: number; // 0..100 (center X as % of output width)
  yPercent: number; // 0..100 (center Y as % of output height)
  anchor: WatermarkAnchor;
  marginPercent: number; // 0..15 (% of image short side)
  opacity: number; // 0.05..1
  rotation: number; // -180..180 degrees
  blendMode: WatermarkBlendMode;
  tiled: boolean;
  tileGapX: number; // 0.2..4 (multiplier of watermark width)
  tileGapY: number; // 0.2..4 (multiplier of watermark height)
  stagger: boolean; // brick/honeycomb row offset when tiled
}

export interface WatermarkSettings {
  type: WatermarkType;
  textConfig: TextWatermarkConfig;
  imageConfig: ImageWatermarkConfig;
}

export const DEFAULT_TEXT_WATERMARK: TextWatermarkConfig = {
  text: '@MeowBox',
  color: '#ffffff',
  fontSizeRatio: 4,
  shadow: true,
  opacity: 0.45,
  position: 'bottom-right',
  customX: 50,
  customY: 50,
  rotation: 0,
  marginPercent: 3,
  tileGap: 3,
};

export const DEFAULT_IMAGE_WATERMARK: ImageWatermarkConfig = {
  imagePath: '',
  sizePercent: 24,
  xPercent: 84,
  yPercent: 86,
  anchor: 'br',
  marginPercent: 4,
  opacity: 0.5,
  rotation: 0,
  blendMode: 'source-over',
  tiled: false,
  tileGapX: 1.0,
  tileGapY: 1.0,
  stagger: true,
};

export const DEFAULT_WATERMARK: WatermarkSettings = {
  type: 'text',
  textConfig: { ...DEFAULT_TEXT_WATERMARK },
  imageConfig: { ...DEFAULT_IMAGE_WATERMARK },
};

function mapLegacyPositionToAnchor(pos: string | undefined): WatermarkAnchor {
  switch (pos) {
    case 'top-left':
      return 'tl';
    case 'top-right':
      return 'tr';
    case 'bottom-left':
      return 'bl';
    case 'bottom-right':
      return 'br';
    case 'center':
      return 'mc';
    case 'custom':
      return 'custom';
    default:
      return 'br';
  }
}

export function normalizeWatermarkSettings(raw: unknown): WatermarkSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      type: 'text',
      textConfig: { ...DEFAULT_TEXT_WATERMARK },
      imageConfig: { ...DEFAULT_IMAGE_WATERMARK },
    };
  }
  const obj = raw as Record<string, unknown>;
  const type: WatermarkType = obj.type === 'image' ? 'image' : 'text';

  if (obj.textConfig && typeof obj.textConfig === 'object') {
    const rawImg =
      obj.imageConfig && typeof obj.imageConfig === 'object'
        ? (obj.imageConfig as Record<string, unknown>)
        : {};

    const anchor =
      typeof rawImg.anchor === 'string'
        ? (rawImg.anchor as WatermarkAnchor)
        : mapLegacyPositionToAnchor(rawImg.position as string | undefined);

    const tiled =
      typeof rawImg.tiled === 'boolean'
        ? rawImg.tiled
        : rawImg.position === 'tile';

    const sizePercent =
      typeof rawImg.sizePercent === 'number'
        ? rawImg.sizePercent
        : typeof rawImg.sizeRatio === 'number'
        ? rawImg.sizeRatio
        : DEFAULT_IMAGE_WATERMARK.sizePercent;

    const xPercent =
      typeof rawImg.xPercent === 'number'
        ? rawImg.xPercent
        : typeof rawImg.customX === 'number'
        ? rawImg.customX
        : DEFAULT_IMAGE_WATERMARK.xPercent;

    const yPercent =
      typeof rawImg.yPercent === 'number'
        ? rawImg.yPercent
        : typeof rawImg.customY === 'number'
        ? rawImg.customY
        : DEFAULT_IMAGE_WATERMARK.yPercent;

    const blendMode =
      typeof rawImg.blendMode === 'string'
        ? (rawImg.blendMode as WatermarkBlendMode)
        : DEFAULT_IMAGE_WATERMARK.blendMode;

    return {
      type,
      textConfig: {
        ...DEFAULT_TEXT_WATERMARK,
        ...(obj.textConfig as Partial<TextWatermarkConfig>),
      },
      imageConfig: {
        ...DEFAULT_IMAGE_WATERMARK,
        imagePath:
          typeof rawImg.imagePath === 'string' ? rawImg.imagePath : '',
        sizePercent: Math.max(3, Math.min(100, sizePercent)),
        xPercent: Math.max(0, Math.min(100, xPercent)),
        yPercent: Math.max(0, Math.min(100, yPercent)),
        anchor,
        marginPercent:
          typeof rawImg.marginPercent === 'number'
            ? rawImg.marginPercent
            : DEFAULT_IMAGE_WATERMARK.marginPercent,
        opacity:
          typeof rawImg.opacity === 'number'
            ? rawImg.opacity
            : DEFAULT_IMAGE_WATERMARK.opacity,
        rotation:
          typeof rawImg.rotation === 'number'
            ? rawImg.rotation
            : DEFAULT_IMAGE_WATERMARK.rotation,
        blendMode,
        tiled,
        tileGapX:
          typeof rawImg.tileGapX === 'number'
            ? rawImg.tileGapX
            : DEFAULT_IMAGE_WATERMARK.tileGapX,
        tileGapY:
          typeof rawImg.tileGapY === 'number'
            ? rawImg.tileGapY
            : DEFAULT_IMAGE_WATERMARK.tileGapY,
        stagger:
          typeof rawImg.stagger === 'boolean'
            ? rawImg.stagger
            : DEFAULT_IMAGE_WATERMARK.stagger,
      },
    };
  }

  // Migrate very old flat config
  const legacyOpacity =
    typeof obj.opacity === 'number' ? obj.opacity : DEFAULT_TEXT_WATERMARK.opacity;
  const legacyPos =
    typeof obj.position === 'string'
      ? (obj.position as WatermarkPosition)
      : DEFAULT_TEXT_WATERMARK.position;
  const legacyRot = typeof obj.rotation === 'number' ? obj.rotation : 0;
  const legacyMargin =
    typeof obj.marginPercent === 'number'
      ? obj.marginPercent
      : DEFAULT_TEXT_WATERMARK.marginPercent;
  const legacyTileGap =
    typeof obj.tileGap === 'number' ? obj.tileGap : DEFAULT_TEXT_WATERMARK.tileGap;

  return {
    type,
    textConfig: {
      ...DEFAULT_TEXT_WATERMARK,
      text: typeof obj.text === 'string' ? obj.text : DEFAULT_TEXT_WATERMARK.text,
      color: typeof obj.color === 'string' ? obj.color : DEFAULT_TEXT_WATERMARK.color,
      fontSizeRatio:
        typeof obj.fontSizeRatio === 'number'
          ? obj.fontSizeRatio
          : DEFAULT_TEXT_WATERMARK.fontSizeRatio,
      shadow: typeof obj.shadow === 'boolean' ? obj.shadow : DEFAULT_TEXT_WATERMARK.shadow,
      opacity: legacyOpacity,
      position: legacyPos,
      rotation: legacyRot,
      marginPercent: legacyMargin,
      tileGap: legacyTileGap,
    },
    imageConfig: {
      ...DEFAULT_IMAGE_WATERMARK,
      imagePath: typeof obj.imagePath === 'string' ? obj.imagePath : '',
      sizePercent:
        typeof obj.imageSizeRatio === 'number'
          ? Math.max(3, Math.min(100, obj.imageSizeRatio))
          : DEFAULT_IMAGE_WATERMARK.sizePercent,
      anchor: mapLegacyPositionToAnchor(legacyPos),
      tiled: legacyPos === 'tile',
      opacity: legacyOpacity,
      rotation: legacyRot,
      marginPercent: legacyMargin,
    },
  };
}

/**
 * Computes exact pixel size and center point for an image watermark.
 * Shared 1:1 between interactive React overlay and Canvas 2D renderer.
 */
export function computeImageWatermarkBox(
  stageW: number,
  stageH: number,
  natW: number,
  natH: number,
  cfg: ImageWatermarkConfig
): { cx: number; cy: number; drawW: number; drawH: number } {
  const safeNatW = Math.max(1, natW);
  const safeNatH = Math.max(1, natH);
  const ratio = Math.max(3, Math.min(100, cfg.sizePercent || 24)) / 100;

  const drawW = Math.max(4, stageW * ratio);
  const drawH = Math.max(4, drawW * (safeNatH / safeNatW));

  if (cfg.anchor && cfg.anchor !== 'custom') {
    const pos = computeAnchorCenter(cfg.anchor, stageW, stageH, drawW, drawH, cfg.marginPercent);
    return {
      cx: (pos.xPercent / 100) * stageW,
      cy: (pos.yPercent / 100) * stageH,
      drawW,
      drawH,
    };
  }

  return {
    cx: (Math.max(0, Math.min(100, cfg.xPercent ?? 50)) / 100) * stageW,
    cy: (Math.max(0, Math.min(100, cfg.yPercent ?? 50)) / 100) * stageH,
    drawW,
    drawH,
  };
}

export function computeAnchorCenter(
  anchor: WatermarkAnchor,
  stageW: number,
  stageH: number,
  drawW: number,
  drawH: number,
  marginPercent: number
): { xPercent: number; yPercent: number } {
  const shortSide = Math.min(stageW, stageH);
  const margin = shortSide * (Math.max(0, Math.min(20, marginPercent)) / 100);

  let cx = stageW / 2;
  let cy = stageH / 2;

  if (anchor === 'tl' || anchor === 'ml' || anchor === 'bl') {
    cx = margin + drawW / 2;
  } else if (anchor === 'tr' || anchor === 'mr' || anchor === 'br') {
    cx = stageW - margin - drawW / 2;
  }

  if (anchor === 'tl' || anchor === 'tc' || anchor === 'tr') {
    cy = margin + drawH / 2;
  } else if (anchor === 'bl' || anchor === 'bc' || anchor === 'br') {
    cy = stageH - margin - drawH / 2;
  }

  return {
    xPercent: Math.max(0, Math.min(100, (cx / Math.max(1, stageW)) * 100)),
    yPercent: Math.max(0, Math.min(100, (cy / Math.max(1, stageH)) * 100)),
  };
}

export function drawWatermarkOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  cfg: TextWatermarkConfig
): void {
  const text = (cfg.text || '').trim();
  if (!text) return;

  const shortSide = Math.min(width, height);
  // Fixed: no artificial 12px floor so 1%–6% scale smoothly and visibly on preview & export
  const fontSize = Math.max(3, shortSide * (cfg.fontSizeRatio / 100));
  const margin = Math.max(2, shortSide * (cfg.marginPercent / 100));
  const rad = ((cfg.rotation || 0) * Math.PI) / 180;

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, cfg.opacity ?? 0.45));
  ctx.fillStyle = cfg.color || '#ffffff';
  ctx.font = `600 ${fontSize}px "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif`;

  if (cfg.shadow) {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = Math.max(1, fontSize * 0.18);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = Math.max(0.5, fontSize * 0.06);
  }

  if (cfg.position === 'tile') {
    const metrics = ctx.measureText(text);
    const stepX = Math.max(fontSize * 2.5, metrics.width * Math.max(1.3, cfg.tileGap * 0.55));
    const stepY = Math.max(fontSize * 2, fontSize * Math.max(2.2, cfg.tileGap * 1.4));
    const diag = Math.hypot(width, height);

    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    let row = 0;
    for (let y = -diag; y <= diag; y += stepY) {
      const offsetX = row % 2 === 0 ? 0 : stepX / 2;
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.fillText(text, x + offsetX, y);
      }
      row++;
    }
    ctx.restore();
    return;
  }

  if (cfg.position === 'custom') {
    const cx = (Math.max(0, Math.min(100, cfg.customX ?? 50)) / 100) * width;
    const cy = (Math.max(0, Math.min(100, cfg.customY ?? 50)) / 100) * height;
    ctx.translate(cx, cy);
    ctx.rotate(rad);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
    return;
  }

  if (cfg.position === 'center') {
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 0, 0);
    ctx.restore();
    return;
  }

  let x = margin;
  let y = margin;
  if (cfg.position === 'top-left') {
    x = margin;
    y = margin;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  } else if (cfg.position === 'top-right') {
    x = width - margin;
    y = margin;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
  } else if (cfg.position === 'bottom-left') {
    x = margin;
    y = height - margin;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
  } else {
    x = width - margin;
    y = height - margin;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
  }

  ctx.translate(x, y);
  if (rad !== 0) ctx.rotate(rad);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

export function drawImageWatermarkOnContext(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  wmImg: HTMLImageElement,
  cfg: ImageWatermarkConfig
): void {
  const natW = wmImg.naturalWidth || wmImg.width || 0;
  const natH = wmImg.naturalHeight || wmImg.height || 0;
  if (natW <= 0 || natH <= 0) return;

  const { cx, cy, drawW, drawH } = computeImageWatermarkBox(width, height, natW, natH, cfg);
  const rad = ((cfg.rotation || 0) * Math.PI) / 180;

  ctx.save();
  ctx.globalAlpha = Math.max(0.05, Math.min(1, cfg.opacity ?? 0.5));
  ctx.globalCompositeOperation = cfg.blendMode || 'source-over';

  if (cfg.tiled) {
    const stepX = Math.max(drawW * 1.05, drawW * (1 + Math.max(0.1, cfg.tileGapX ?? 1)));
    const stepY = Math.max(drawH * 1.05, drawH * (1 + Math.max(0.1, cfg.tileGapY ?? 1)));
    const diag = Math.hypot(width, height);

    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);

    let row = 0;
    for (let y = -diag; y <= diag; y += stepY) {
      const offsetX = cfg.stagger && row % 2 !== 0 ? stepX / 2 : 0;
      for (let x = -diag; x <= diag; x += stepX) {
        ctx.drawImage(wmImg, x + offsetX - drawW / 2, y - drawH / 2, drawW, drawH);
      }
      row++;
    }
    ctx.restore();
    return;
  }

  ctx.translate(cx, cy);
  if (rad !== 0) ctx.rotate(rad);
  ctx.drawImage(wmImg, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function renderWatermarkedImage(
  mediaUrl: string,
  settings: WatermarkSettings,
  watermarkImageUrl?: string
): Promise<string | null> {
  const baseImg = await loadImg(mediaUrl);
  if (!baseImg || !baseImg.naturalWidth || !baseImg.naturalHeight) return null;

  const w = baseImg.naturalWidth;
  const h = baseImg.naturalHeight;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.drawImage(baseImg, 0, 0, w, h);

    if (settings.type === 'image') {
      if (!watermarkImageUrl) return null;
      const wmImg = await loadImg(watermarkImageUrl);
      if (!wmImg) return null;
      drawImageWatermarkOnContext(ctx, w, h, wmImg, settings.imageConfig);
    } else {
      drawWatermarkOnContext(ctx, w, h, settings.textConfig);
    }

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}
