import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Contrast,
  Eye,
  FlipHorizontal2,
  Grid,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Square,
  Timer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAppStore, useFilteredAssets } from '../store/useAppStore';
import { getMediaUrl, getThumbUrl } from '../utils/media';
import {
  computeAutoThresholds,
  defaultThresholdsForLevels,
  renderNotanToCanvas,
  updateThresholdMonotonic,
} from '../utils/notan';
import { GridOverlay } from './GridOverlay';
import type { GridOverlayType, LibraryAsset, NotanConfig } from '../types';

type SourceKind = 'filtered' | 'selected' | 'favorites' | 'all';
type TimerMode = 'fixed' | 'class';
type SessionStatus = 'idle' | 'running' | 'paused' | 'break' | 'done';

interface DeckEntry {
  asset: LibraryAsset;
  durationSec: number;
  phaseLabel?: string;
}

interface ClassPreset {
  id: string;
  label: string;
  summary: string;
  blocks: { count: number; sec: number; label: string }[];
}

const CLASS_PRESETS: ClassPreset[] = [
  {
    id: 'warmup15',
    label: '15分钟热身课',
    summary: '6×30s + 4×1m + 2×2m + 1×4m',
    blocks: [
      { count: 6, sec: 30, label: '动态捕捉 30s' },
      { count: 4, sec: 60, label: '大关系 1m' },
      { count: 2, sec: 120, label: '结构速写 2m' },
      { count: 1, sec: 240, label: '完整构图 4m' },
    ],
  },
  {
    id: 'standard30',
    label: '30分钟标准速写课',
    summary: '10×30s + 5×1m + 2×5m + 1×10m',
    blocks: [
      { count: 10, sec: 30, label: '热身动态 30s' },
      { count: 5, sec: 60, label: '剪影节奏 1m' },
      { count: 2, sec: 300, label: '体块光影 5m' },
      { count: 1, sec: 600, label: '深入刻画 10m' },
    ],
  },
  {
    id: 'deep60',
    label: '60分钟深度练习',
    summary: '10×30s + 5×1m + 4×2m + 2×5m + 2×10m + 1×12m',
    blocks: [
      { count: 10, sec: 30, label: '热身动态 30s' },
      { count: 5, sec: 60, label: '概括形体 1m' },
      { count: 4, sec: 120, label: '比例结构 2m' },
      { count: 2, sec: 300, label: '二分明暗 5m' },
      { count: 2, sec: 600, label: '完整表现 10m' },
      { count: 1, sec: 720, label: '综合收尾 12m' },
    ],
  },
];

const FIXED_DURATIONS = [
  { sec: 30, label: '30s' },
  { sec: 60, label: '1m' },
  { sec: 120, label: '2m' },
  { sec: 300, label: '5m' },
  { sec: 600, label: '10m' },
];

const COUNT_OPTIONS = [5, 10, 20, 50, 0]; // 0 = all

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function formatTotalMin(sec: number): string {
  if (sec < 60) return `${Math.round(sec)} 秒`;
  const m = Math.floor(sec / 60);
  const r = Math.round(sec % 60);
  return r > 0 ? `${m} 分 ${r} 秒` : `${m} 分钟`;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isDrawableAsset(a: LibraryAsset): boolean {
  return a.mediaType !== 'video' && !/^(MP4|WEBM|MOV)$/i.test(a.ext || '');
}

let sharedAudioCtx: AudioContext | null = null;
function playBeep(freq = 880, durationMs = 90, gainVal = 0.08): void {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctx();
    if (sharedAudioCtx.state === 'suspended') {
      sharedAudioCtx.resume().catch(() => {});
    }
    const osc = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = gainVal;
    osc.connect(gain);
    gain.connect(sharedAudioCtx.destination);
    const now = sharedAudioCtx.currentTime;
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationMs / 1000);
    osc.start(now);
    osc.stop(now + durationMs / 1000);
  } catch {
    // ignore audio restrictions
  }
}

