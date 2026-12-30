import { useEffect, useRef, useState } from 'react';
import { Move, Upload } from 'lucide-react';
import {
  computeImageWatermarkBox,
  drawImageWatermarkOnContext,
  drawWatermarkOnContext,
  type ImageWatermarkConfig,
  type TextWatermarkConfig,
  type WatermarkType,
} from '../utils/watermark';

interface WatermarkStageProps {
  mode: WatermarkType;
  targetImgEl: HTMLImageElement | null;
  targetLabel: string;
  wmImgEl: HTMLImageElement | null;
  textCfg: TextWatermarkConfig;
  imageCfg: ImageWatermarkConfig;
  onUpdateText: (patch: Partial<TextWatermarkConfig>) => void;
  onUpdateImage: (patch: Partial<ImageWatermarkConfig>) => void;
  onChooseWatermarkImage: () => void;
}

type DragAction =
  | {
      kind: 'move';
      startX: number;
      startY: number;
      origCx: number;
      origCy: number;
    }
  | {
      kind: 'scale';
      centerX: number;
      centerY: number;
      origDist: number;
      origSizePercent: number;
    }
  | {
      kind: 'rotate';
      centerX: number;
      centerY: number;
      startAngle: number;
      origRotation: number;
    };

export function WatermarkStage({
  mode,
  targetImgEl,
  targetLabel,
  wmImgEl,
  textCfg,
  imageCfg,
  onUpdateText,
  onUpdateImage,
  onChooseWatermarkImage,
}: WatermarkStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragAction | null>(null);
  const textDragRef = useRef(false);

  const [snapGuideX, setSnapGuideX] = useState(false);
  const [snapGuideY, setSnapGuideY] = useState(false);
  const [hudText, setHudText] = useState<string | null>(null);

  // Compute CSS display dimensions preserving output image aspect ratio
  const maxW = 580;
  const maxH = 290;
  let stageW = 560;
  let stageH = 240;
  if (targetImgEl && targetImgEl.naturalWidth > 0 && targetImgEl.naturalHeight > 0) {
    const scale = Math.min(maxW / targetImgEl.naturalWidth, maxH / targetImgEl.naturalHeight);
    stageW = Math.max(160, Math.round(targetImgEl.naturalWidth * scale));
    stageH = Math.max(120, Math.round(targetImgEl.naturalHeight * scale));
  }

  // Render at 2x HiDPI for razor-sharp preview (especially small text sizes!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = 2;
    canvas.width = stageW * dpr;
    canvas.height = stageH * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, stageW, stageH);

    if (targetImgEl && targetImgEl.naturalWidth > 0) {
      ctx.drawImage(targetImgEl, 0, 0, stageW, stageH);
    } else {
      const grad = ctx.createLinearGradient(0, 0, stageW, stageH);
      grad.addColorStop(0, '#1e2230');
      grad.addColorStop(0.55, '#2b2438');
      grad.addColorStop(1, '#1b2b33');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, stageW, stageH);

      const rad = ctx.createRadialGradient(
        stageW * 0.35,
        stageH * 0.38,
        12,
        stageW * 0.35,
        stageH * 0.38,
        150
      );
      rad.addColorStop(0, 'rgba(130, 142, 245, 0.32)');
      rad.addColorStop(1, 'rgba(130, 142, 245, 0)');
      ctx.fillStyle = rad;
      ctx.fillRect(0, 0, stageW, stageH);

      const rad2 = ctx.createRadialGradient(
        stageW * 0.78,
        stageH * 0.72,
        10,
        stageW * 0.78,
        stageH * 0.72,
        120
      );
      rad2.addColorStop(0, 'rgba(244, 114, 182, 0.22)');
      rad2.addColorStop(1, 'rgba(244, 114, 182, 0)');
      ctx.fillStyle = rad2;
      ctx.fillRect(0, 0, stageW, stageH);
    }

    if (mode === 'image') {
      if (wmImgEl) {
        drawImageWatermarkOnContext(ctx, stageW, stageH, wmImgEl, imageCfg);
      }
    } else {
      drawWatermarkOnContext(ctx, stageW, stageH, textCfg);
    }
  }, [mode, stageW, stageH, targetImgEl, wmImgEl, textCfg, imageCfg]);

  // Global pointer handlers for interactive watermark box drag / resize / rotate
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const action = dragRef.current;
      const stageEl = stageRef.current;
      if (!action || !stageEl) return;
      const rect = stageEl.getBoundingClientRect();

      if (action.kind === 'move') {
        let cx = action.origCx + (e.clientX - action.startX);
        let cy = action.origCy + (e.clientY - action.startY);
        let xPct = (cx / rect.width) * 100;
        let yPct = (cy / rect.height) * 100;

        // Magnetic center snap within 1.8%
        const snapX = Math.abs(xPct - 50) < 1.8;
        const snapY = Math.abs(yPct - 50) < 1.8;
        if (snapX) xPct = 50;
        if (snapY) yPct = 50;

        xPct = Math.round(Math.max(0, Math.min(100, xPct)) * 10) / 10;
        yPct = Math.round(Math.max(0, Math.min(100, yPct)) * 10) / 10;

        setSnapGuideX(snapX);
        setSnapGuideY(snapY);
        setHudText(`X: ${Math.round(xPct)}%  Y: ${Math.round(yPct)}%`);
        onUpdateImage({ anchor: 'custom', xPercent: xPct, yPercent: yPct });
        return;
      }

      if (action.kind === 'scale') {
        const dist = Math.hypot(e.clientX - action.centerX, e.clientY - action.centerY);
        const factor = dist / Math.max(8, action.origDist);
        const nextSize = Math.round(Math.max(3, Math.min(100, action.origSizePercent * factor)) * 10) / 10;
        setHudText(`大小: ${Math.round(nextSize)}%`);
        onUpdateImage({ sizePercent: nextSize });
        return;
      }

      if (action.kind === 'rotate') {
        const angle = Math.atan2(e.clientY - action.centerY, e.clientX - action.centerX);
        let deg = action.origRotation + ((angle - action.startAngle) * 180) / Math.PI;
        if (e.shiftKey) {
          deg = Math.round(deg / 15) * 15;
        } else if (Math.abs(deg) < 3) {
          deg = 0;
        }
        while (deg > 180) deg -= 360;
        while (deg < -180) deg += 360;
        const rounded = Math.round(deg);
        setHudText(`旋转: ${rounded}°`);
        onUpdateImage({ rotation: rounded });
      }
    };

    const onUp = () => {
      dragRef.current = null;
      textDragRef.current = false;
      setSnapGuideX(false);
      setSnapGuideY(false);
      setHudText(null);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [onUpdateImage]);

  const handleTextStagePointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'text' || textCfg.position === 'tile') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.round(
      Math.max(0, Math.min(100, ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100))
    );
    const yPct = Math.round(
      Math.max(0, Math.min(100, ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100))
    );
    onUpdateText({ position: 'custom', customX: xPct, customY: yPct });
  };

  const imageBox =
    mode === 'image' && wmImgEl && !imageCfg.tiled
      ? computeImageWatermarkBox(stageW, stageH, wmImgEl.naturalWidth, wmImgEl.naturalHeight, imageCfg)
      : null;

  return (
    <div className="rounded-xl border border-[#2b2b36] bg-[#101014] p-2.5 flex flex-col items-center gap-2">
      <div
        ref={stageRef}
        style={{ width: `${stageW}px`, height: `${stageH}px` }}
        className="relative max-w-full rounded-md overflow-hidden select-none shadow-inner"
      >
        <canvas
          ref={canvasRef}
          style={{ width: `${stageW}px`, height: `${stageH}px` }}
          onPointerDown={(e) => {
            if (mode === 'text' && textCfg.position !== 'tile') {
              textDragRef.current = true;
              e.currentTarget.setPointerCapture(e.pointerId);
              handleTextStagePointer(e);
            }
          }}
          onPointerMove={(e) => {
            if (textDragRef.current) handleTextStagePointer(e);
          }}
          onPointerUp={() => {
            textDragRef.current = false;
          }}
          className={`block ${
            mode === 'text' && textCfg.position !== 'tile' ? 'cursor-move' : 'cursor-default'
          }`}
        />

        {/* Empty drop/click state when no watermark image selected */}
        {mode === 'image' && !wmImgEl && (
          <button
            onClick={onChooseWatermarkImage}
            className="absolute inset-4 rounded-xl border-2 border-dashed border-[#6e7bf2]/55 bg-[#121218]/70 backdrop-blur-sm hover:bg-[#191926]/80 hover:border-[#828ef5] transition-colors flex flex-col items-center justify-center gap-1.5 text-center px-4"
          >
            <Upload className="w-6 h-6 text-[#9ba5ff]" />
            <span className="text-[12px] font-medium text-[#f0f0f5]">
              点击选择透明 PNG / WebP / SVG 水印图
            </span>
            <span className="text-[10px] text-[#8e8e9e]">
              导入后可直接在画面上拖动位置、拖拽四角等比缩放、旋转
            </span>
          </button>
        )}

        {/* Smart magnetic center snap guides */}
        {snapGuideX && (
          <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-px border-l border-dashed border-[#6e7bf2] pointer-events-none z-20" />
        )}
        {snapGuideY && (
          <div className="absolute left-0 right-0 top-1/2 -translate-y-1/2 h-px border-t border-dashed border-[#6e7bf2] pointer-events-none z-20" />
        )}

        {/* Interactive WYSIWYG Transform Box for Image Watermark */}
        {imageBox && (
          <div
            style={{
              left: `${imageBox.cx - imageBox.drawW / 2}px`,
              top: `${imageBox.cy - imageBox.drawH / 2}px`,
              width: `${imageBox.drawW}px`,
              height: `${imageBox.drawH}px`,
              transform: imageCfg.rotation ? `rotate(${imageCfg.rotation}deg)` : undefined,
              transformOrigin: 'center center',
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              dragRef.current = {
                kind: 'move',
                startX: e.clientX,
                startY: e.clientY,
                origCx: imageBox.cx,
                origCy: imageBox.cy,
              };
            }}
            className="absolute border border-[#6e7bf2] shadow-[0_0_0_1px_rgba(0,0,0,0.45)] cursor-move z-10"
          >
            {/* 4 Proportional Corner Resize Handles */}
            {[
              { key: 'nw', cls: '-left-1.5 -top-1.5 cursor-nwse-resize' },
              { key: 'ne', cls: '-right-1.5 -top-1.5 cursor-nesw-resize' },
              { key: 'sw', cls: '-left-1.5 -bottom-1.5 cursor-nesw-resize' },
              { key: 'se', cls: '-right-1.5 -bottom-1.5 cursor-nwse-resize' },
            ].map((h) => (
              <div
                key={h.key}
                title="拖拽等比缩放水印图"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  const stageRect = stageRef.current?.getBoundingClientRect();
                  if (!stageRect) return;
                  const centerX = stageRect.left + imageBox.cx;
                  const centerY = stageRect.top + imageBox.cy;
                  dragRef.current = {
                    kind: 'scale',
                    centerX,
                    centerY,
                    origDist: Math.hypot(e.clientX - centerX, e.clientY - centerY),
                    origSizePercent: imageCfg.sizePercent || 24,
                  };
                }}
                className={`absolute w-3 h-3 rounded-full bg-white border-2 border-[#6e7bf2] shadow ${h.cls}`}
              />
            ))}

            {/* Top Lollipop Rotation Handle */}
            <div className="absolute left-1/2 -translate-x-1/2 -top-5 h-5 w-px bg-[#6e7bf2] pointer-events-none" />
            <div
              title="拖拽旋转（按住 Shift 按 15° 吸附）"
              onPointerDown={(e) => {
                e.stopPropagation();
                const stageRect = stageRef.current?.getBoundingClientRect();
                if (!stageRect) return;
                const centerX = stageRect.left + imageBox.cx;
                const centerY = stageRect.top + imageBox.cy;
                dragRef.current = {
                  kind: 'rotate',
                  centerX,
                  centerY,
                  startAngle: Math.atan2(e.clientY - centerY, e.clientX - centerX),
                  origRotation: imageCfg.rotation || 0,
                };
              }}
              className="absolute left-1/2 -translate-x-1/2 -top-6 w-3 h-3 rounded-full bg-[#6e7bf2] border-2 border-white shadow cursor-grab active:cursor-grabbing"
            />
          </div>
        )}

        {/* Live drag telemetry pill */}
        {hudText && (
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/80 border border-white/15 text-[10px] font-mono text-white pointer-events-none z-30">
            {hudText}
          </div>
        )}
      </div>

      {/* Caption strip */}
      <div className="w-full flex items-center justify-between px-1 text-[10px] text-[#727280]">
        <span className="truncate">{targetLabel}</span>
        {(mode === 'image' && wmImgEl && !imageCfg.tiled) ||
        (mode === 'text' && textCfg.position !== 'tile') ? (
          <span className="flex items-center gap-1 shrink-0 ml-2">
            <Move className="w-3 h-3" />
            {mode === 'image' ? '直接拖动移动 · 四角缩放 · 顶部圆点旋转' : '直接拖动调整文字位置'}
          </span>
        ) : null}
      </div>
    </div>
  );
}
