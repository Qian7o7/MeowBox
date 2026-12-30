import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Lock,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { hexToRgba } from '../utils/color';
import { getMediaUrl } from '../utils/media';
import { renderNotanDataUrl } from '../utils/notan';
import { GridOverlay } from './GridOverlay';
import type { CanvasItem, CropRect } from '../types';

export type ResizeCorner = 'nw' | 'ne' | 'sw' | 'se';

interface CanvasNodeProps {
  item: CanvasItem;
  selected: boolean;
  editing: boolean;
  cropping: boolean;
  globalGrayscale: boolean;
  zoom: number;
  onPointerDownNode: (e: React.PointerEvent, item: CanvasItem) => void;
  onDoubleClickNode: (e: React.MouseEvent, item: CanvasItem) => void;
  onContextMenuNode: (e: React.MouseEvent, item: CanvasItem) => void;
  onStartResize: (e: React.PointerEvent, item: CanvasItem, corner: ResizeCorner) => void;
  onStartRotate: (e: React.PointerEvent, item: CanvasItem) => void;
  onChangeNoteText: (id: string, text: string) => void;
  onChangeFrameTitle: (id: string, title: string) => void;
  onApplyCrop: (id: string, crop: CropRect | undefined) => void;
  onCancelCrop: () => void;
  onUpdateNotanSplit?: (id: string, split: number) => void;
  onCopyHex: (hex: string) => void;
  onStopEditing: () => void;
}

