import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Contrast,
  Copy,
  ExternalLink,
  FileImage,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Grid,
  Heart,
  Loader2,
  Palette,
  PanelRight,
  Pause,
  Pipette,
  Play,
  Plus,
  RotateCcw,
  SkipBack,
  SkipForward,
  Stamp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAppStore, useFilteredAssets } from '../store/useAppStore';
import { getDefaultTagColor, rgbToHex, TAG_COLOR_PALETTE } from '../utils/color';
import { formatAspectRatio, formatBytes, getMediaUrl } from '../utils/media';
import {
  computeAutoThresholds,
  defaultThresholdsForLevels,
  renderNotanToCanvas,
  updateThresholdMonotonic,
} from '../utils/notan';
import { GridOverlay } from './GridOverlay';
import type { GridOverlayType, NotanConfig } from '../types';

export function LightboxModal() {
  const lightboxAssetId = useAppStore((s) => s.lightboxAssetId);
  const lightboxFromBoard = useAppStore((s) => s.lightboxFromBoard);
  const assets = useAppStore((s) => s.assets);
  const filteredAssets = useFilteredAssets();
  const tagColors = useAppStore((s) => s.tagColors);
  const closeLightbox = useAppStore((s) => s.closeLightbox);
  const openLightbox = useAppStore((s) => s.openLightbox);
  const updateAsset = useAppStore((s) => s.updateAsset);
  const toggleFavoriteAssets = useAppStore((s) => s.toggleFavoriteAssets);
  const addTagToAssets = useAppStore((s) => s.addTagToAssets);
  const removeTagFromAssets = useAppStore((s) => s.removeTagFromAssets);
  const setTagColor = useAppStore((s) => s.setTagColor);
  const addAssetsToCanvas = useAppStore((s) => s.addAssetsToCanvas);
  const copyOriginalFile = useAppStore((s) => s.copyOriginalFile);
  const copyWatermarkedImage = useAppStore((s) => s.copyWatermarkedImage);
  const copyWatermarkedFile = useAppStore((s) => s.copyWatermarkedFile);
  const addPaletteToCanvas = useAppStore((s) => s.addPaletteToCanvas);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const viewMode = useAppStore((s) => s.viewMode);
  const pushToast = useAppStore((s) => s.pushToast);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [grayscale, setGrayscale] = useState(false);
  const [eyedropperOn, setEyedropperOn] = useState(false);
  const [hoveredHex, setHoveredHex] = useState<string | null>(null);
  const [gridType, setGridType] = useState<GridOverlayType>('none');
  const [inspectorVisible, setInspectorVisible] = useState(true);

  // Editable palette state
  const [editableColors, setEditableColors] = useState<string[]>([]);
  const [activePaletteSlot, setActivePaletteSlot] = useState<number | null>(null);
  const [addingCustomColor, setAddingCustomColor] = useState(false);
  const [customColorValue, setCustomColorValue] = useState('#6e7bf2');

  // Tag input state
  const [tagInput, setTagInput] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>(TAG_COLOR_PALETTE[6]);
  const [editingColorForTag, setEditingColorForTag] = useState<string | null>(null);

  // Video state
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [videoMuted, setVideoMuted] = useState(false);

  // Notan study state
  const [notanOn, setNotanOn] = useState(false);
  const [notanCfg, setNotanCfg] = useState<NotanConfig>({
    enabled: true,
    levels: 2,
    thresholds: [128],
    blur: 1.5,
    invert: false,
  });
  const [notanCompareMode, setNotanCompareMode] = useState<'only' | 'side-by-side' | 'split'>(
    'side-by-side'
  );
  const [notanSplit, setNotanSplit] = useState(0.5);
  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const [imgDisplaySize, setImgDisplaySize] = useState<{ w: number; h: number } | null>(null);
  const notanCanvasRef = useRef<HTMLCanvasElement>(null);
  const notanSplitDragRef = useRef(false);

  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );
  const imgRef = useRef<HTMLImageElement>(null);
  const samplerCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const list = lightboxFromBoard ? assets : filteredAssets;
  const currentIndex = useMemo(
    () => list.findIndex((a) => a.id === lightboxAssetId),
    [list, lightboxAssetId]
  );
  const asset =
    (currentIndex >= 0 ? list[currentIndex] : assets.find((a) => a.id === lightboxAssetId)) ?? null;

  const isVideo = asset
    ? asset.mediaType === 'video' || /^(MP4|WEBM|MOV)$/i.test(asset.ext || '')
    : false;

  const allExistingTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of assets) {
      for (const t of a.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return Array.from(counts.keys()).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  }, [assets]);

  const paletteDirty = useMemo(() => {
    if (!asset) return false;
    if (editableColors.length !== asset.colors.length) return true;
    return editableColors.some((c, i) => c.toLowerCase() !== (asset.colors[i] || '').toLowerCase());
  }, [asset, editableColors]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setFlipX(false);
    setFlipY(false);
    setGrayscale(false);
    setHoveredHex(null);
    setActivePaletteSlot(null);
    setAddingCustomColor(false);
    setTagInput('');
    setEditingColorForTag(null);
    setPlaying(false);
    setVideoTime(0);
    setVideoDuration(0);
    setVideoLoading(
      Boolean(
        asset && (asset.mediaType === 'video' || /^(MP4|WEBM|MOV)$/i.test(asset.ext || ''))
      )
    );
    setVideoError(false);
    setNotanOn(false);
    setNotanSplit(0.5);
    setImgLoadedTick(0);
    samplerCanvasRef.current = null;
    if (asset) {
      setEditableColors([...asset.colors]);
    } else {
      setEditableColors([]);
    }
  }, [lightboxAssetId]);

  // Render live Notan study onto canvas whenever config or image changes
  useEffect(() => {
    if (!notanOn || isVideo || !lightboxAssetId) return;
    const img = imgRef.current;
    const canvas = notanCanvasRef.current;
    if (!img || !canvas || !img.complete || !img.naturalWidth) return;
    renderNotanToCanvas(img, canvas, { ...notanCfg, enabled: true }, 1200);
  }, [notanOn, notanCfg, notanCompareMode, isVideo, lightboxAssetId, imgLoadedTick]);

  // Keep side-by-side canvas strictly pixel-synced to original <img> size
  useEffect(() => {
    if (isVideo || !lightboxAssetId) {
      setImgDisplaySize(null);
      return;
    }
    const img = imgRef.current;
    if (!img) {
      setImgDisplaySize(null);
      return;
    }
    const updateSize = () => {
      if (img.clientWidth > 0 && img.clientHeight > 0) {
        setImgDisplaySize({
          w: Math.round(img.clientWidth),
          h: Math.round(img.clientHeight),
        });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(img);
    return () => ro.disconnect();
  }, [isVideo, lightboxAssetId, notanOn, notanCompareMode, inspectorVisible, imgLoadedTick]);

  useEffect(() => {
    if (!lightboxAssetId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
        return;
      }

      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isTyping) return;

      if (e.key === ' ') {
        e.preventDefault();
        if (isVideo && videoRef.current) {
          if (videoRef.current.paused) videoRef.current.play();
          else videoRef.current.pause();
        } else {
          closeLightbox();
        }
      } else if (e.key === ',' && isVideo && videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 1 / 30);
      } else if (e.key === '.' && isVideo && videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = Math.min(
          videoRef.current.duration || 0,
          videoRef.current.currentTime + 1 / 30
        );
      } else if (e.key === 'ArrowLeft' && currentIndex > 0) {
        openLightbox(list[currentIndex - 1].id, lightboxFromBoard);
      } else if (e.key === 'ArrowRight' && currentIndex >= 0 && currentIndex < list.length - 1) {
        openLightbox(list[currentIndex + 1].id, lightboxFromBoard);
      } else if (e.key.toLowerCase() === 'h') {
        setFlipX((v) => !v);
      } else if (e.key.toLowerCase() === 'v') {
        setFlipY((v) => !v);
      } else if (e.key.toLowerCase() === 'g') {
        setGrayscale((v) => !v);
      } else if (e.key.toLowerCase() === 'i' && !isVideo) {
        setEyedropperOn((v) => !v);
      } else if (e.key.toLowerCase() === 'n' && !isVideo) {
        setNotanOn((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxAssetId, currentIndex, list, lightboxFromBoard, closeLightbox, openLightbox, isVideo]);

  if (!lightboxAssetId || !asset) return null;

  const sampleColorAtEvent = (e: React.MouseEvent<HTMLImageElement>): string | null => {
    const img = imgRef.current;
    if (!img || !img.naturalWidth || !img.naturalHeight) return null;
    if (!samplerCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0);
      samplerCanvasRef.current = c;
    }
    const rect = img.getBoundingClientRect();
    let nx = (e.clientX - rect.left) / rect.width;
    let ny = (e.clientY - rect.top) / rect.height;
    if (flipX) nx = 1 - nx;
    if (flipY) ny = 1 - ny;
    const px = Math.max(0, Math.min(img.naturalWidth - 1, Math.floor(nx * img.naturalWidth)));
    const py = Math.max(0, Math.min(img.naturalHeight - 1, Math.floor(ny * img.naturalHeight)));
    const ctx = samplerCanvasRef.current.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const data = ctx.getImageData(px, py, 1, 1).data;
    return rgbToHex(data[0], data[1], data[2]);
  };

  const applySampledColor = (hex: string) => {
    const normalized = hex.toUpperCase();
    navigator.clipboard.writeText(normalized).catch(() => {});
    if (activePaletteSlot !== null && activePaletteSlot < editableColors.length) {
      setEditableColors((prev) =>
        prev.map((c, idx) => (idx === activePaletteSlot ? normalized : c))
      );
      pushToast(`已将第 ${activePaletteSlot + 1} 格替换为 ${normalized}（已复制）`, 'success');
    } else {
      setEditableColors((prev) => {
        if (prev.some((c) => c.toUpperCase() === normalized)) {
          return prev;
        }
        if (prev.length >= 12) {
          pushToast(`色卡已达上限 12 色，可先选中某格再替换（已复制 ${normalized}）`);
          return prev;
        }
        return [...prev, normalized];
      });
      if (!editableColors.some((c) => c.toUpperCase() === normalized) && editableColors.length < 12) {
        pushToast(`已吸取并添加到色卡：${normalized}（已复制）`, 'success');
      } else if (editableColors.some((c) => c.toUpperCase() === normalized)) {
        pushToast(`该颜色已在色卡中：${normalized}（已复制）`);
      }
    }
  };

  const handleAddTag = () => {
    const trimmed = tagInput.trim().replace(/^#/, '');
    if (!trimmed) return;
    addTagToAssets([asset.id], trimmed, newTagColor);
    setTagInput('');
  };

  const cycleGrid = () => {
    const order: GridOverlayType[] = ['none', 'thirds', 'diagonals', 'crosshair', 'square'];
    setGridType(order[(order.indexOf(gridType) + 1) % order.length]);
  };

  const suggestedTags = allExistingTags.filter((t) => !asset.tags.includes(t));

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0b0b0d]/96 backdrop-blur-md flex flex-col no-drag"
      onClick={closeLightbox}
    >
      {/* Top Bar */}
      <div
        className="h-12 px-4 flex items-center justify-between border-b border-white/10 bg-[#111115]/90 shrink-0 no-drag"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0 flex items-center gap-3">
          <span className="text-[13px] font-medium text-white truncate max-w-[300px]">
            {asset.name}
          </span>
          <span className="text-[11px] text-[#888894] tabular-nums shrink-0">
            {asset.width > 0 ? `${asset.width} × ${asset.height} · ` : ''}
            {asset.ext} · {formatBytes(asset.sizeBytes)}
          </span>
          {list.length > 1 && currentIndex >= 0 && (
            <span className="text-[11px] text-[#6d6d7a] tabular-nums hidden md:inline shrink-0">
              {currentIndex + 1} / {list.length}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          {!isVideo && (
            <button
              onClick={() => {
                setEyedropperOn((v) => !v);
                if (!eyedropperOn) setInspectorVisible(true);
              }}
              title="吸管取色 (I)"
              className={`h-8 px-2.5 rounded-md flex items-center gap-1.5 text-[12px] transition-colors ${
                eyedropperOn
                  ? 'bg-[#6e7bf2] text-white shadow-sm'
                  : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
              }`}
            >
              <Pipette className="w-3.5 h-3.5" />
              <span>吸管</span>
            </button>
          )}
          <button
            onClick={cycleGrid}
            title="切换构图/打形辅助网格"
            className={`h-8 px-2 rounded-md flex items-center gap-1 text-[11px] ${
              gridType !== 'none'
                ? 'bg-[#6e7bf2]/30 text-[#a5b0ff]'
                : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
            }`}
          >
            <Grid className="w-3.5 h-3.5" />
            <span>
              {gridType === 'none'
                ? '网格'
                : gridType === 'thirds'
                ? '三分'
                : gridType === 'diagonals'
                ? '对角'
                : gridType === 'crosshair'
                ? '十字'
                : '方格'}
            </span>
          </button>
          <button
            onClick={() => setFlipX((v) => !v)}
            title="水平翻转 (H)"
            className={`w-8 h-8 rounded-md flex items-center justify-center ${
              flipX ? 'bg-[#6e7bf2]/30 text-[#a5b0ff]' : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
            }`}
          >
            <FlipHorizontal2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setFlipY((v) => !v)}
            title="垂直翻转 (V)"
            className={`w-8 h-8 rounded-md flex items-center justify-center ${
              flipY ? 'bg-[#6e7bf2]/30 text-[#a5b0ff]' : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
            }`}
          >
            <FlipVertical2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => setGrayscale((v) => !v)}
            title="灰度明度检查 (G)"
            className={`w-8 h-8 rounded-md flex items-center justify-center ${
              grayscale ? 'bg-[#6e7bf2]/30 text-[#a5b0ff]' : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
            }`}
          >
            <Contrast className="w-4 h-4" />
          </button>
          {!isVideo && (
            <button
              onClick={() => setNotanOn((v) => !v)}
              title="黑白二分 / 明度形状观察 (N)"
              className={`h-8 px-2 rounded-md flex items-center gap-1 text-[11px] transition-colors ${
                notanOn
                  ? 'bg-[#6e7bf2] text-white shadow-sm'
                  : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
              }`}
            >
              <span>黑白二分</span>
            </button>
          )}
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
              setFlipX(false);
              setFlipY(false);
            }}
            title="重置视图"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#b8b8c4] hover:text-white hover:bg-white/10"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <div className="w-px h-4 bg-white/15 mx-1" />

          <button
            onClick={() => setInspectorVisible((v) => !v)}
            title={inspectorVisible ? '收起右侧属性栏' : '展开右侧属性栏'}
            className={`w-8 h-8 rounded-md flex items-center justify-center ${
              inspectorVisible
                ? 'bg-white/12 text-white'
                : 'text-[#b8b8c4] hover:text-white hover:bg-white/10'
            }`}
          >
            <PanelRight className="w-4 h-4" />
          </button>

          <button
            onClick={closeLightbox}
            title="关闭 (Esc)"
            className="w-8 h-8 rounded-md flex items-center justify-center text-[#b8b8c4] hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main 2-Column Body */}
      <div className="flex-1 min-h-0 flex">
        {/* Left Stage */}
        <div
          className="flex-1 min-w-0 relative flex flex-col"
          onClick={(e) => {
            e.stopPropagation();
            if (e.target === e.currentTarget) closeLightbox();
          }}
        >
          {/* Live Eyedropper HUD */}
          {!isVideo && eyedropperOn && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full bg-[#16161d]/92 backdrop-blur-md border border-[#6e7bf2]/55 shadow-xl pointer-events-none"
            >
              <span
                className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                style={{ backgroundColor: hoveredHex || '#2a2a35' }}
              />
              <span className="text-[12px] font-mono text-white tabular-nums">
                {hoveredHex ? hoveredHex.toUpperCase() : '#------'}
              </span>
              <span className="w-px h-3 bg-white/15" />
              <span className="text-[11px] text-[#c0c6ff]">
                {activePaletteSlot !== null
                  ? `点击大图替换当前选中色块（第 ${activePaletteSlot + 1} 格）`
                  : '点击大图添加到色卡'}
              </span>
            </div>
          )}

          {/* Media Viewport */}
          <div
            className="flex-1 min-h-0 relative overflow-hidden flex items-center justify-center"
            onWheel={(e) => {
              e.stopPropagation();
              const next = Math.max(0.25, Math.min(8, zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15)));
              setZoom(next);
            }}
            onPointerDown={(e) => {
              if (eyedropperOn || isVideo) return;
              e.stopPropagation();
              dragRef.current = { startX: e.clientX, startY: e.clientY, origX: pan.x, origY: pan.y };
            }}
            onPointerMove={(e) => {
              if (!dragRef.current) return;
              setPan({
                x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
                y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
              });
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
          >
            <div
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${
                  zoom * (flipX ? -1 : 1)
                }, ${zoom * (flipY ? -1 : 1)})`,
                filter: grayscale ? 'grayscale(100%)' : undefined,
              }}
              className="relative inline-block"
              onClick={(e) => e.stopPropagation()}
            >
              {isVideo ? (
                videoError ? (
                  <div className="px-6 py-8 rounded-2xl bg-[#16161d] border border-[#2c2c3a] flex flex-col items-center gap-3 text-center shadow-2xl">
                    <div className="text-[13px] font-medium text-[#e4e4ee]">
                      内置播放器无法解码该视频
                    </div>
                    <div className="text-[11px] text-[#8a8a9a]">
                      {asset.ext} · {formatBytes(asset.sizeBytes)}
                    </div>
                    <button
                      onClick={() => window.meowbox.openPathExternal(asset.filePath)}
                      className="mt-1 px-4 py-2 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>使用系统播放器打开</span>
                    </button>
                  </div>
                ) : (
                  <video
                    ref={videoRef}
                    src={getMediaUrl(asset.filePath)}
                    preload="auto"
                    muted={videoMuted}
                    loop
                    playsInline
                    onClick={(e) => {
                      e.stopPropagation();
                      const v = videoRef.current;
                      if (!v) return;
                      if (v.paused) v.play().catch(() => {});
                      else v.pause();
                    }}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onLoadedMetadata={() => {
                      if (videoRef.current) {
                        setVideoDuration(videoRef.current.duration || 0);
                        videoRef.current.playbackRate = playbackRate;
                      }
                    }}
                    onLoadedData={() => setVideoLoading(false)}
                    onCanPlay={() => setVideoLoading(false)}
                    onError={() => {
                      setVideoLoading(false);
                      setVideoError(true);
                    }}
                    onTimeUpdate={() => {
                      if (videoRef.current) setVideoTime(videoRef.current.currentTime);
                    }}
                    className={`${
                      inspectorVisible ? 'max-w-[calc(100vw-324px)]' : 'max-w-[92vw]'
                    } max-h-[calc(100vh-120px)] shadow-2xl block cursor-pointer`}
                  />
                )
              ) : (
                <div
                  className={
                    notanOn && notanCompareMode === 'side-by-side'
                      ? 'flex items-center gap-4'
                      : 'relative inline-block'
                  }
                >
                  <div className="relative inline-block">
                    <img
                      ref={imgRef}
                      src={getMediaUrl(asset.filePath)}
                      alt={asset.name}
                      crossOrigin="anonymous"
                      draggable={false}
                      onLoad={() => setImgLoadedTick((t) => t + 1)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (eyedropperOn) {
                          const hex = sampleColorAtEvent(e);
                          if (hex) {
                            setHoveredHex(hex);
                            applySampledColor(hex);
                          }
                        }
                      }}
                      onMouseMove={(e) => {
                        if (eyedropperOn) {
                          const hex = sampleColorAtEvent(e);
                          if (hex) setHoveredHex(hex);
                        }
                      }}
                      onMouseLeave={() => {
                        if (eyedropperOn) setHoveredHex(null);
                      }}
                      style={{
                        cursor: eyedropperOn ? 'crosshair' : 'grab',
                        display: notanOn && notanCompareMode === 'only' ? 'block' : 'block',
                      }}
                      className={`${
                        notanOn && notanCompareMode === 'side-by-side'
                          ? inspectorVisible
                            ? 'max-w-[calc((100vw-356px)/2)]'
                            : 'max-w-[45vw]'
                          : inspectorVisible
                          ? 'max-w-[calc(100vw-324px)]'
                          : 'max-w-[92vw]'
                      } ${
                        notanOn ? 'max-h-[calc(100vh-176px)]' : 'max-h-[calc(100vh-110px)]'
                      } object-contain select-none shadow-2xl ${
                        notanOn && notanCompareMode === 'only' ? 'opacity-0 pointer-events-none' : ''
                      }`}
                    />
                    {notanOn && notanCompareMode !== 'side-by-side' && (
                      <canvas
                        ref={notanCanvasRef}
                        style={
                          notanCompareMode === 'split'
                            ? { clipPath: `inset(0 0 0 ${notanSplit * 100}%)` }
                            : undefined
                        }
                        className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                      />
                    )}
                    {notanOn && notanCompareMode === 'split' && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          notanSplitDragRef.current = true;
                          e.currentTarget.setPointerCapture(e.pointerId);
                        }}
                        onPointerMove={(e) => {
                          if (!notanSplitDragRef.current) return;
                          e.stopPropagation();
                          const r = e.currentTarget.parentElement?.getBoundingClientRect();
                          if (!r) return;
                          setNotanSplit(
                            Math.max(0, Math.min(1, (e.clientX - r.left) / Math.max(1, r.width)))
                          );
                        }}
                        onPointerUp={(e) => {
                          notanSplitDragRef.current = false;
                          try {
                            e.currentTarget.releasePointerCapture(e.pointerId);
                          } catch {
                            // ignore
                          }
                        }}
                        style={{ left: `${notanSplit * 100}%` }}
                        title="拖拽对比原图 / 黑白二分"
                        className="absolute top-0 bottom-0 w-[3px] -ml-[1.5px] bg-white/95 shadow-[0_0_8px_rgba(0,0,0,0.85)] cursor-ew-resize z-20 flex items-center justify-center"
                      >
                        <div className="w-5 h-8 rounded-full bg-white text-[#111] shadow-lg flex items-center justify-center text-[10px] font-bold pointer-events-none">
                          ↔
                        </div>
                      </div>
                    )}
                    {notanOn && notanCompareMode === 'side-by-side' && (
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/65 text-[10px] text-white/85 pointer-events-none">
                        原图
                      </div>
                    )}
                    <GridOverlay config={{ type: gridType, divisions: 6 }} />
                  </div>

                  {notanOn && notanCompareMode === 'side-by-side' && (
                    <div className="relative inline-block">
                      <canvas
                        ref={notanCanvasRef}
                        style={{
                          filter: 'none',
                          ...(imgDisplaySize
                            ? { width: `${imgDisplaySize.w}px`, height: `${imgDisplaySize.h}px` }
                            : {}),
                        }}
                        className={`${
                          inspectorVisible
                            ? 'max-w-[calc((100vw-356px)/2)]'
                            : 'max-w-[45vw]'
                        } max-h-[calc(100vh-176px)] shadow-2xl block bg-[#111]`}
                      />
                      <div className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#6e7bf2]/85 text-[10px] text-white pointer-events-none">
                        黑白二分 · {notanCfg.levels}阶
                      </div>
                      <GridOverlay config={{ type: gridType, divisions: 6 }} />
                    </div>
                  )}
                </div>
              )}
              {isVideo && <GridOverlay config={{ type: gridType, divisions: 6 }} />}
            </div>

            {/* Video transcoding/loading pill */}
            {isVideo && videoLoading && !videoError && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-[#16161d]/90 backdrop-blur-md border border-white/15 text-[12px] text-[#e4e4f0] shadow-xl">
                  <Loader2 className="w-4 h-4 animate-spin text-[#8c97ff]" />
                  <span>正在准备视频播放…</span>
                </div>
              </div>
            )}

            {/* Prev / Next navigation */}
            {currentIndex > 0 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openLightbox(list[currentIndex - 1].id, lightboxFromBoard);
                }}
                title="上一张 (←)"
                className="absolute left-3.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            {currentIndex >= 0 && currentIndex < list.length - 1 && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  openLightbox(list[currentIndex + 1].id, lightboxFromBoard);
                }}
                title="下一张 (→)"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 flex items-center justify-center text-white transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}

            {/* Zoom readout for images */}
            {!isVideo && !notanOn && (
              <div className="absolute bottom-3 right-3 px-2.5 py-1 rounded-full bg-black/55 border border-white/10 text-[11px] text-[#b4b4c0] tabular-nums pointer-events-none">
                {Math.round(zoom * 100)}%
              </div>
            )}
          </div>

          {/* Notan Live Study Control Bar */}
          {!isVideo && notanOn && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="px-4 py-2 border-t border-white/10 bg-[#121218]/95 flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-[11px] shrink-0"
            >
              {/* Compare mode */}
              <div className="flex items-center bg-[#1c1c25] border border-[#2d2d3a] rounded-md p-0.5">
                {(
                  [
                    { id: 'side-by-side', label: '并排对比' },
                    { id: 'split', label: '拉帘对比' },
                    { id: 'only', label: '仅看二分' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setNotanCompareMode(m.id)}
                    className={`px-2 py-0.5 rounded text-[11px] transition-colors ${
                      notanCompareMode === m.id
                        ? 'bg-[#6e7bf2] text-white'
                        : 'text-[#9a9aa8] hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* Levels */}
              <div className="flex items-center gap-1">
                {([2, 3, 4, 5] as const).map((lv) => (
                  <button
                    key={lv}
                    onClick={() =>
                      setNotanCfg((prev) => ({
                        ...prev,
                        levels: lv,
                        thresholds: defaultThresholdsForLevels(lv),
                      }))
                    }
                    className={`px-1.5 py-0.5 rounded border text-[10px] ${
                      notanCfg.levels === lv
                        ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                        : 'bg-[#1c1c25] border-[#2d2d3a] text-[#a0a0ae] hover:text-white'
                    }`}
                  >
                    {lv}分
                  </button>
                ))}
                <button
                  onClick={() => {
                    if (!imgRef.current) return;
                    const auto = computeAutoThresholds(imgRef.current, notanCfg.levels);
                    setNotanCfg((prev) => ({ ...prev, thresholds: auto }));
                  }}
                  className="px-2 py-0.5 rounded bg-[#252534] hover:bg-[#323246] border border-[#3a3a4f] text-[10px] text-[#d0d4ff]"
                >
                  自动
                </button>
              </div>

              {/* Threshold sliders */}
              {notanCfg.thresholds.map((val, idx) => (
                <label key={idx} className="flex items-center gap-1.5 text-[#a0a0b0]">
                  <span className="shrink-0">
                    {notanCfg.thresholds.length === 1 ? '阈值' : `T${idx + 1}`}
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={254}
                    value={val}
                    onChange={(e) => {
                      setNotanCfg((prev) => ({
                        ...prev,
                        thresholds: updateThresholdMonotonic(
                          prev.thresholds,
                          idx,
                          Number(e.target.value)
                        ),
                      }));
                    }}
                    className="meowbox-slider w-20"
                  />
                  <span className="w-6 text-right tabular-nums text-[#e0e0ec]">
                    {Math.round(val)}
                  </span>
                </label>
              ))}

              {/* Simplify blur */}
              <label className="flex items-center gap-1.5 text-[#a0a0b0]">
                <span>简化</span>
                <input
                  type="range"
                  min={0}
                  max={10}
                  step={0.5}
                  value={notanCfg.blur}
                  onChange={(e) =>
                    setNotanCfg((prev) => ({ ...prev, blur: Number(e.target.value) }))
                  }
                  className="meowbox-slider w-16"
                />
                <span className="w-7 text-right tabular-nums text-[#e0e0ec]">
                  {notanCfg.blur.toFixed(1)}
                </span>
              </label>

              <button
                onClick={() => setNotanCfg((prev) => ({ ...prev, invert: !prev.invert }))}
                className={`px-2 py-0.5 rounded border text-[10px] ${
                  notanCfg.invert
                    ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                    : 'bg-[#1c1c25] border-[#2d2d3a] text-[#a0a0ae] hover:text-white'
                }`}
              >
                反相
              </button>

              <div className="flex items-center gap-1">
                <button
                  onClick={async () => {
                    const c = notanCanvasRef.current;
                    if (!c) return;
                    const dataUrl = c.toDataURL('image/png');
                    const ok = await window.meowbox.copyDataUrlToClipboard(dataUrl);
                    pushToast(ok ? '已复制黑白二分图' : '复制失败', ok ? 'success' : 'error');
                  }}
                  className="px-2 py-0.5 rounded bg-[#23232f] hover:bg-[#2f2f3f] text-[10px] text-[#e0e0ec]"
                >
                  复制
                </button>
                <button
                  onClick={async () => {
                    const c = notanCanvasRef.current;
                    if (!c) return;
                    const dataUrl = c.toDataURL('image/png');
                    const saved = await window.meowbox.saveDataUrlPng(
                      dataUrl,
                      `${asset.name}_二分.png`
                    );
                    if (saved) pushToast('已导出黑白二分 PNG', 'success');
                  }}
                  className="px-2 py-0.5 rounded bg-[#23232f] hover:bg-[#2f2f3f] text-[10px] text-[#e0e0ec]"
                >
                  导出
                </button>
              </div>
            </div>
          )}

          {/* Video controls footer */}
          {isVideo && (
            <div
              className="h-14 px-4 flex items-center justify-center gap-3 border-t border-white/10 bg-[#111115]/90 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center gap-2.5 w-full max-w-[640px]">
                <button
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    if (v.paused) v.play();
                    else v.pause();
                  }}
                  className="w-8 h-8 rounded-full bg-[#6e7bf2] hover:bg-[#7d89f4] flex items-center justify-center text-white shrink-0"
                  title="播放 / 暂停 (Space)"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    v.pause();
                    v.currentTime = Math.max(0, v.currentTime - 1 / 30);
                  }}
                  className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] text-white flex items-center gap-1 shrink-0"
                  title="上一帧 (,)"
                >
                  <SkipBack className="w-3.5 h-3.5" /> -1帧
                </button>
                <button
                  onClick={() => {
                    const v = videoRef.current;
                    if (!v) return;
                    v.pause();
                    v.currentTime = Math.min(videoDuration, v.currentTime + 1 / 30);
                  }}
                  className="px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-[11px] text-white flex items-center gap-1 shrink-0"
                  title="下一帧 (.)"
                >
                  +1帧 <SkipForward className="w-3.5 h-3.5" />
                </button>
                <input
                  type="range"
                  min={0}
                  max={videoDuration || 1}
                  step={0.01}
                  value={videoTime}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    if (videoRef.current) videoRef.current.currentTime = t;
                    setVideoTime(t);
                  }}
                  className="meowbox-slider flex-1"
                />
                <span className="text-[11px] text-[#9898a6] tabular-nums shrink-0">
                  {videoTime.toFixed(2)}s / {videoDuration.toFixed(2)}s
                </span>
                <select
                  value={playbackRate}
                  onChange={(e) => {
                    const r = Number(e.target.value);
                    setPlaybackRate(r);
                    if (videoRef.current) videoRef.current.playbackRate = r;
                  }}
                  className="h-7 px-1.5 rounded bg-[#1d1d24] border border-white/15 text-[11px] text-white outline-none"
                >
                  <option value={0.25}>0.25×</option>
                  <option value={0.5}>0.5×</option>
                  <option value={1}>1×</option>
                  <option value={1.5}>1.5×</option>
                </select>
                <button
                  onClick={() => setVideoMuted((v) => !v)}
                  title={videoMuted ? '取消静音' : '静音'}
                  className="w-7 h-7 rounded bg-white/10 hover:bg-white/20 flex items-center justify-center text-white shrink-0"
                >
                  {videoMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
                <button
                  onClick={() => window.meowbox.openPathExternal(asset.filePath)}
                  title="使用系统默认播放器打开"
                  className="h-7 px-2 rounded bg-white/10 hover:bg-white/20 text-[11px] text-white flex items-center gap-1 shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>系统播放器</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Collapsible Inspector (matching InspectorPanel style) */}
        {inspectorVisible && (
          <aside
            onClick={(e) => e.stopPropagation()}
            className="w-[280px] shrink-0 h-full bg-[#16161a] border-l border-[#25252b] flex flex-col overflow-hidden"
          >
            <div className="h-[38px] shrink-0 px-3 border-b border-[#232329] flex items-center justify-between">
              <span className="text-[11px] font-medium tracking-wide text-[#8e8e98]">
                参考图属性
              </span>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              {/* Name */}
              <input
                type="text"
                value={asset.name}
                onChange={(e) => updateAsset(asset.id, { name: e.target.value })}
                className="w-full bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] rounded-md px-2.5 py-1.5 text-[12px] font-medium text-[#f0f0f2] outline-none"
              />

              {/* Primary actions: Add to Canvas + Favorite Heart */}
              <div className="flex gap-1.5">
                <button
                  onClick={() => {
                    addAssetsToCanvas([asset]);
                    pushToast(`已将「${asset.name}」加入画布`, 'success');
                    if (viewMode === 'library') setViewMode('split');
                  }}
                  className="flex-1 py-2 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>添加到画布</span>
                </button>

                <button
                  onClick={() => toggleFavoriteAssets([asset.id])}
                  title={asset.favorite ? '取消最爱' : '加入最爱'}
                  className={`px-3 py-2 rounded-lg border flex items-center justify-center gap-1 text-[12px] transition-colors ${
                    asset.favorite
                      ? 'bg-rose-500/20 border-rose-500/50 text-rose-400'
                      : 'bg-[#202026] border-[#2e2e38] text-[#9898a3] hover:text-rose-400 hover:border-rose-500/40'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${asset.favorite ? 'fill-rose-500 text-rose-500' : ''}`}
                  />
                </button>
              </div>

              {/* Dominant Color Palette & Eyedropper Editor */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-1 text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[#82828e]">主色调</span>
                    {paletteDirty && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[9px] leading-none">
                        未保存
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1">
                    {!isVideo && (
                      <button
                        onClick={() => setEyedropperOn((v) => !v)}
                        title="开启/关闭吸管取色 (I)"
                        className={`px-1.5 py-0.5 rounded text-[10px] flex items-center gap-1 transition-colors ${
                          eyedropperOn
                            ? 'bg-[#6e7bf2] text-white'
                            : 'bg-[#222228] text-[#a6a6b4] hover:text-white hover:bg-[#2c2c36]'
                        }`}
                      >
                        <Pipette className="w-3 h-3" />
                        <span>吸管取色</span>
                      </button>
                    )}
                    {paletteDirty && (
                      <button
                        onClick={() => {
                          setEditableColors([...asset.colors]);
                          setActivePaletteSlot(null);
                        }}
                        title="重置为已保存的主色"
                        className="px-1.5 py-0.5 rounded bg-[#222228] hover:bg-[#2c2c36] text-[10px] text-[#a6a6b4] hover:text-white"
                      >
                        重置
                      </button>
                    )}
                  </div>
                </div>

                {/* Clean Swatch Strip */}
                <div className="grid grid-cols-6 gap-1.5">
                  {editableColors.map((hex, i) => {
                    const isActive = activePaletteSlot === i;
                    return (
                      <div key={`${i}-${hex}`} className="group relative">
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(hex.toUpperCase()).catch(() => {});
                            pushToast(`已复制色值 ${hex.toUpperCase()}`, 'success');
                            setActivePaletteSlot((prev) => (prev === i ? null : i));
                          }}
                          style={{ backgroundColor: hex }}
                          title={`${hex.toUpperCase()} · 点击复制并选中替换`}
                          className={`w-full h-7 rounded-md border transition-transform ${
                            isActive
                              ? 'ring-2 ring-white ring-offset-1 ring-offset-[#16161a] border-white scale-105'
                              : 'border-white/15 hover:scale-105'
                          }`}
                        />
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditableColors((prev) => prev.filter((_, idx) => idx !== i));
                            setActivePaletteSlot((prev) =>
                              prev === null ? null : prev === i ? null : prev > i ? prev - 1 : prev
                            );
                          }}
                          title="删除此色块"
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[#1e1e26] border border-white/25 text-white/85 hover:text-white hover:bg-red-500 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    );
                  })}

                  {editableColors.length < 12 && (
                    <button
                      onClick={() => setAddingCustomColor((v) => !v)}
                      title="手动添加自定义色块"
                      className={`w-full h-7 rounded-md border border-dashed flex items-center justify-center transition-colors ${
                        addingCustomColor
                          ? 'border-[#6e7bf2] bg-[#6e7bf2]/15 text-white'
                          : 'border-[#3a3a48] hover:border-[#6e7bf2] bg-[#1d1d22] text-[#888898] hover:text-white'
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {addingCustomColor && editableColors.length < 12 && (
                  <div className="flex items-center gap-1.5 p-1.5 rounded-md bg-[#1d1d22] border border-[#2d2d38]">
                    <input
                      type="color"
                      value={/^#[0-9A-Fa-f]{6}$/.test(customColorValue) ? customColorValue : '#6e7bf2'}
                      onChange={(e) => setCustomColorValue(e.target.value)}
                      className="w-6 h-6 rounded border border-white/15 bg-transparent cursor-pointer shrink-0"
                    />
                    <input
                      type="text"
                      value={customColorValue.toUpperCase()}
                      onChange={(e) => setCustomColorValue(e.target.value)}
                      placeholder="#RRGGBB"
                      className="flex-1 min-w-0 h-6 px-1.5 rounded bg-[#141418] border border-[#2a2a32] focus:border-[#6e7bf2] text-[11px] font-mono text-white outline-none"
                    />
                    <button
                      onClick={() => {
                        const raw = customColorValue.trim();
                        const normalized = (raw.startsWith('#') ? raw : `#${raw}`).toUpperCase();
                        if (!/^#[0-9A-F]{6}$/.test(normalized)) {
                          pushToast('请输入有效的 6 位 HEX 色值，如 #6E7BF2', 'error');
                          return;
                        }
                        if (editableColors.some((c) => c.toUpperCase() === normalized)) {
                          pushToast(`色卡中已包含 ${normalized}`);
                          return;
                        }
                        setEditableColors((prev) => [...prev, normalized]);
                        setAddingCustomColor(false);
                      }}
                      className="h-6 px-2 rounded bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[10px] font-medium shrink-0"
                    >
                      添加
                    </button>
                  </div>
                )}

                {activePaletteSlot !== null && editableColors[activePaletteSlot] ? (
                  <div className="text-[10px] text-[#a5b0ff] truncate">
                    已选 {editableColors[activePaletteSlot].toUpperCase()} ·{' '}
                    {!isVideo && eyedropperOn ? '点击大图可替换' : '再次点击取消'}
                  </div>
                ) : !isVideo && eyedropperOn ? (
                  <div className="text-[10px] text-[#8e8e9e] truncate">
                    点击大图新增色块，或先选中色块再替换
                  </div>
                ) : editableColors.length === 0 ? (
                  <div className="text-[10px] text-[#6d6d7a]">暂无主色调，可用吸管或 + 添加</div>
                ) : null}

                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    onClick={() => {
                      updateAsset(asset.id, { colors: [...editableColors] });
                      pushToast('已保存为图片主色调', 'success');
                    }}
                    className={`py-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
                      paletteDirty
                        ? 'bg-[#6e7bf2] hover:bg-[#7d89f4] text-white'
                        : 'bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc]'
                    }`}
                  >
                    <span>保存为主色</span>
                  </button>
                  <button
                    disabled={editableColors.length === 0}
                    onClick={() => {
                      addPaletteToCanvas([...editableColors], `${asset.name.slice(0, 12)} 色卡`);
                      closeLightbox();
                      if (viewMode === 'library') setViewMode('split');
                    }}
                    className="py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] disabled:opacity-40 text-[11px] text-emerald-400 flex items-center justify-center gap-1 transition-colors"
                  >
                    <Palette className="w-3 h-3" />
                    <span>生成画布色卡</span>
                  </button>
                </div>
              </div>

              {/* Colored Tags (matching InspectorPanel) */}
              <div>
                <div className="text-[11px] text-[#82828e] mb-1.5">标签</div>
                {asset.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-2">
                    {asset.tags.map((tag) => {
                      const color = tagColors[tag] || getDefaultTagColor(tag);
                      const pickerOpen = editingColorForTag === tag;
                      return (
                        <div key={tag} className="relative">
                          <span
                            style={{
                              backgroundColor: `${color}28`,
                              borderColor: `${color}66`,
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[#f0f0f5] text-[11px]"
                          >
                            <button
                              title="修改标签颜色"
                              onClick={() => setEditingColorForTag(pickerOpen ? null : tag)}
                              style={{ backgroundColor: color }}
                              className="w-2 h-2 rounded-full shrink-0 hover:scale-125 transition-transform"
                            />
                            <span>{tag}</span>
                            <button
                              onClick={() => removeTagFromAssets([asset.id], tag)}
                              className="opacity-70 hover:opacity-100"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>

                          {pickerOpen && (
                            <div className="absolute left-0 top-full mt-1 p-1.5 rounded-lg bg-[#1d1d24] border border-[#32323e] shadow-2xl z-30 grid grid-cols-5 gap-1 w-[112px]">
                              {TAG_COLOR_PALETTE.map((hex) => (
                                <button
                                  key={hex}
                                  onClick={() => {
                                    setTagColor(tag, hex);
                                    setEditingColorForTag(null);
                                  }}
                                  style={{ backgroundColor: hex }}
                                  className={`w-4 h-4 rounded-full border ${
                                    hex === color
                                      ? 'border-white scale-110'
                                      : 'border-white/15 hover:scale-110'
                                  }`}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTag();
                      }
                    }}
                    placeholder="输入新标签（Enter 添加）"
                    className="flex-1 min-w-0 h-7 px-2.5 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-white outline-none"
                  />
                  <button
                    onClick={handleAddTag}
                    style={{ backgroundColor: newTagColor }}
                    className="px-2 h-7 rounded-md text-white text-[11px] font-medium shrink-0 hover:brightness-110"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                  {TAG_COLOR_PALETTE.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewTagColor(hex)}
                      style={{ backgroundColor: hex }}
                      className={`w-4 h-4 rounded-full border transition-transform ${
                        newTagColor.toLowerCase() === hex.toLowerCase()
                          ? 'scale-115 ring-1 ring-white border-white'
                          : 'border-white/15 hover:scale-110'
                      }`}
                    />
                  ))}
                </div>

                {suggestedTags.length > 0 && (
                  <div className="mt-2.5">
                    <div className="text-[10px] text-[#666672] mb-1">点击快速添加已有标签</div>
                    <div className="flex flex-wrap gap-1">
                      {suggestedTags.slice(0, 20).map((tag) => {
                        const color = tagColors[tag] || getDefaultTagColor(tag);
                        return (
                          <button
                            key={tag}
                            onClick={() => addTagToAssets([asset.id], tag)}
                            style={{ borderColor: `${color}55` }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1d1d23] hover:bg-[#272730] border text-[11px] text-[#c8c8d4]"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full"
                              style={{ backgroundColor: color }}
                            />
                            <span>{tag}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* Notes */}
              <div>
                <div className="text-[11px] text-[#82828e] mb-1">备注</div>
                <textarea
                  rows={3}
                  value={asset.note}
                  onChange={(e) => updateAsset(asset.id, { note: e.target.value })}
                  placeholder="记录光影、构图或灵感来源…"
                  className="w-full px-2.5 py-1.5 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-[#e4e4e8] outline-none resize-none"
                />
              </div>

              {/* File info & copy actions (matching InspectorPanel) */}
              <div className="border-t border-[#24242b] pt-3 space-y-1.5 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-[#72727e]">尺寸</span>
                  <span className="text-[#c8c8d2] tabular-nums">
                    {asset.width > 0 ? `${asset.width} × ${asset.height}` : '读取中…'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#72727e]">比例</span>
                  <span className="text-[#c8c8d2] tabular-nums">
                    {formatAspectRatio(asset.width, asset.height)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#72727e]">格式 / 大小</span>
                  <span className="text-[#c8c8d2] tabular-nums">
                    {asset.ext} · {formatBytes(asset.sizeBytes)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#72727e]">来源</span>
                  <span className="text-[#c8c8d2]">
                    {asset.sourceType === 'indexed' ? '本地原地索引' : '应用托管副本'}
                  </span>
                </div>

                <div className="pt-2 space-y-1.5">
                  {!isVideo && (
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        onClick={async () => {
                          const ok = await window.meowbox.copyImageToClipboard(asset.filePath);
                          pushToast(ok ? '已复制原图（位图）' : '复制失败', ok ? 'success' : 'error');
                        }}
                        className="py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc] flex items-center justify-center gap-1"
                      >
                        <Copy className="w-3 h-3" /> 复制原图
                      </button>
                      <button
                        onClick={() => copyOriginalFile(asset.filePath)}
                        title="以文件形式复制原图（发微信/QQ 防压缩）"
                        className="py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc] flex items-center justify-center gap-1"
                      >
                        <FileImage className="w-3 h-3" /> 复制原图文件
                      </button>
                      <button
                        onClick={() => copyWatermarkedImage(asset.filePath)}
                        title="复制带水印原分辨率图片（位图）"
                        className="py-1.5 rounded-md bg-[#6e7bf2]/15 hover:bg-[#6e7bf2]/25 border border-[#6e7bf2]/40 text-[#b4beff] flex items-center justify-center gap-1"
                      >
                        <Stamp className="w-3 h-3" /> 复制水印图
                      </button>
                      <button
                        onClick={() => copyWatermarkedFile(asset.filePath, asset.name)}
                        title="以 PNG 文件形式复制带水印图片（防压缩）"
                        className="py-1.5 rounded-md bg-[#6e7bf2]/15 hover:bg-[#6e7bf2]/25 border border-[#6e7bf2]/40 text-[#b4beff] flex items-center justify-center gap-1"
                      >
                        <FileImage className="w-3 h-3" /> 复制水印文件
                      </button>
                    </div>
                  )}
                  <button
                    onClick={() => window.meowbox.revealInExplorer(asset.filePath)}
                    className="w-full py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc] flex items-center justify-center gap-1"
                  >
                    <FolderOpen className="w-3 h-3" /> 打开文件位置
                  </button>
                </div>
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