export function DrawingTimerView() {
  const assets = useAppStore((s) => s.assets);
  const filteredAssets = useFilteredAssets();
  const selectedAssetIds = useAppStore((s) => s.selectedAssetIds);
  const addAssetsToCanvas = useAppStore((s) => s.addAssetsToCanvas);
  const ensurePaneOpen = useAppStore((s) => s.ensurePaneOpen);
  const openLightbox = useAppStore((s) => s.openLightbox);
  const pushToast = useAppStore((s) => s.pushToast);

  // Setup state
  const [sourceKind, setSourceKind] = useState<SourceKind>('filtered');
  const [mode, setMode] = useState<TimerMode>('fixed');
  const [fixedSec, setFixedSec] = useState(60);
  const [customSec, setCustomSec] = useState(90);
  const [useCustomSec, setUseCustomSec] = useState(false);
  const [deckCount, setDeckCount] = useState(10);
  const [classPresetId, setClassPresetId] = useState('standard30');
  const [shuffle, setShuffle] = useState(true);
  const [chimeOn, setChimeOn] = useState(true);
  const [breakSec, setBreakSec] = useState(3);
  const [muted, setMuted] = useState(false);

  // Session state
  const [status, setStatus] = useState<SessionStatus>('idle');
  const [deck, setDeck] = useState<DeckEntry[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [elapsedTotalSec, setElapsedTotalSec] = useState(0);
  const [practicedCount, setPracticedCount] = useState(0);

  // View helpers during session
  const [flipX, setFlipX] = useState(false);
  const [grayscale, setGrayscale] = useState(false);
  const [notanOn, setNotanOn] = useState(false);
  const [notanCfg, setNotanCfg] = useState<NotanConfig>({
    enabled: true,
    levels: 2,
    thresholds: [128],
    blur: 1.5,
    invert: false,
  });
  const [notanCompareMode, setNotanCompareMode] = useState<'only' | 'side-by-side' | 'split'>(
    'only'
  );
  const [notanSplit, setNotanSplit] = useState(0.5);
  const [imgLoadedTick, setImgLoadedTick] = useState(0);
  const [imgDisplaySize, setImgDisplaySize] = useState<{ w: number; h: number } | null>(null);
  const [gridType, setGridType] = useState<GridOverlayType>('none');

  const imgRef = useRef<HTMLImageElement>(null);
  const notanCanvasRef = useRef<HTMLCanvasElement>(null);
  const notanSplitDragRef = useRef(false);
  const lastBeepSecRef = useRef<number | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const filteredDrawable = useMemo(
    () => filteredAssets.filter(isDrawableAsset),
    [filteredAssets]
  );
  const selectedDrawable = useMemo(
    () => assets.filter((a) => selectedAssetIds.includes(a.id) && isDrawableAsset(a)),
    [assets, selectedAssetIds]
  );
  const favDrawable = useMemo(
    () => assets.filter((a) => a.favorite && isDrawableAsset(a)),
    [assets]
  );
  const allDrawable = useMemo(() => assets.filter(isDrawableAsset), [assets]);

  const pool =
    sourceKind === 'filtered'
      ? filteredDrawable
      : sourceKind === 'selected'
      ? selectedDrawable
      : sourceKind === 'favorites'
      ? favDrawable
      : allDrawable;

  const currentEntry = deck[currentIdx] ?? null;

  // Render live 黑白二分 study onto canvas whenever config or image changes
  useEffect(() => {
    if (!notanOn || !currentEntry) return;
    const img = imgRef.current;
    const canvas = notanCanvasRef.current;
    if (!img || !canvas || !img.complete || !img.naturalWidth) return;
    renderNotanToCanvas(img, canvas, { ...notanCfg, enabled: true }, 960);
  }, [notanOn, notanCfg, notanCompareMode, currentEntry?.asset.filePath, imgLoadedTick]);

  // Keep side-by-side canvas strictly pixel-synced to original <img> size
  useEffect(() => {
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
  }, [imgLoadedTick, notanOn, notanCompareMode, currentEntry?.asset.filePath]);

  const startSession = () => {
    if (pool.length === 0) {
      pushToast('当前来源没有可用于速写练习的图片', 'error');
      return;
    }
    const basePool = shuffle ? shuffleArray(pool) : [...pool];
    let entries: DeckEntry[] = [];

    if (mode === 'fixed') {
      const sec = Math.max(5, useCustomSec ? customSec : fixedSec);
      const count = deckCount === 0 ? basePool.length : Math.min(deckCount, basePool.length);
      entries = basePool.slice(0, count).map((asset) => ({
        asset,
        durationSec: sec,
      }));
    } else {
      const preset = CLASS_PRESETS.find((p) => p.id === classPresetId) ?? CLASS_PRESETS[0];
      let cursor = 0;
      for (const block of preset.blocks) {
        for (let i = 0; i < block.count; i++) {
          entries.push({
            asset: basePool[cursor % basePool.length],
            durationSec: block.sec,
            phaseLabel: block.label,
          });
          cursor++;
        }
      }
    }

    setDeck(entries);
    setCurrentIdx(0);
    setRemainingSec(entries[0].durationSec);
    setElapsedTotalSec(0);
    setPracticedCount(0);
    lastBeepSecRef.current = null;
    setFlipX(false);
    setGrayscale(false);
    setNotanOn(false);
    setStatus('running');
  };

  const advanceToNext = (skipBreak = false) => {
    lastBeepSecRef.current = null;
    if (currentIdx + 1 >= deck.length) {
      setPracticedCount(deck.length);
      setStatus('done');
      if (chimeOn && !muted) {
        playBeep(784, 120, 0.09);
        setTimeout(() => playBeep(1046, 180, 0.09), 140);
      }
      return;
    }
    if (!skipBreak && breakSec > 0 && status === 'running') {
      setPracticedCount((p) => Math.max(p, currentIdx + 1));
      setRemainingSec(breakSec);
      setStatus('break');
      return;
    }
    const nextIdx = currentIdx + 1;
    setPracticedCount((p) => Math.max(p, nextIdx));
    setCurrentIdx(nextIdx);
    setRemainingSec(deck[nextIdx].durationSec);
    setStatus('running');
  };

  const goPrev = () => {
    if (currentIdx <= 0) return;
    lastBeepSecRef.current = null;
    const prevIdx = currentIdx - 1;
    setCurrentIdx(prevIdx);
    setRemainingSec(deck[prevIdx].durationSec);
    setStatus('running');
  };

  // Main countdown tick
  useEffect(() => {
    if (status !== 'running' && status !== 'break') return;
    const interval = setInterval(() => {
      setRemainingSec((prev) => {
        const next = prev - 0.1;
        const ceilNext = Math.ceil(next);
        if (
          chimeOn &&
          !muted &&
          ceilNext >= 1 &&
          ceilNext <= 3 &&
          lastBeepSecRef.current !== ceilNext
        ) {
          lastBeepSecRef.current = ceilNext;
          playBeep(ceilNext === 1 ? 960 : 660, 80, 0.07);
        }
        if (next <= 0) {
          return 0;
        }
        return next;
      });
      if (status === 'running') {
        setElapsedTotalSec((e) => e + 0.1);
      }
    }, 100);
    return () => clearInterval(interval);
  }, [status, chimeOn, muted]);

  // Handle zero reached
  useEffect(() => {
    if ((status === 'running' || status === 'break') && remainingSec <= 0) {
      if (status === 'break') {
        const nextIdx = currentIdx + 1;
        if (nextIdx >= deck.length) {
          setStatus('done');
        } else {
          lastBeepSecRef.current = null;
          if (chimeOn && !muted) playBeep(1046, 120, 0.08);
          setCurrentIdx(nextIdx);
          setRemainingSec(deck[nextIdx].durationSec);
          setStatus('running');
        }
      } else {
        if (chimeOn && !muted) playBeep(523, 140, 0.08);
        advanceToNext(false);
      }
    }
  }, [remainingSec, status]);

  const cycleGrid = () => {
    const order: GridOverlayType[] = ['none', 'thirds', 'diagonals', 'crosshair', 'square'];
    setGridType(order[(order.indexOf(gridType) + 1) % order.length]);
  };

  const progressRatio =
    status === 'break'
      ? breakSec > 0
        ? 1 - remainingSec / breakSec
        : 1
      : currentEntry && currentEntry.durationSec > 0
      ? 1 - remainingSec / currentEntry.durationSec
      : 0;

  return (
    <div
      ref={containerRef}
      className="flex-1 min-w-0 h-full flex flex-col bg-[#111114] relative overflow-hidden"
    >
      {/* Header Bar */}
      <div className="h-[44px] shrink-0 border-b border-[#222228] bg-[#141418] px-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Timer className="w-3.5 h-3.5 text-[#8c97ff] shrink-0" />
          <span className="text-[12px] font-medium text-[#e4e4ee] truncate">速写计时器</span>
          {status !== 'idle' && deck.length > 0 && (
            <span className="text-[11px] text-[#7e7e8e] tabular-nums shrink-0">
              {status === 'done'
                ? `已完成 ${deck.length} 张`
                : `${Math.min(currentIdx + 1, deck.length)} / ${deck.length}`}
            </span>
          )}
        </div>

        {(status === 'running' || status === 'paused' || status === 'break') && (
          <div className="flex items-center gap-2 shrink-0">
            {currentEntry?.phaseLabel && status !== 'break' && (
              <span className="px-2 py-0.5 rounded-full bg-[#242436] text-[#bfc6ff] text-[10px] hidden sm:inline">
                {currentEntry.phaseLabel}
              </span>
            )}
            <span
              className={`text-[15px] font-semibold font-mono tabular-nums ${
                status === 'break'
                  ? 'text-emerald-300'
                  : remainingSec <= 3
                  ? 'text-rose-400 animate-pulse'
                  : remainingSec <= 10
                  ? 'text-amber-300'
                  : 'text-white'
              }`}
            >
              {formatClock(remainingSec)}
            </span>
          </div>
        )}
      </div>

      {/* Animated Progress Strip */}
      {(status === 'running' || status === 'paused' || status === 'break') && (
        <div className="h-[3px] w-full bg-[#1e1e26] shrink-0 overflow-hidden">
          <div
            style={{ width: `${Math.max(0, Math.min(100, progressRatio * 100))}%` }}
            className={`h-full transition-all duration-100 ${
              status === 'break'
                ? 'bg-emerald-400'
                : remainingSec <= 3
                ? 'bg-rose-500'
                : remainingSec <= 10
                ? 'bg-amber-400'
                : 'bg-[#6e7bf2]'
            }`}
          />
        </div>
      )}

      {/* IDLE / SETUP VIEW */}
      {status === 'idle' && (
        <div className="flex-1 overflow-y-auto p-4 flex flex-col items-center justify-center">
          <div className="w-full max-w-[440px] space-y-4">
            <div className="text-center space-y-1">
              <div className="text-[15px] font-semibold text-[#f0f0f5]">速写练习设置</div>
              <div className="text-[11px] text-[#7c7c8c]">
                支持与图库、画布自由分屏对照练习
              </div>
            </div>

            {/* Source Picker */}
            <div className="p-3 rounded-xl bg-[#16161c] border border-[#262632] space-y-2">
              <div className="text-[11px] font-medium text-[#9898a8]">练习图库来源</div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    { id: 'filtered', label: '当前图库筛选', count: filteredDrawable.length },
                    { id: 'selected', label: '当前选中图片', count: selectedDrawable.length },
                    { id: 'favorites', label: '红心最爱', count: favDrawable.length },
                    { id: 'all', label: '全部图片', count: allDrawable.length },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    onClick={() => setSourceKind(opt.id)}
                    className={`px-2.5 py-2 rounded-lg border text-[11px] flex items-center justify-between transition-colors ${
                      sourceKind === opt.id
                        ? 'bg-[#6e7bf2]/20 border-[#6e7bf2] text-white'
                        : 'bg-[#1c1c24] border-[#2a2a36] text-[#b4b4c4] hover:text-white'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
                    <span className="tabular-nums text-[10px] opacity-75">{opt.count}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Mode Switch */}
            <div className="p-3 rounded-xl bg-[#16161c] border border-[#262632] space-y-3">
              <div className="flex items-center bg-[#101015] border border-[#252530] rounded-lg p-0.5">
                <button
                  onClick={() => setMode('fixed')}
                  className={`flex-1 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                    mode === 'fixed' ? 'bg-[#2a2a38] text-white' : 'text-[#888898] hover:text-white'
                  }`}
                >
                  固定时长
                </button>
                <button
                  onClick={() => setMode('class')}
                  className={`flex-1 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                    mode === 'class' ? 'bg-[#2a2a38] text-white' : 'text-[#888898] hover:text-white'
                  }`}
                >
                  课堂模式（渐进）
                </button>
              </div>

              {mode === 'fixed' ? (
                <div className="space-y-3">
                  <div>
                    <div className="text-[11px] text-[#8a8a9a] mb-1.5">每张时长</div>
                    <div className="flex flex-wrap gap-1.5">
                      {FIXED_DURATIONS.map((d) => {
                        const active = !useCustomSec && fixedSec === d.sec;
                        return (
                          <button
                            key={d.sec}
                            onClick={() => {
                              setUseCustomSec(false);
                              setFixedSec(d.sec);
                            }}
                            className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                              active
                                ? 'bg-[#6e7bf2] border-[#6e7bf2] text-white'
                                : 'bg-[#1c1c24] border-[#2a2a36] text-[#c0c0ce] hover:text-white'
                            }`}
                          >
                            {d.label}
                          </button>
                        );
                      })}
                      <button
                        onClick={() => setUseCustomSec(true)}
                        className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                          useCustomSec
                            ? 'bg-[#6e7bf2] border-[#6e7bf2] text-white'
                            : 'bg-[#1c1c24] border-[#2a2a36] text-[#c0c0ce] hover:text-white'
                        }`}
                      >
                        自定义
                      </button>
                    </div>
                    {useCustomSec && (
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-[#a8a8b8]">
                        <input
                          type="number"
                          min={5}
                          max={3600}
                          value={customSec}
                          onChange={(e) => setCustomSec(Math.max(5, Number(e.target.value) || 5))}
                          className="w-24 h-7 px-2 rounded bg-[#101015] border border-[#2a2a36] focus:border-[#6e7bf2] text-white tabular-nums outline-none"
                        />
                        <span>秒 / 张</span>
                      </div>
                    )}
                  </div>

                  <div>
                    <div className="text-[11px] text-[#8a8a9a] mb-1.5">练习张数</div>
                    <div className="flex flex-wrap gap-1.5">
                      {COUNT_OPTIONS.map((c) => (
                        <button
                          key={c}
                          onClick={() => setDeckCount(c)}
                          className={`px-2.5 py-1 rounded-md border text-[11px] transition-colors ${
                            deckCount === c
                              ? 'bg-[#6e7bf2] border-[#6e7bf2] text-white'
                              : 'bg-[#1c1c24] border-[#2a2a36] text-[#c0c0ce] hover:text-white'
                          }`}
                        >
                          {c === 0 ? '全部' : `${c} 张`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {CLASS_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      onClick={() => setClassPresetId(preset.id)}
                      className={`w-full p-2.5 rounded-lg border text-left transition-colors ${
                        classPresetId === preset.id
                          ? 'bg-[#6e7bf2]/20 border-[#6e7bf2] text-white'
                          : 'bg-[#1c1c24] border-[#2a2a36] text-[#c4c4d4] hover:text-white'
                      }`}
                    >
                      <div className="text-[12px] font-medium">{preset.label}</div>
                      <div className="text-[10px] text-[#88889a] mt-0.5 tabular-nums">
                        {preset.summary}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Extra Options */}
            <div className="p-3 rounded-xl bg-[#16161c] border border-[#262632] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#c4c4d2]">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={shuffle}
                  onChange={(e) => setShuffle(e.target.checked)}
                  className="accent-[#6e7bf2]"
                />
                <Shuffle className="w-3 h-3 opacity-70" />
                <span>随机打乱</span>
              </label>

              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={chimeOn}
                  onChange={(e) => setChimeOn(e.target.checked)}
                  className="accent-[#6e7bf2]"
                />
                <span>3秒提示音</span>
              </label>

              <label className="inline-flex items-center gap-1.5">
                <span className="text-[#8a8a9a]">张间休息</span>
                <select
                  value={breakSec}
                  onChange={(e) => setBreakSec(Number(e.target.value))}
                  className="h-6 px-1.5 rounded bg-[#101015] border border-[#2a2a36] text-[11px] text-white outline-none"
                >
                  <option value={0}>无</option>
                  <option value={3}>3秒</option>
                  <option value={5}>5秒</option>
                  <option value={10}>10秒</option>
                </select>
              </label>
            </div>

            <button
              onClick={startSession}
              disabled={pool.length === 0}
              className="w-full py-2.5 rounded-xl bg-[#6e7bf2] hover:bg-[#7d89f4] disabled:opacity-40 text-white text-[13px] font-medium flex items-center justify-center gap-2 transition-colors shadow-lg"
            >
              <Play className="w-4 h-4 fill-white" />
              <span>开始速写练习（共 {pool.length} 张可选）</span>
            </button>
          </div>
        </div>
      )}

      {/* RUNNING / PAUSED / BREAK VIEW */}
      {(status === 'running' || status === 'paused' || status === 'break') && currentEntry && (
        <>
          {/* Quick View Toolbar */}
          <div className="px-3 py-1.5 border-b border-[#1f1f28] bg-[#131318] flex flex-wrap items-center justify-center gap-1 shrink-0 text-[11px]">
            <button
              onClick={() => setFlipX((v) => !v)}
              title="水平翻转"
              className={`px-2 py-1 rounded flex items-center gap-1 ${
                flipX ? 'bg-[#6e7bf2]/25 text-[#b4beff]' : 'text-[#a8a8b8] hover:text-white hover:bg-white/5'
              }`}
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              <span>翻转</span>
            </button>
            <button
              onClick={() => setGrayscale((v) => !v)}
              title="灰度明度"
              className={`px-2 py-1 rounded flex items-center gap-1 ${
                grayscale ? 'bg-[#6e7bf2]/25 text-[#b4beff]' : 'text-[#a8a8b8] hover:text-white hover:bg-white/5'
              }`}
            >
              <Contrast className="w-3.5 h-3.5" />
              <span>灰度</span>
            </button>
            <button
              onClick={() => setNotanOn((v) => !v)}
              title="黑白二分 / 明度形状观察"
              className={`px-2 py-1 rounded flex items-center gap-1 ${
                notanOn ? 'bg-[#6e7bf2] text-white' : 'text-[#a8a8b8] hover:text-white hover:bg-white/5'
              }`}
            >
              <span>黑白二分</span>
            </button>
            <button
              onClick={cycleGrid}
              title="切换辅助网格"
              className={`px-2 py-1 rounded flex items-center gap-1 ${
                gridType !== 'none'
                  ? 'bg-[#6e7bf2]/25 text-[#b4beff]'
                  : 'text-[#a8a8b8] hover:text-white hover:bg-white/5'
              }`}
            >
              <Grid className="w-3.5 h-3.5" />
              <span>{gridType === 'none' ? '网格' : gridType === 'thirds' ? '三分' : gridType === 'diagonals' ? '对角' : gridType === 'crosshair' ? '十字' : '方格'}</span>
            </button>
            <button
              onClick={() => {
                addAssetsToCanvas([currentEntry.asset]);
                ensurePaneOpen('canvas');
                pushToast(`已将「${currentEntry.asset.name}」发送到画布`, 'success');
              }}
              title="添加到画布对照"
              className="px-2 py-1 rounded text-[#a8a8b8] hover:text-white hover:bg-white/5 flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>画布</span>
            </button>
            <button
              onClick={() => openLightbox(currentEntry.asset.id, true)}
              title="在大图中查看"
              className="px-2 py-1 rounded text-[#a8a8b8] hover:text-white hover:bg-white/5 flex items-center gap-1"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>大图</span>
            </button>
          </div>

          {/* Interactive 黑白二分 Parameter Bar */}
          {notanOn && (
            <div className="px-3 py-1.5 border-b border-[#1f1f28] bg-[#121218] flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10px] shrink-0">
              <div className="flex items-center bg-[#1c1c25] border border-[#2d2d3a] rounded p-0.5">
                {(
                  [
                    { id: 'only', label: '仅看二分' },
                    { id: 'side-by-side', label: '并排' },
                    { id: 'split', label: '拉帘' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setNotanCompareMode(m.id)}
                    className={`px-1.5 py-0.5 rounded transition-colors ${
                      notanCompareMode === m.id
                        ? 'bg-[#6e7bf2] text-white'
                        : 'text-[#9a9aa8] hover:text-white'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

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
                    className={`px-1.5 py-0.5 rounded border ${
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
                  className="px-1.5 py-0.5 rounded bg-[#252534] hover:bg-[#323246] border border-[#3a3a4f] text-[#d0d4ff]"
                >
                  自动
                </button>
              </div>

              {notanCfg.thresholds.map((val, idx) => (
                <label key={idx} className="flex items-center gap-1 text-[#a0a0b0]">
                  <span>{notanCfg.thresholds.length === 1 ? '阈值' : `T${idx + 1}`}</span>
                  <input
                    type="range"
                    min={1}
                    max={254}
                    value={val}
                    onChange={(e) =>
                      setNotanCfg((prev) => ({
                        ...prev,
                        thresholds: updateThresholdMonotonic(
                          prev.thresholds,
                          idx,
                          Number(e.target.value)
                        ),
                      }))
                    }
                    className="meowbox-slider w-16"
                  />
                  <span className="w-5 text-right tabular-nums text-[#e0e0ec]">
                    {Math.round(val)}
                  </span>
                </label>
              ))}

              <label className="flex items-center gap-1 text-[#a0a0b0]">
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
                  className="meowbox-slider w-14"
                />
                <span className="w-6 text-right tabular-nums text-[#e0e0ec]">
                  {notanCfg.blur.toFixed(1)}
                </span>
              </label>

              <button
                onClick={() => setNotanCfg((prev) => ({ ...prev, invert: !prev.invert }))}
                className={`px-1.5 py-0.5 rounded border ${
                  notanCfg.invert
                    ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                    : 'bg-[#1c1c25] border-[#2d2d3a] text-[#a0a0ae] hover:text-white'
                }`}
              >
                反相
              </button>
            </div>
          )}

          {/* Stage */}
          <div className="flex-1 min-h-0 relative flex items-center justify-center p-3 overflow-hidden bg-[#0e0e11]">
            {notanOn && notanCompareMode === 'side-by-side' ? (
              <div className="w-full h-full flex items-center justify-center gap-3 min-w-0 min-h-0">
                <div className="flex-1 min-w-0 h-full flex items-center justify-center">
                  <div className="relative inline-block max-w-full max-h-full">
                    <img
                      ref={imgRef}
                      src={getMediaUrl(currentEntry.asset.filePath)}
                      alt={currentEntry.asset.name}
                      crossOrigin="anonymous"
                      onLoad={() => setImgLoadedTick((t) => t + 1)}
                      style={{ transform: `scaleX(${flipX ? -1 : 1})` }}
                      className="max-w-full max-h-[calc(100vh-240px)] w-auto h-auto object-contain rounded shadow-2xl select-none block"
                    />
                    <GridOverlay config={{ type: gridType, divisions: 6 }} />
                  </div>
                </div>
                <div className="flex-1 min-w-0 h-full flex items-center justify-center">
                  <div className="relative inline-block max-w-full max-h-full">
                    <canvas
                      ref={notanCanvasRef}
                      style={{
                        transform: `scaleX(${flipX ? -1 : 1})`,
                        ...(imgDisplaySize
                          ? { width: `${imgDisplaySize.w}px`, height: `${imgDisplaySize.h}px` }
                          : {}),
                      }}
                      className="max-w-full max-h-[calc(100vh-240px)] rounded shadow-2xl block bg-[#111]"
                    />
                    <GridOverlay config={{ type: gridType, divisions: 6 }} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="relative inline-block max-w-full max-h-full">
                <img
                  ref={imgRef}
                  src={getMediaUrl(currentEntry.asset.filePath)}
                  alt={currentEntry.asset.name}
                  crossOrigin="anonymous"
                  onLoad={() => setImgLoadedTick((t) => t + 1)}
                  style={{
                    transform: `scaleX(${flipX ? -1 : 1})`,
                    filter: !notanOn && grayscale ? 'grayscale(100%)' : undefined,
                  }}
                  className={`max-w-full ${
                    notanOn ? 'max-h-[calc(100vh-240px)]' : 'max-h-[calc(100vh-195px)]'
                  } w-auto h-auto object-contain rounded shadow-2xl select-none block ${
                    notanOn && notanCompareMode === 'only' ? 'opacity-0 pointer-events-none' : ''
                  }`}
                />
                {notanOn && (
                  <canvas
                    ref={notanCanvasRef}
                    style={{
                      transform: `scaleX(${flipX ? -1 : 1})`,
                      clipPath:
                        notanCompareMode === 'split'
                          ? `inset(0 0 0 ${notanSplit * 100}%)`
                          : undefined,
                    }}
                    className="absolute inset-0 w-full h-full object-contain rounded pointer-events-none"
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
                    className="absolute top-0 bottom-0 w-[3px] -ml-[1.5px] bg-white/95 shadow-[0_0_6px_rgba(0,0,0,0.8)] cursor-ew-resize z-20 flex items-center justify-center"
                  >
                    <div className="w-4 h-7 rounded-full bg-white text-[#111] shadow-md flex items-center justify-center text-[9px] font-bold pointer-events-none">
                      ↔
                    </div>
                  </div>
                )}
                <GridOverlay config={{ type: gridType, divisions: 6 }} />
              </div>
            )}

            {status === 'break' && (
              <div className="absolute inset-0 bg-black/75 backdrop-blur-sm flex flex-col items-center justify-center gap-3 z-20">
                <div className="text-[13px] text-emerald-300 font-medium">休息准备下一张…</div>
                <div className="text-[48px] font-bold font-mono text-white tabular-nums">
                  {Math.max(1, Math.ceil(remainingSec))}
                </div>
                <button
                  onClick={() => advanceToNext(true)}
                  className="px-4 py-1.5 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px]"
                >
                  跳过休息
                </button>
              </div>
            )}

            {status === 'paused' && (
              <div className="absolute inset-0 bg-black/45 flex items-center justify-center pointer-events-none z-10">
                <div className="px-4 py-2 rounded-full bg-[#1a1a24]/95 border border-white/15 text-[13px] font-medium text-white shadow-xl">
                  已暂停
                </div>
              </div>
            )}
          </div>

          {/* Bottom Session Controls */}
          <div className="h-12 px-3 border-t border-[#22222a] bg-[#141418] flex items-center justify-center gap-1.5 shrink-0">
            <button
              onClick={goPrev}
              disabled={currentIdx <= 0}
              title="上一张"
              className="w-8 h-8 rounded-lg bg-[#202029] hover:bg-[#2b2b38] disabled:opacity-35 flex items-center justify-center text-[#dcdce6]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() =>
                setStatus((s) => (s === 'paused' ? 'running' : s === 'running' ? 'paused' : s))
              }
              disabled={status === 'break'}
              title={status === 'paused' ? '继续' : '暂停'}
              className="h-8 px-4 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] disabled:opacity-40 text-white text-[12px] font-medium flex items-center gap-1.5"
            >
              {status === 'paused' ? <Play className="w-3.5 h-3.5 fill-white" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{status === 'paused' ? '继续' : '暂停'}</span>
            </button>
            <button
              onClick={() => {
                lastBeepSecRef.current = null;
                setRemainingSec(currentEntry.durationSec);
                setStatus('running');
              }}
              title="重新计时本张"
              className="w-8 h-8 rounded-lg bg-[#202029] hover:bg-[#2b2b38] flex items-center justify-center text-[#dcdce6]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => advanceToNext(true)}
              title="下一张"
              className="w-8 h-8 rounded-lg bg-[#202029] hover:bg-[#2b2b38] flex items-center justify-center text-[#dcdce6]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div className="w-px h-4 bg-[#2c2c38] mx-1" />

            <button
              onClick={() => setMuted((v) => !v)}
              title={muted ? '开启提示音' : '静音'}
              className="w-8 h-8 rounded-lg bg-[#202029] hover:bg-[#2b2b38] flex items-center justify-center text-[#dcdce6]"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-300" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={() => {
                setPracticedCount(Math.max(practicedCount, currentIdx + 1));
                setStatus('done');
              }}
              title="结束本次练习"
              className="h-8 px-2.5 rounded-lg bg-[#262024] hover:bg-red-500/25 border border-red-500/30 text-red-300 text-[11px] flex items-center gap-1"
            >
              <Square className="w-3 h-3" />
              <span>结束</span>
            </button>
          </div>
        </>
      )}

      {/* SUMMARY VIEW */}
      {status === 'done' && (
        <div className="flex-1 overflow-y-auto p-5 flex flex-col items-center gap-4">
          <div className="text-center space-y-1 pt-2">
            <div className="text-[16px] font-semibold text-white">练习完成！</div>
            <div className="text-[12px] text-[#9898a8] tabular-nums">
              共完成 <span className="text-[#a5b0ff] font-medium">{practicedCount}</span> 张 · 总时长{' '}
              <span className="text-emerald-300 font-medium">{formatTotalMin(elapsedTotalSec)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={startSession}
              className="px-4 py-2 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium"
            >
              再来一轮
            </button>
            <button
              onClick={() => setStatus('idle')}
              className="px-4 py-2 rounded-lg bg-[#242430] hover:bg-[#303040] text-[#e0e0ec] text-[12px]"
            >
              返回设置
            </button>
          </div>

          <div className="w-full max-w-[560px] grid grid-cols-3 sm:grid-cols-4 gap-2 pt-2">
            {deck.slice(0, Math.max(1, practicedCount)).map((entry, idx) => (
              <button
                key={`${entry.asset.id}-${idx}`}
                onClick={() => openLightbox(entry.asset.id, true)}
                className="group relative aspect-square rounded-lg overflow-hidden bg-[#181820] border border-[#2a2a36] hover:border-[#6e7bf2]"
                title={entry.asset.name}
              >
                <img
                  src={getThumbUrl(entry.asset)}
                  alt={entry.asset.name}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-[9px] text-white tabular-nums">
                  {entry.durationSec >= 60
                    ? `${Math.round(entry.durationSec / 60)}m`
                    : `${entry.durationSec}s`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