export function CanvasNode({
  item,
  selected,
  editing,
  cropping,
  globalGrayscale,
  zoom,
  onPointerDownNode,
  onDoubleClickNode,
  onContextMenuNode,
  onStartResize,
  onStartRotate,
  onChangeNoteText,
  onChangeFrameTitle,
  onApplyCrop,
  onCancelCrop,
  onUpdateNotanSplit,
  onCopyHex,
  onStopEditing,
}: CanvasNodeProps) {
  const handleSize = Math.max(7, Math.min(14, 9 / zoom));
  const strokeWidth = Math.max(1, 1.5 / zoom);

  // Local state for video nodes
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);

  // Local draft state when cropping an image node
  const [draftCrop, setDraftCrop] = useState<CropRect>(
    item.type === 'image' && item.crop ? item.crop : { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }
  );
  const cropDragRef = useRef<{
    corner: ResizeCorner | 'move';
    startX: number;
    startY: number;
    orig: CropRect;
  } | null>(null);

  // Local Notan rendered preview data URL for image nodes
  const notanCfg = item.type === 'image' ? item.notan : undefined;
  const notanKey =
    item.type === 'image' && notanCfg?.enabled
      ? `${item.filePath}|${notanCfg.levels}|${notanCfg.thresholds.join(',')}|${notanCfg.blur}|${notanCfg.invert}`
      : '';
  const [notanUrl, setNotanUrl] = useState<string | null>(null);
  const splitDragRef = useRef(false);

  useEffect(() => {
    if (!notanKey || item.type !== 'image' || !notanCfg?.enabled || item.mediaType === 'video') {
      setNotanUrl(null);
      return;
    }
    let cancelled = false;
    renderNotanDataUrl(getMediaUrl(item.filePath), notanCfg, 960).then((url) => {
      if (!cancelled) setNotanUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [notanKey]);

  const transformStyle: React.CSSProperties = {
    position: 'absolute',
    left: `${item.x}px`,
    top: `${item.y}px`,
    width: `${item.width}px`,
    height: `${item.height}px`,
    transform: item.rotation ? `rotate(${item.rotation}deg)` : undefined,
    transformOrigin: 'center center',
    zIndex: item.zIndex,
  };

  const renderHandles = () => {
    if (!selected || item.locked || cropping) return null;
    const corners: { id: ResizeCorner; style: React.CSSProperties; cursor: string }[] = [
      { id: 'nw', style: { left: -handleSize / 2, top: -handleSize / 2 }, cursor: 'nwse-resize' },
      { id: 'ne', style: { right: -handleSize / 2, top: -handleSize / 2 }, cursor: 'nesw-resize' },
      { id: 'sw', style: { left: -handleSize / 2, bottom: -handleSize / 2 }, cursor: 'nesw-resize' },
      { id: 'se', style: { right: -handleSize / 2, bottom: -handleSize / 2 }, cursor: 'nwse-resize' },
    ];
    return (
      <>
        {corners.map((c) => (
          <div
            key={c.id}
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartResize(e, item, c.id);
            }}
            style={{
              ...c.style,
              width: `${handleSize}px`,
              height: `${handleSize}px`,
              cursor: c.cursor,
              borderWidth: `${Math.max(1, 1.5 / zoom)}px`,
            }}
            className="absolute bg-white border-[#6e7bf2] rounded-[2px] z-20"
          />
        ))}
        {item.type === 'image' && (
          <div
            onPointerDown={(e) => {
              e.stopPropagation();
              onStartRotate(e, item);
            }}
            title="拖拽旋转（按住 Shift 15° 吸附）"
            style={{
              left: '50%',
              top: `${-22 / zoom}px`,
              width: `${handleSize * 1.15}px`,
              height: `${handleSize * 1.15}px`,
              marginLeft: `${(-handleSize * 1.15) / 2}px`,
              borderWidth: `${Math.max(1, 1.5 / zoom)}px`,
              cursor: 'grab',
            }}
            className="absolute rounded-full bg-[#6e7bf2] border-white z-20"
          />
        )}
      </>
    );
  };

  if (item.type === 'frame') {
    return (
      <div
        style={{
          ...transformStyle,
          backgroundColor: `${item.color}14`,
          border: `${strokeWidth}px solid ${selected ? '#828ef5' : `${item.color}75`}`,
          borderRadius: `${8 / zoom}px`,
        }}
        onPointerDown={(e) => onPointerDownNode(e, item)}
        onDoubleClick={(e) => onDoubleClickNode(e, item)}
        onContextMenu={(e) => onContextMenuNode(e, item)}
        className="group"
      >
        <div
          style={{
            top: `${-24 / zoom}px`,
            fontSize: `${Math.max(11, Math.min(24, 13 / zoom))}px`,
            color: item.color,
          }}
          className="absolute left-0 flex items-center gap-1 font-semibold whitespace-nowrap select-none"
        >
          {editing ? (
            <input
              autoFocus
              value={item.title}
              onPointerDown={(e) => e.stopPropagation()}
              onChange={(e) => onChangeFrameTitle(item.id, e.target.value)}
              onBlur={onStopEditing}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'Escape') onStopEditing();
              }}
              className="bg-[#18181d] border border-[#6e7bf2] rounded px-1.5 py-0.5 text-white outline-none"
            />
          ) : (
            <span>{item.title || '参考分组'}</span>
          )}
          {item.locked && <Lock className="w-3 h-3 opacity-80" />}
        </div>
        {renderHandles()}
      </div>
    );
  }

  if (item.type === 'palette') {
    const isVert = item.layout === 'vertical';
    return (
      <div
        style={{
          ...transformStyle,
          borderRadius: '10px',
          border: `${strokeWidth}px solid ${selected ? '#828ef5' : '#32323e'}`,
          boxShadow: selected
            ? `0 0 0 ${strokeWidth * 1.5}px rgba(110,123,242,0.32), 0 10px 28px rgba(0,0,0,0.45)`
            : '0 8px 24px rgba(0,0,0,0.36)',
        }}
        onPointerDown={(e) => onPointerDownNode(e, item)}
        onDoubleClick={(e) => onDoubleClickNode(e, item)}
        onContextMenu={(e) => onContextMenuNode(e, item)}
        className="bg-[#1b1b22] flex flex-col overflow-hidden"
      >
        <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#d4d4de] border-b border-[#2a2a35] flex items-center justify-between shrink-0">
          <span className="truncate">{item.title || '色卡'}</span>
          {item.locked && <Lock className="w-3 h-3 text-amber-300 shrink-0" />}
        </div>
        <div
          className={`flex-1 flex ${isVert ? 'flex-col' : 'flex-row'} gap-1 p-1.5 min-h-0`}
        >
          {item.colors.map((hex, i) => (
            <button
              key={`${hex}-${i}`}
              title={`点击复制 ${hex}`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                onCopyHex(hex);
              }}
              style={{ backgroundColor: hex }}
              className="flex-1 min-w-0 min-h-0 rounded-md border border-white/15 hover:scale-[1.03] transition-transform cursor-pointer flex items-end justify-center pb-1 overflow-hidden group/sw"
            >
              <span className="text-[9px] font-mono px-1 rounded bg-black/55 text-white opacity-0 group-hover/sw:opacity-100 transition-opacity leading-tight">
                {hex.toUpperCase()}
              </span>
            </button>
          ))}
        </div>
        {renderHandles()}
      </div>
    );
  }

  if (item.type === 'note') {
    const bgColor = item.bgColor ?? '#1e1e24';
    const bgOpacity = item.bgOpacity ?? (item.color ? 0.92 : 0);
    const textColor = item.textColor ?? '#ffffff';
    const fontSize = item.fontSize ?? 16;
    const isTransparent = bgOpacity <= 0.01;

    return (
      <div
        style={{
          ...transformStyle,
          backgroundColor: isTransparent ? 'transparent' : hexToRgba(bgColor, bgOpacity),
          border:
            selected || editing
              ? `${strokeWidth}px solid #6e7bf2`
              : isTransparent
              ? `${strokeWidth}px solid transparent`
              : `${strokeWidth}px solid rgba(255, 255, 255, 0.14)`,
          color: textColor,
          borderRadius: '8px',
          boxShadow: isTransparent
            ? 'none'
            : selected
            ? `0 0 0 ${strokeWidth * 1.5}px rgba(110,123,242,0.32), 0 10px 28px rgba(0,0,0,0.4)`
            : '0 8px 24px rgba(0,0,0,0.32)',
        }}
        onPointerDown={(e) => onPointerDownNode(e, item)}
        onDoubleClick={(e) => onDoubleClickNode(e, item)}
        onContextMenu={(e) => onContextMenuNode(e, item)}
        className={`group p-3 overflow-hidden transition-colors ${
          isTransparent && !selected && !editing ? 'hover:border-white/25 hover:border-dashed' : ''
        }`}
      >
        {editing ? (
          <textarea
            autoFocus
            value={item.text}
            placeholder="输入内容…"
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') onStopEditing();
            }}
            onChange={(e) => onChangeNoteText(item.id, e.target.value)}
            onBlur={onStopEditing}
            style={{ fontSize: `${fontSize}px`, color: textColor }}
            className="w-full h-full bg-transparent outline-none resize-none leading-relaxed select-text placeholder:text-white/35"
          />
        ) : (
          <div
            style={{ fontSize: `${fontSize}px`, color: textColor }}
            className="w-full h-full whitespace-pre-wrap break-words leading-relaxed overflow-hidden select-none"
          >
            {item.text ? (
              item.text
            ) : (
              <span className="opacity-40 text-[13px]">双击编辑便签…</span>
            )}
          </div>
        )}
        {item.locked && (
          <div className="absolute top-1.5 right-1.5 p-0.5 rounded bg-black/40 text-amber-300 pointer-events-none">
            <Lock className="w-3 h-3" />
          </div>
        )}
        {renderHandles()}
      </div>
    );
  }

  // Image / Video / PSD Node
  const applyGray = globalGrayscale || item.grayscale;
  const isVideo = item.mediaType === 'video';
  const crop = item.crop;

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = cropDragRef.current;
    if (!d) return;
    e.stopPropagation();
    const dx = (e.clientX - d.startX) / (item.width * zoom);
    const dy = (e.clientY - d.startY) / (item.height * zoom);
    const min = 0.08;
    let { x, y, width, height } = d.orig;

    if (d.corner === 'move') {
      x = Math.max(0, Math.min(1 - width, d.orig.x + dx));
      y = Math.max(0, Math.min(1 - height, d.orig.y + dy));
    } else if (d.corner === 'se') {
      width = Math.max(min, Math.min(1 - x, d.orig.width + dx));
      height = Math.max(min, Math.min(1 - y, d.orig.height + dy));
    } else if (d.corner === 'sw') {
      const nx = Math.max(0, Math.min(d.orig.x + d.orig.width - min, d.orig.x + dx));
      width = d.orig.x + d.orig.width - nx;
      x = nx;
      height = Math.max(min, Math.min(1 - y, d.orig.height + dy));
    } else if (d.corner === 'ne') {
      width = Math.max(min, Math.min(1 - x, d.orig.width + dx));
      const ny = Math.max(0, Math.min(d.orig.y + d.orig.height - min, d.orig.y + dy));
      height = d.orig.y + d.orig.height - ny;
      y = ny;
    } else if (d.corner === 'nw') {
      const nx = Math.max(0, Math.min(d.orig.x + d.orig.width - min, d.orig.x + dx));
      const ny = Math.max(0, Math.min(d.orig.y + d.orig.height - min, d.orig.y + dy));
      width = d.orig.x + d.orig.width - nx;
      height = d.orig.y + d.orig.height - ny;
      x = nx;
      y = ny;
    }
    setDraftCrop({ x, y, width, height });
  };

  return (
    <div
      style={{
        ...transformStyle,
        boxShadow: selected
          ? `0 0 0 ${strokeWidth * 1.2}px #6e7bf2, 0 12px 32px rgba(0,0,0,0.45)`
          : '0 6px 20px rgba(0,0,0,0.32)',
      }}
      onPointerDown={(e) => {
        if (cropping) {
          e.stopPropagation();
          return;
        }
        onPointerDownNode(e, item);
      }}
      onDoubleClick={(e) => onDoubleClickNode(e, item)}
      onContextMenu={(e) => onContextMenuNode(e, item)}
      className="group overflow-visible"
    >
      <div className="relative w-full h-full overflow-hidden">
        {isVideo ? (
          <>
            <video
              ref={videoRef}
              src={getMediaUrl(item.filePath)}
              muted={muted}
              loop
              playsInline
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onTimeUpdate={() => {
                const v = videoRef.current;
                if (v && v.duration) setProgress(v.currentTime / v.duration);
              }}
              style={{
                opacity: item.opacity ?? 1,
                transform: `scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`,
                filter: applyGray ? 'grayscale(100%)' : undefined,
              }}
              className="w-full h-full object-fill block pointer-events-none"
            />
            {/* Compact video controls on hover */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              className="absolute bottom-1.5 left-1.5 right-1.5 px-2 py-1 rounded-lg bg-black/75 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1.5 z-20"
            >
              <button
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  if (v.paused) v.play();
                  else v.pause();
                }}
                className="text-white hover:text-[#9ba5ff]"
                title="播放 / 暂停"
              >
                {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <button
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  v.pause();
                  v.currentTime = Math.max(0, v.currentTime - 1 / 30);
                }}
                className="text-white/80 hover:text-white"
                title="上一帧"
              >
                <SkipBack className="w-3 h-3" />
              </button>
              <button
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  v.pause();
                  v.currentTime = Math.min(v.duration || 0, v.currentTime + 1 / 30);
                }}
                className="text-white/80 hover:text-white"
                title="下一帧"
              >
                <SkipForward className="w-3 h-3" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.005}
                value={progress}
                onChange={(e) => {
                  const v = videoRef.current;
                  if (!v || !v.duration) return;
                  v.currentTime = Number(e.target.value) * v.duration;
                  setProgress(Number(e.target.value));
                }}
                className="meowbox-slider flex-1 min-w-0"
              />
              <button
                onClick={() => setMuted((m) => !m)}
                className="text-white/80 hover:text-white"
                title={muted ? '取消静音' : '静音'}
              >
                {muted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
              </button>
            </div>
          </>
        ) : (
          <>
            <img
              src={getMediaUrl(item.filePath)}
              alt={item.name}
              draggable={false}
              style={
                !cropping && crop
                  ? {
                      position: 'absolute',
                      left: `${-(crop.x / crop.width) * 100}%`,
                      top: `${-(crop.y / crop.height) * 100}%`,
                      width: `${(1 / crop.width) * 100}%`,
                      height: `${(1 / crop.height) * 100}%`,
                      opacity: item.opacity ?? 1,
                      transform: `scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`,
                      filter: applyGray ? 'grayscale(100%)' : undefined,
                      maxWidth: 'none',
                    }
                  : {
                      opacity: item.opacity ?? 1,
                      transform: `scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`,
                      filter: applyGray ? 'grayscale(100%)' : undefined,
                    }
              }
              className="w-full h-full object-fill block pointer-events-none select-none"
            />
            {item.notan?.enabled && notanUrl && (
              <>
                <img
                  src={notanUrl}
                  alt={`${item.name} notan`}
                  draggable={false}
                  style={
                    !cropping && crop
                      ? {
                          position: 'absolute',
                          left: `${-(crop.x / crop.width) * 100}%`,
                          top: `${-(crop.y / crop.height) * 100}%`,
                          width: `${(1 / crop.width) * 100}%`,
                          height: `${(1 / crop.height) * 100}%`,
                          opacity: item.opacity ?? 1,
                          transform: `scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`,
                          clipPath:
                            item.notan.compareSplit !== undefined
                              ? `inset(0 0 0 ${item.notan.compareSplit * 100}%)`
                              : undefined,
                          maxWidth: 'none',
                        }
                      : {
                          position: 'absolute',
                          inset: 0,
                          opacity: item.opacity ?? 1,
                          transform: `scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`,
                          clipPath:
                            item.notan.compareSplit !== undefined
                              ? `inset(0 0 0 ${item.notan.compareSplit * 100}%)`
                              : undefined,
                        }
                  }
                  className="w-full h-full object-fill block pointer-events-none select-none"
                />
                {!cropping && item.notan.compareSplit !== undefined && (
                  <div
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      splitDragRef.current = true;
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      if (!splitDragRef.current || !onUpdateNotanSplit) return;
                      e.stopPropagation();
                      const parentRect = e.currentTarget.parentElement?.getBoundingClientRect();
                      if (!parentRect) return;
                      const ratio = Math.max(
                        0,
                        Math.min(1, (e.clientX - parentRect.left) / Math.max(1, parentRect.width))
                      );
                      onUpdateNotanSplit(item.id, ratio);
                    }}
                    onPointerUp={(e) => {
                      splitDragRef.current = false;
                      try {
                        e.currentTarget.releasePointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                    }}
                    style={{ left: `${item.notan.compareSplit * 100}%` }}
                    title="拖拽对比原图 / 黑白二分"
                    className="absolute top-0 bottom-0 w-[3px] -ml-[1.5px] bg-white/90 shadow-[0_0_6px_rgba(0,0,0,0.8)] cursor-ew-resize z-20 flex items-center justify-center"
                  >
                    <div className="w-4 h-7 rounded-full bg-white text-[#111] shadow-md flex items-center justify-center text-[9px] font-bold pointer-events-none">
                      ↔
                    </div>
                  </div>
                )}
                <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 text-[9px] font-semibold tracking-wider text-[#c4c8ff] opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                  二分 {item.notan.levels}阶
                </div>
              </>
            )}
          </>
        )}

        {/* Composition / Form Grid Overlay */}
        {!cropping && <GridOverlay config={item.gridOverlay} />}

        {/* Interactive Non-destructive Crop Overlay */}
        {cropping && !isVideo && (
          <div
            className="absolute inset-0 bg-black/55 z-30"
            onPointerMove={handleCropPointerMove}
            onPointerUp={() => {
              cropDragRef.current = null;
            }}
          >
            <div
              style={{
                left: `${draftCrop.x * 100}%`,
                top: `${draftCrop.y * 100}%`,
                width: `${draftCrop.width * 100}%`,
                height: `${draftCrop.height * 100}%`,
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                cropDragRef.current = {
                  corner: 'move',
                  startX: e.clientX,
                  startY: e.clientY,
                  orig: draftCrop,
                };
              }}
              className="absolute border-2 border-[#6e7bf2] cursor-move shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]"
            >
              {(['nw', 'ne', 'sw', 'se'] as ResizeCorner[]).map((c) => {
                const posCls =
                  c === 'nw'
                    ? '-left-1.5 -top-1.5 cursor-nwse-resize'
                    : c === 'ne'
                    ? '-right-1.5 -top-1.5 cursor-nesw-resize'
                    : c === 'sw'
                    ? '-left-1.5 -bottom-1.5 cursor-nesw-resize'
                    : '-right-1.5 -bottom-1.5 cursor-nwse-resize';
                return (
                  <div
                    key={c}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      e.currentTarget.parentElement?.parentElement?.setPointerCapture(e.pointerId);
                      cropDragRef.current = {
                        corner: c,
                        startX: e.clientX,
                        startY: e.clientY,
                        orig: draftCrop,
                      };
                    }}
                    className={`absolute w-3 h-3 rounded-full bg-white border-2 border-[#6e7bf2] ${posCls}`}
                  />
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Crop Confirm Floating Pill */}
      {cropping && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{ transform: `scale(${Math.max(0.65, Math.min(1.5, 1 / zoom))})`, transformOrigin: 'top center' }}
          className="absolute left-1/2 -translate-x-1/2 top-full mt-2 flex items-center gap-1 px-1.5 py-1 rounded-lg bg-[#1a1a22]/95 border border-[#323240] shadow-2xl z-40 whitespace-nowrap"
        >
          <button
            onClick={() => onApplyCrop(item.id, draftCrop)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[11px]"
          >
            <Check className="w-3 h-3" /> 应用裁剪
          </button>
          <button
            onClick={() => onApplyCrop(item.id, undefined)}
            className="flex items-center gap-1 px-2 py-1 rounded bg-[#272733] hover:bg-[#333344] text-[#d4d4de] text-[11px]"
          >
            <RotateCcw className="w-3 h-3" /> 还原全图
          </button>
          <button
            onClick={onCancelCrop}
            className="p-1 rounded hover:bg-[#2c2c38] text-[#9898a6] hover:text-white"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {item.locked && (
        <div className="absolute top-1.5 right-1.5 p-1 rounded bg-black/60 text-amber-300 pointer-events-none">
          <Lock className="w-3 h-3" />
        </div>
      )}
      {renderHandles()}
    </div>
  );
}
