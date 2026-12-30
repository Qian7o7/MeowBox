import type { CanvasItem, ViewportState } from '../types';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapGuide {
  orientation: 'v' | 'h';
  pos: number;
}

export function screenToWorld(
  screenX: number,
  screenY: number,
  viewport: ViewportState
): Point {
  return {
    x: (screenX - viewport.x) / viewport.zoom,
    y: (screenY - viewport.y) / viewport.zoom,
  };
}

export function worldToScreen(
  worldX: number,
  worldY: number,
  viewport: ViewportState
): Point {
  return {
    x: worldX * viewport.zoom + viewport.x,
    y: worldY * viewport.zoom + viewport.y,
  };
}

export function computeBounds(items: CanvasItem[]): Rect | null {
  if (items.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const item of items) {
    minX = Math.min(minX, item.x);
    minY = Math.min(minY, item.y);
    maxX = Math.max(maxX, item.x + item.width);
    maxY = Math.max(maxY, item.y + item.height);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
  };
}

export function fitBoundsToViewport(
  bounds: Rect,
  containerWidth: number,
  containerHeight: number,
  padding = 64
): ViewportState {
  const availW = Math.max(100, containerWidth - padding * 2);
  const availH = Math.max(100, containerHeight - padding * 2);
  const zoom = Math.max(0.08, Math.min(2.5, Math.min(availW / bounds.width, availH / bounds.height)));
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  return {
    zoom,
    x: containerWidth / 2 - cx * zoom,
    y: containerHeight / 2 - cy * zoom,
  };
}

export function computeSnapGuides(
  movingBounds: Rect,
  otherItems: CanvasItem[],
  zoom: number,
  screenThreshold = 7
): { dx: number; dy: number; guides: SnapGuide[] } {
  const threshold = screenThreshold / Math.max(0.05, zoom);

  const mLeft = movingBounds.x;
  const mRight = movingBounds.x + movingBounds.width;
  const mCenterX = movingBounds.x + movingBounds.width / 2;

  const mTop = movingBounds.y;
  const mBottom = movingBounds.y + movingBounds.height;
  const mCenterY = movingBounds.y + movingBounds.height / 2;

  let bestDx: number | null = null;
  let bestDxAbs = threshold;
  let snapXPos: number | null = null;

  let bestDy: number | null = null;
  let bestDyAbs = threshold;
  let snapYPos: number | null = null;

  const movingXs = [mLeft, mCenterX, mRight];
  const movingYs = [mTop, mCenterY, mBottom];

  for (const item of otherItems) {
    const oXs = [item.x, item.x + item.width / 2, item.x + item.width];
    const oYs = [item.y, item.y + item.height / 2, item.y + item.height];

    for (const mx of movingXs) {
      for (const ox of oXs) {
        const diff = ox - mx;
        const abs = Math.abs(diff);
        if (abs < bestDxAbs) {
          bestDxAbs = abs;
          bestDx = diff;
          snapXPos = ox;
        }
      }
    }

    for (const my of movingYs) {
      for (const oy of oYs) {
        const diff = oy - my;
        const abs = Math.abs(diff);
        if (abs < bestDyAbs) {
          bestDyAbs = abs;
          bestDy = diff;
          snapYPos = oy;
        }
      }
    }
  }

  const guides: SnapGuide[] = [];
  if (snapXPos !== null) guides.push({ orientation: 'v', pos: snapXPos });
  if (snapYPos !== null) guides.push({ orientation: 'h', pos: snapYPos });

  return {
    dx: bestDx ?? 0,
    dy: bestDy ?? 0,
    guides,
  };
}

export type AlignMode = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

export function alignItems(items: CanvasItem[], mode: AlignMode): CanvasItem[] {
  const bounds = computeBounds(items);
  if (!bounds) return items;
  return items.map((item) => {
    if (item.locked) return item;
    switch (mode) {
      case 'left':
        return { ...item, x: bounds.x };
      case 'centerX':
        return { ...item, x: bounds.x + (bounds.width - item.width) / 2 };
      case 'right':
        return { ...item, x: bounds.x + bounds.width - item.width };
      case 'top':
        return { ...item, y: bounds.y };
      case 'centerY':
        return { ...item, y: bounds.y + (bounds.height - item.height) / 2 };
      case 'bottom':
        return { ...item, y: bounds.y + bounds.height - item.height };
    }
  });
}

export function distributeItems(
  items: CanvasItem[],
  axis: 'horizontal' | 'vertical'
): CanvasItem[] {
  if (items.length < 3) return items;
  const sorted = [...items].sort((a, b) => (axis === 'horizontal' ? a.x - b.x : a.y - b.y));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];

  const totalSpan =
    axis === 'horizontal'
      ? last.x + last.width - first.x
      : last.y + last.height - first.y;
  const sumSizes = sorted.reduce(
    (acc, it) => acc + (axis === 'horizontal' ? it.width : it.height),
    0
  );
  const gap = (totalSpan - sumSizes) / (sorted.length - 1);

  let cursor = axis === 'horizontal' ? first.x : first.y;
  const updated = new Map<string, CanvasItem>();
  for (const item of sorted) {
    if (!item.locked) {
      updated.set(
        item.id,
        axis === 'horizontal' ? { ...item, x: cursor } : { ...item, y: cursor }
      );
    } else {
      updated.set(item.id, item);
    }
    cursor += (axis === 'horizontal' ? item.width : item.height) + gap;
  }

  return items.map((it) => updated.get(it.id) ?? it);
}

// Neat shelf/grid auto-pack similar to PureRef Arrange Optimal
export function autoPackItems(items: CanvasItem[], gap = 24): CanvasItem[] {
  const movable = items.filter((it) => !it.locked && it.type !== 'frame');
  if (movable.length === 0) return items;

  const bounds = computeBounds(movable);
  const originX = bounds ? bounds.x : 0;
  const originY = bounds ? bounds.y : 0;

  // Target row width derived from total area
  const totalArea = movable.reduce((sum, it) => sum + it.width * it.height, 0);
  const targetWidth = Math.max(
    Math.max(...movable.map((it) => it.width)),
    Math.sqrt(totalArea * 1.45)
  );

  // Normalize image sizes softly? Keep current sizes so user scale intent stays intact
  const sorted = [...movable].sort((a, b) => b.height - a.height);
  let cursorX = originX;
  let cursorY = originY;
  let rowHeight = 0;

  const positioned = new Map<string, CanvasItem>();
  for (const item of sorted) {
    if (cursorX > originX && cursorX + item.width - originX > targetWidth) {
      cursorX = originX;
      cursorY += rowHeight + gap;
      rowHeight = 0;
    }
    positioned.set(item.id, { ...item, x: cursorX, y: cursorY });
    cursorX += item.width + gap;
    rowHeight = Math.max(rowHeight, item.height);
  }

  return items.map((it) => positioned.get(it.id) ?? it);
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}
