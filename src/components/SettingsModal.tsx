import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ExternalLink,
  FolderOpen,
  HardDrive,
  Heart,
  Image as ImageIcon,
  Keyboard,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  Stamp,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import appIconUrl from '../assets/app-icon.png';
import {
  APP_LICENSE,
  APP_NAME,
  APP_VERSION,
  GITHUB_ISSUES_URL,
  GITHUB_RELEASES_URL,
  GITHUB_REPO_URL,
  WECHAT_SPONSOR_QR,
} from '../config/links';
import { useAppStore } from '../store/useAppStore';
import { getMediaUrl } from '../utils/media';
import {
  DEFAULT_SHORTCUTS,
  eventToShortcutCombo,
  SHORTCUT_ITEMS,
  type ShortcutAction,
} from '../utils/shortcuts';
import {
  computeAnchorCenter,
  DEFAULT_IMAGE_WATERMARK,
  DEFAULT_TEXT_WATERMARK,
  type ImageWatermarkConfig,
  type TextWatermarkConfig,
  type WatermarkAnchor,
  type WatermarkBlendMode,
  type WatermarkPosition,
} from '../utils/watermark';
import { ColorPickerControl } from './ColorPickerControl';
import { WatermarkStage } from './WatermarkStage';

type SettingsTab = 'appearance' | 'watermark' | 'shortcuts' | 'storage' | 'about';

const TEXT_POSITIONS: { id: WatermarkPosition; label: string }[] = [
  { id: 'top-left', label: '左上' },
  { id: 'top-right', label: '右上' },
  { id: 'bottom-left', label: '左下' },
  { id: 'bottom-right', label: '右下' },
  { id: 'center', label: '居中' },
  { id: 'tile', label: '平铺' },
  { id: 'custom', label: '自由定位' },
];

const ANCHOR_GRID: { id: WatermarkAnchor; label: string }[] = [
  { id: 'tl', label: '左上' },
  { id: 'tc', label: '上中' },
  { id: 'tr', label: '右上' },
  { id: 'ml', label: '左中' },
  { id: 'mc', label: '居中' },
  { id: 'mr', label: '右中' },
  { id: 'bl', label: '左下' },
  { id: 'bc', label: '下中' },
  { id: 'br', label: '右下' },
];

const BLEND_MODES: { id: WatermarkBlendMode; label: string }[] = [
  { id: 'source-over', label: '正常' },
  { id: 'overlay', label: '叠加 (Overlay)' },
  { id: 'soft-light', label: '柔光 (Soft Light)' },
  { id: 'screen', label: '滤色 (Screen)' },
  { id: 'multiply', label: '正片叠底 (Multiply)' },
];

export function SettingsModal() {
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const settings = useAppStore((s) => s.settings);
  const updateSettings = useAppStore((s) => s.updateSettings);
  const resetShortcuts = useAppStore((s) => s.resetShortcuts);
  const changeBoardsDir = useAppStore((s) => s.changeBoardsDir);
  const changeImagesDir = useAppStore((s) => s.changeImagesDir);
  const pushToast = useAppStore((s) => s.pushToast);

  const assets = useAppStore((s) => s.assets);
  const selectedAssetIds = useAppStore((s) => s.selectedAssetIds);
  const activeBoard = useAppStore((s) => s.activeBoard);
  const selectedItemIds = useAppStore((s) => s.selectedItemIds);

  const [tab, setTab] = useState<SettingsTab>('appearance');
  const [recordingAction, setRecordingAction] = useState<ShortcutAction | null>(null);
  const [migrateBoards, setMigrateBoards] = useState(true);
  const [migrateImages, setMigrateImages] = useState(true);
  const [switchingTarget, setSwitchingTarget] = useState<'boards' | 'images' | null>(null);

  const [useSelectedPreview, setUseSelectedPreview] = useState(true);
  const [targetImgEl, setTargetImgEl] = useState<HTMLImageElement | null>(null);
  const [wmImgEl, setWmImgEl] = useState<HTMLImageElement | null>(null);

  // Resizable modal state
  const [modalSize, setModalSize] = useState({ width: 820, height: 660 });
  const [maximized, setMaximized] = useState(false);
  const resizeRef = useRef<{
    edge: string;
    startX: number;
    startY: number;
    origW: number;
    origH: number;
  } | null>(null);

  const previewTarget = useMemo(() => {
    if (selectedAssetIds.length > 0) {
      const a = assets.find((x) => x.id === selectedAssetIds[0]);
      if (a) return { filePath: a.filePath, name: a.name, width: a.width, height: a.height };
    }
    if (selectedItemIds.length > 0 && activeBoard) {
      const it = activeBoard.items.find((x) => x.id === selectedItemIds[0] && x.type === 'image');
      if (it && it.type === 'image') {
        return {
          filePath: it.filePath,
          name: it.name,
          width: it.naturalWidth,
          height: it.naturalHeight,
        };
      }
    }
    if (assets.length > 0) {
      const a = assets[0];
      return { filePath: a.filePath, name: a.name, width: a.width, height: a.height };
    }
    return null;
  }, [assets, selectedAssetIds, activeBoard, selectedItemIds]);

  const wm = settings.watermark;
  const textCfg = wm.textConfig;
  const imageCfg = wm.imageConfig;

  // Load target preview image
  useEffect(() => {
    if (!settingsOpen || tab !== 'watermark' || !useSelectedPreview || !previewTarget) {
      setTargetImgEl(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setTargetImgEl(img);
    img.onerror = () => setTargetImgEl(null);
    img.src = getMediaUrl(previewTarget.filePath);
  }, [settingsOpen, tab, useSelectedPreview, previewTarget?.filePath]);

  // Load watermark image
  useEffect(() => {
    const p = imageCfg.imagePath;
    if (!p) {
      setWmImgEl(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setWmImgEl(img);
    img.onerror = () => setWmImgEl(null);
    img.src = getMediaUrl(p);
  }, [imageCfg.imagePath]);

  // Modal resize drag listeners
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const r = resizeRef.current;
      if (!r) return;
      const dx = e.clientX - r.startX;
      const dy = e.clientY - r.startY;
      let nextW = r.origW;
      let nextH = r.origH;
      if (r.edge.includes('r')) nextW = r.origW + dx * 2;
      if (r.edge.includes('l')) nextW = r.origW - dx * 2;
      if (r.edge.includes('b')) nextH = r.origH + dy * 2;
      if (r.edge.includes('t')) nextH = r.origH - dy * 2;

      setModalSize({
        width: Math.max(580, Math.min(window.innerWidth - 28, Math.round(nextW))),
        height: Math.max(460, Math.min(window.innerHeight - 28, Math.round(nextH))),
      });
    };
    const onUp = () => {
      resizeRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Close on Escape when not recording a shortcut
  useEffect(() => {
    if (!settingsOpen) {
      setRecordingAction(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (recordingAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setRecordingAction(null);
          return;
        }
        const combo = eventToShortcutCombo(e);
        if (!combo) return;

        const next = { ...settings.shortcuts };
        let clearedLabel = '';
        for (const item of SHORTCUT_ITEMS) {
          if (
            item.action !== recordingAction &&
            next[item.action]?.toLowerCase() === combo.toLowerCase()
          ) {
            next[item.action] = '';
            clearedLabel = item.label;
          }
        }
        next[recordingAction] = combo;
        updateSettings({ shortcuts: next });
        setRecordingAction(null);
        if (clearedLabel) {
          pushToast(`快捷键 ${combo} 已绑定（已清除「${clearedLabel}」的冲突快捷键）`);
        }
        return;
      }

      if (e.key === 'Escape') {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [settingsOpen, recordingAction, settings.shortcuts, updateSettings, setSettingsOpen, pushToast]);

  const updateTextWm = useCallback(
    (patch: Partial<TextWatermarkConfig>) => {
      const cur = useAppStore.getState().settings.watermark;
      updateSettings({
        watermark: {
          ...cur,
          textConfig: { ...cur.textConfig, ...patch },
        },
      });
    },
    [updateSettings]
  );

  const updateImageWm = useCallback(
    (patch: Partial<ImageWatermarkConfig>) => {
      const cur = useAppStore.getState().settings.watermark;
      updateSettings({
        watermark: {
          ...cur,
          imageConfig: { ...cur.imageConfig, ...patch },
        },
      });
    },
    [updateSettings]
  );

  const snapToAnchor = (anchor: WatermarkAnchor) => {
    const refW = targetImgEl?.naturalWidth || 560;
    const refH = targetImgEl?.naturalHeight || 240;
    const natW = wmImgEl?.naturalWidth || 100;
    const natH = wmImgEl?.naturalHeight || 100;
    const drawW = refW * ((imageCfg.sizePercent || 24) / 100);
    const drawH = drawW * (natH / natW);
    const pos = computeAnchorCenter(anchor, refW, refH, drawW, drawH, imageCfg.marginPercent);
    updateImageWm({
      tiled: false,
      anchor,
      xPercent: Math.round(pos.xPercent * 10) / 10,
      yPercent: Math.round(pos.yPercent * 10) / 10,
    });
  };

  if (!settingsOpen) return null;

  const startResize = (e: React.PointerEvent, edge: string, cursor: string) => {
    if (maximized) return;
    e.preventDefault();
    e.stopPropagation();
    resizeRef.current = {
      edge,
      startX: e.clientX,
      startY: e.clientY,
      origW: modalSize.width,
      origH: modalSize.height,
    };
    document.body.style.cursor = cursor;
  };

  const handleChooseWatermarkImage = async () => {
    const saved = await window.meowbox.chooseWatermarkImage();
    if (saved) {
      updateSettings({
        watermark: {
          ...wm,
          type: 'image',
          imageConfig: { ...imageCfg, imagePath: saved },
        },
      });
      pushToast('已载入透明水印图', 'success');
    }
  };

  const handleResetActiveWatermark = () => {
    if (wm.type === 'image') {
      updateSettings({
        watermark: {
          ...wm,
          imageConfig: {
            ...DEFAULT_IMAGE_WATERMARK,
            imagePath: imageCfg.imagePath,
          },
        },
      });
      pushToast('已恢复透明水印图默认参数');
    } else {
      updateSettings({
        watermark: {
          ...wm,
          textConfig: { ...DEFAULT_TEXT_WATERMARK },
        },
      });
      pushToast('已恢复文字水印默认设置');
    }
  };

  const handleChooseBoardsDir = async () => {
    const picked = await window.meowbox.chooseFolder('选择画布默认存储位置');
    if (!picked) return;
    setSwitchingTarget('boards');
    try {
      await changeBoardsDir(picked, migrateBoards);
    } finally {
      setSwitchingTarget(null);
    }
  };

  const handleRestoreBoardsDir = async () => {
    if (!settings.defaultBoardsDir) return;
    setSwitchingTarget('boards');
    try {
      await changeBoardsDir(settings.defaultBoardsDir, migrateBoards);
    } finally {
      setSwitchingTarget(null);
    }
  };

  const handleChooseImagesDir = async () => {
    const picked = await window.meowbox.chooseFolder('选择图片默认存储位置');
    if (!picked) return;
    setSwitchingTarget('images');
    try {
      await changeImagesDir(picked, migrateImages);
    } finally {
      setSwitchingTarget(null);
    }
  };

  const handleRestoreImagesDir = async () => {
    if (!settings.defaultImagesDir) return;
    setSwitchingTarget('images');
    try {
      await changeImagesDir(settings.defaultImagesDir, migrateImages);
    } finally {
      setSwitchingTarget(null);
    }
  };

  const categories: ('画布' | '图库' | '窗口')[] = ['画布', '图库', '窗口'];
  const isImageMode = wm.type === 'image';
  const targetLabel =
    useSelectedPreview && previewTarget
      ? `预览图：${previewTarget.name}${
          previewTarget.width > 0 ? ` (${previewTarget.width}×${previewTarget.height})` : ''
        }`
      : '默认预览底图';

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-3 no-drag"
      onClick={() => {
        if (!recordingAction) setSettingsOpen(false);
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={
          maximized
            ? { width: 'calc(100vw - 24px)', height: 'calc(100vh - 24px)' }
            : { width: `${modalSize.width}px`, height: `${modalSize.height}px` }
        }
        className="relative max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] bg-[#18181d] border border-[#2d2d37] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Edge & Corner Resize Handles */}
        {!maximized && (
          <>
            <div
              onPointerDown={(e) => startResize(e, 'r', 'ew-resize')}
              className="absolute right-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20"
            />
            <div
              onPointerDown={(e) => startResize(e, 'l', 'ew-resize')}
              className="absolute left-0 top-3 bottom-3 w-1.5 cursor-ew-resize z-20"
            />
            <div
              onPointerDown={(e) => startResize(e, 'b', 'ns-resize')}
              className="absolute bottom-0 left-3 right-3 h-1.5 cursor-ns-resize z-20"
            />
            <div
              onPointerDown={(e) => startResize(e, 't', 'ns-resize')}
              className="absolute top-0 left-3 right-3 h-1.5 cursor-ns-resize z-20"
            />
            <div
              onPointerDown={(e) => startResize(e, 'rb', 'nwse-resize')}
              title="拖拽调整设置窗口大小"
              className="absolute right-0 bottom-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-1"
            >
              <span className="w-2 h-2 border-r-2 border-b-2 border-[#6a6a78] rounded-[1px]" />
            </div>
          </>
        )}

        {/* Header */}
        <div className="h-12 px-5 border-b border-[#262630] flex items-center justify-between shrink-0">
          <div className="text-[14px] font-semibold text-[#f0f0f2]">设置</div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setMaximized((v) => !v)}
              title={maximized ? '还原窗口大小' : '放大设置窗口'}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#8e8e9a] hover:text-white hover:bg-[#272731]"
            >
              {maximized ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              onClick={() => setSettingsOpen(false)}
              className="w-7 h-7 rounded-md flex items-center justify-center text-[#8e8e9a] hover:text-white hover:bg-[#272731]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex">
          {/* Left Tab Nav */}
          <nav className="w-[152px] shrink-0 border-r border-[#24242d] bg-[#15151a] p-2 space-y-1">
            {[
              { id: 'appearance' as const, label: '外观与字体', icon: <Type className="w-4 h-4" /> },
              { id: 'watermark' as const, label: '水印', icon: <Stamp className="w-4 h-4" /> },
              { id: 'shortcuts' as const, label: '快捷键', icon: <Keyboard className="w-4 h-4" /> },
              { id: 'storage' as const, label: '存储位置', icon: <HardDrive className="w-4 h-4" /> },
              {
                id: 'about' as const,
                label: '关于与赞赏',
                icon: <Heart className="w-4 h-4 text-rose-400" />,
              },
            ].map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setRecordingAction(null);
                    setTab(item.id);
                  }}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors ${
                    active
                      ? 'bg-[#262631] text-white'
                      : 'text-[#9898a6] hover:text-[#e4e4ec] hover:bg-[#1e1e26]'
                  }`}
                >
                  <span className={active ? 'text-[#828ef5]' : 'opacity-70'}>{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Panel */}
          <div className="flex-1 overflow-y-auto p-5">
            {tab === 'appearance' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[13px] font-medium text-[#f0f0f2] mb-1">界面字体大小</h3>
                  <p className="text-[11px] text-[#828290]">
                    拖动滑块实时调整界面整体字号（画布便签字号仍可单独调节）。
                  </p>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-[#a8a8b4]">当前字号</span>
                    <span className="text-[#f0f0f2] font-medium tabular-nums">
                      {settings.uiFontSize}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={11}
                    max={18}
                    step={1}
                    value={settings.uiFontSize}
                    onChange={(e) => updateSettings({ uiFontSize: Number(e.target.value) })}
                    className="meowbox-slider w-full"
                  />
                </div>

                <div className="pt-4 border-t border-[#262630]">
                  <label className="flex items-center gap-2 text-[12px] text-[#d8d8e4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.minimizeToTray !== false}
                      onChange={(e) => updateSettings({ minimizeToTray: e.target.checked })}
                      className="accent-[#6e7bf2]"
                    />
                    <span>关闭窗口时最小化到系统托盘（方便随时从右下角唤起）</span>
                  </label>
                </div>
              </div>
            )}

            {tab === 'watermark' && (
              <div className="space-y-4 pb-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-medium text-[#f0f0f2] mb-0.5">分享水印设置</h3>
                    <p className="text-[11px] text-[#828290]">
                      文字水印与透明水印图独立保存参数，不修改原图。
                    </p>
                  </div>
                  <button
                    onClick={handleResetActiveWatermark}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2e2e38] border border-[#30303c] text-[11px] text-[#d4d4de] shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isImageMode ? '恢复水印图默认' : '恢复文字水印默认'}</span>
                  </button>
                </div>

                {/* Mode Switcher + Preview Backdrop Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center bg-[#121217] border border-[#2b2b36] rounded-lg p-0.5">
                    <button
                      onClick={() => updateSettings({ watermark: { ...wm, type: 'text' } })}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                        !isImageMode
                          ? 'bg-[#2c2c38] text-white shadow-sm'
                          : 'text-[#8e8e9c] hover:text-white'
                      }`}
                    >
                      <Type className="w-3.5 h-3.5" />
                      <span>文字水印</span>
                    </button>
                    <button
                      onClick={() => updateSettings({ watermark: { ...wm, type: 'image' } })}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-[12px] font-medium transition-colors ${
                        isImageMode
                          ? 'bg-[#2c2c38] text-white shadow-sm'
                          : 'text-[#8e8e9c] hover:text-white'
                      }`}
                    >
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>透明水印图</span>
                    </button>
                  </div>

                  {previewTarget && (
                    <div className="flex items-center gap-1 text-[11px]">
                      <button
                        onClick={() => setUseSelectedPreview(true)}
                        className={`px-2 py-1 rounded-md border transition-colors ${
                          useSelectedPreview
                            ? 'bg-[#6e7bf2]/20 border-[#6e7bf2]/60 text-[#b4beff]'
                            : 'bg-[#1c1c23] border-[#2c2c36] text-[#8e8e9c] hover:text-white'
                        }`}
                      >
                        当前选中图
                      </button>
                      <button
                        onClick={() => setUseSelectedPreview(false)}
                        className={`px-2 py-1 rounded-md border transition-colors ${
                          !useSelectedPreview
                            ? 'bg-[#2c2c38] border-[#3d3d4a] text-white'
                            : 'bg-[#1c1c23] border-[#2c2c36] text-[#8e8e9c] hover:text-white'
                        }`}
                      >
                        默认底图
                      </button>
                    </div>
                  )}
                </div>

                {/* Pro Interactive WYSIWYG Watermark Stage */}
                <WatermarkStage
                  mode={wm.type}
                  targetImgEl={targetImgEl}
                  targetLabel={targetLabel}
                  wmImgEl={wmImgEl}
                  textCfg={textCfg}
                  imageCfg={imageCfg}
                  onUpdateText={updateTextWm}
                  onUpdateImage={updateImageWm}
                  onChooseWatermarkImage={handleChooseWatermarkImage}
                />

                {!isImageMode ? (
                  /* TEXT WATERMARK CONTROLS */
                  <div className="space-y-4">
                    <div>
                      <div className="text-[11px] text-[#828290] mb-1">水印文字</div>
                      <input
                        type="text"
                        value={textCfg.text}
                        onChange={(e) => updateTextWm({ text: e.target.value })}
                        placeholder="例如：@你的ID / 作品禁二传"
                        className="w-full h-8 px-3 rounded-lg bg-[#131318] border border-[#2a2a34] focus:border-[#6e7bf2] text-[12px] text-[#f0f0f2] outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] text-[#828290]">文字颜色</span>
                        <label className="flex items-center gap-1.5 text-[11px] text-[#c8c8d4] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={textCfg.shadow}
                            onChange={(e) => updateTextWm({ shadow: e.target.checked })}
                            className="accent-[#6e7bf2]"
                          />
                          <span>文字阴影</span>
                        </label>
                      </div>
                      <ColorPickerControl
                        value={textCfg.color}
                        onChange={(hex) => updateTextWm({ color: hex })}
                      />
                    </div>

                    <div>
                      <div className="text-[11px] text-[#828290] mb-1.5">位置</div>
                      <div className="grid grid-cols-7 gap-1.5">
                        {TEXT_POSITIONS.map((pos) => {
                          const active = textCfg.position === pos.id;
                          return (
                            <button
                              key={pos.id}
                              onClick={() =>
                                updateTextWm({
                                  position: pos.id,
                                  rotation:
                                    pos.id === 'tile' && textCfg.rotation === 0
                                      ? -28
                                      : textCfg.rotation,
                                })
                              }
                              className={`py-1.5 rounded-md border text-[11px] transition-colors ${
                                active
                                  ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white font-medium'
                                  : 'bg-[#1f1f26] border-[#2c2c36] text-[#a8a8b6] hover:text-white'
                              }`}
                            >
                              {pos.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {textCfg.position === 'custom' && (
                      <div className="grid grid-cols-2 gap-x-5 gap-y-2 rounded-lg bg-[#131318] border border-[#282834] p-3">
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#828290]">水平位置 X</span>
                            <span className="text-[#d4d4de] tabular-nums">
                              {Math.round(textCfg.customX ?? 50)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={textCfg.customX ?? 50}
                            onChange={(e) => updateTextWm({ customX: Number(e.target.value) })}
                            className="meowbox-slider w-full"
                          />
                        </div>
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#828290]">垂直位置 Y</span>
                            <span className="text-[#d4d4de] tabular-nums">
                              {Math.round(textCfg.customY ?? 50)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={textCfg.customY ?? 50}
                            onChange={(e) => updateTextWm({ customY: Number(e.target.value) })}
                            className="meowbox-slider w-full"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#828290]">透明度</span>
                          <span className="text-[#d4d4de] tabular-nums">
                            {Math.round(textCfg.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.05}
                          value={textCfg.opacity}
                          onChange={(e) => updateTextWm({ opacity: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#828290]">字号比例</span>
                          <span className="text-[#d4d4de] tabular-nums">
                            {textCfg.fontSizeRatio}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={1}
                          max={15}
                          step={0.25}
                          value={textCfg.fontSizeRatio}
                          onChange={(e) => updateTextWm({ fontSizeRatio: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#828290]">旋转角度</span>
                          <span className="text-[#d4d4de] tabular-nums">{textCfg.rotation}°</span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={textCfg.rotation}
                          onChange={(e) => updateTextWm({ rotation: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      {textCfg.position === 'tile' ? (
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#828290]">平铺间距</span>
                            <span className="text-[#d4d4de] tabular-nums">{textCfg.tileGap}</span>
                          </div>
                          <input
                            type="range"
                            min={1.5}
                            max={6}
                            step={0.5}
                            value={textCfg.tileGap}
                            onChange={(e) => updateTextWm({ tileGap: Number(e.target.value) })}
                            className="meowbox-slider w-full"
                          />
                        </div>
                      ) : textCfg.position !== 'center' && textCfg.position !== 'custom' ? (
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#828290]">边缘距离</span>
                            <span className="text-[#d4d4de] tabular-nums">
                              {textCfg.marginPercent}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={15}
                            step={0.5}
                            value={textCfg.marginPercent}
                            onChange={(e) => updateTextWm({ marginPercent: Number(e.target.value) })}
                            className="meowbox-slider w-full"
                          />
                        </div>
                      ) : null}
                    </div>
                  </div>
                ) : (
                  /* REDESIGNED PRO IMAGE WATERMARK CONTROLS (Lightroom/Watermarkly/Figma style) */
                  <div className="space-y-4">
                    {/* Compact source bar */}
                    <div className="flex items-center gap-3 rounded-xl border border-[#2a2a34] bg-[#131318] px-3 py-2">
                      <div className="w-10 h-10 rounded-lg checkerboard-dark border border-[#2e2e3a] flex items-center justify-center overflow-hidden shrink-0">
                        {imageCfg.imagePath ? (
                          <img
                            src={getMediaUrl(imageCfg.imagePath)}
                            alt="水印"
                            className="w-full h-full object-contain"
                          />
                        ) : (
                          <ImageIcon className="w-4 h-4 text-[#585866]" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 text-[11px] text-[#9898a6] truncate">
                        {imageCfg.imagePath
                          ? `已载入水印图${
                              wmImgEl ? ` · ${wmImgEl.naturalWidth}×${wmImgEl.naturalHeight}` : ''
                            }`
                          : '请选择带透明通道的 PNG / WebP / SVG 签名或 Logo'}
                      </div>
                      <button
                        onClick={handleChooseWatermarkImage}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[11px] font-medium shrink-0"
                      >
                        <Upload className="w-3 h-3" />
                        <span>{imageCfg.imagePath ? '更换' : '选择'}</span>
                      </button>
                      {imageCfg.imagePath && (
                        <button
                          onClick={() => updateImageWm({ imagePath: '' })}
                          title="清除水印图"
                          className="p-1.5 rounded-lg bg-[#23232c] hover:bg-red-500/20 text-[#9898a8] hover:text-red-400 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* 9-Point Anchor Matrix + Tile Mode & Blend Mode */}
                    <div className="grid grid-cols-[auto_1fr] gap-4 items-start rounded-xl border border-[#262632] bg-[#131318] p-3.5">
                      <div>
                        <div className="text-[11px] text-[#828290] mb-2">九宫格锚点</div>
                        <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#1c1c24] border border-[#2b2b36]">
                          {ANCHOR_GRID.map((cell) => {
                            const active = !imageCfg.tiled && imageCfg.anchor === cell.id;
                            return (
                              <button
                                key={cell.id}
                                title={`快速吸附到「${cell.label}」`}
                                onClick={() => snapToAnchor(cell.id)}
                                className={`w-7 h-7 rounded flex items-center justify-center transition-all ${
                                  active
                                    ? 'bg-[#6e7bf2] text-white shadow-sm'
                                    : 'bg-[#252530] hover:bg-[#313140] text-[#8e8e9e]'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${
                                    active ? 'bg-white' : 'bg-[#6f6f7e]'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[12px] font-medium text-[#e8e8f0]">平铺模式</div>
                            <div className="text-[10px] text-[#747482]">
                              开启后按网格重复覆盖整张输出图
                            </div>
                          </div>
                          <button
                            onClick={() =>
                              updateImageWm({
                                tiled: !imageCfg.tiled,
                                rotation:
                                  !imageCfg.tiled && imageCfg.rotation === 0
                                    ? -28
                                    : imageCfg.rotation,
                              })
                            }
                            className={`w-10 h-5 rounded-full p-0.5 transition-colors ${
                              imageCfg.tiled ? 'bg-[#6e7bf2]' : 'bg-[#2c2c38]'
                            }`}
                          >
                            <span
                              className={`block w-4 h-4 rounded-full bg-white transition-transform ${
                                imageCfg.tiled ? 'translate-x-5' : 'translate-x-0'
                              }`}
                            />
                          </button>
                        </div>

                        <div className="flex items-center justify-between gap-3">
                          <span className="text-[11px] text-[#828290] shrink-0">混合模式</span>
                          <select
                            value={imageCfg.blendMode || 'source-over'}
                            onChange={(e) =>
                              updateImageWm({ blendMode: e.target.value as WatermarkBlendMode })
                            }
                            className="flex-1 max-w-[190px] h-7 px-2 rounded-md bg-[#1d1d26] border border-[#2f2f3c] text-[11px] text-[#e4e4ec] outline-none"
                          >
                            {BLEND_MODES.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>

                    {/* Clean Core Sliders */}
                    <div className="grid grid-cols-2 gap-x-5 gap-y-3">
                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#828290]">透明度</span>
                          <span className="text-[#d4d4de] tabular-nums">
                            {Math.round(imageCfg.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.05}
                          max={1}
                          step={0.01}
                          value={imageCfg.opacity}
                          onChange={(e) => updateImageWm({ opacity: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#828290]">缩放大小（占图宽）</span>
                          <span className="text-[#d4d4de] tabular-nums">
                            {Math.round(imageCfg.sizePercent)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={3}
                          max={100}
                          step={1}
                          value={imageCfg.sizePercent}
                          onChange={(e) => updateImageWm({ sizePercent: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      <div>
                        <div className="flex justify-between text-[11px] mb-1">
                          <span className="text-[#828290]">旋转角度</span>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#d4d4de] tabular-nums">
                              {imageCfg.rotation}°
                            </span>
                            {imageCfg.rotation !== 0 && (
                              <button
                                onClick={() => updateImageWm({ rotation: 0 })}
                                className="text-[10px] text-[#828ef5] hover:underline"
                              >
                                归零
                              </button>
                            )}
                          </div>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={imageCfg.rotation}
                          onChange={(e) => updateImageWm({ rotation: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      {!imageCfg.tiled ? (
                        <div>
                          <div className="flex justify-between text-[11px] mb-1">
                            <span className="text-[#828290]">锚点安全边距</span>
                            <span className="text-[#d4d4de] tabular-nums">
                              {imageCfg.marginPercent}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={15}
                            step={0.5}
                            value={imageCfg.marginPercent}
                            onChange={(e) =>
                              updateImageWm({ marginPercent: Number(e.target.value) })
                            }
                            className="meowbox-slider w-full"
                          />
                        </div>
                      ) : (
                        <div className="flex items-end pb-1">
                          <label className="flex items-center gap-2 text-[11px] text-[#d4d4de] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={imageCfg.stagger}
                              onChange={(e) => updateImageWm({ stagger: e.target.checked })}
                              className="accent-[#6e7bf2]"
                            />
                            <span>交错砖墙平铺（防裁剪）</span>
                          </label>
                        </div>
                      )}

                      {imageCfg.tiled && (
                        <>
                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-[#828290]">水平间距 X</span>
                              <span className="text-[#d4d4de] tabular-nums">
                                {imageCfg.tileGapX.toFixed(1)}×
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.2}
                              max={4}
                              step={0.1}
                              value={imageCfg.tileGapX}
                              onChange={(e) => updateImageWm({ tileGapX: Number(e.target.value) })}
                              className="meowbox-slider w-full"
                            />
                          </div>
                          <div>
                            <div className="flex justify-between text-[11px] mb-1">
                              <span className="text-[#828290]">垂直间距 Y</span>
                              <span className="text-[#d4d4de] tabular-nums">
                                {imageCfg.tileGapY.toFixed(1)}×
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.2}
                              max={4}
                              step={0.1}
                              value={imageCfg.tileGapY}
                              onChange={(e) => updateImageWm({ tileGapY: Number(e.target.value) })}
                              className="meowbox-slider w-full"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'shortcuts' && (
              <div className="space-y-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-[13px] font-medium text-[#f0f0f2] mb-1">自定义快捷键</h3>
                    <p className="text-[11px] text-[#828290]">
                      点击右侧按键框后按下新的组合键即可修改（按 <kbd className="px-1 rounded bg-[#262630] text-[#d0d0dc]">Esc</kbd> 取消录制）。
                    </p>
                  </div>
                  <button
                    onClick={() => resetShortcuts()}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2e2e38] border border-[#30303c] text-[11px] text-[#d4d4de] shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>恢复默认</span>
                  </button>
                </div>

                {categories.map((cat) => (
                  <div key={cat} className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#787886] px-1">{cat}</div>
                    <div className="rounded-xl border border-[#262630] bg-[#141418] divide-y divide-[#202028]">
                      {SHORTCUT_ITEMS.filter((it) => it.category === cat).map((item) => {
                        const isRec = recordingAction === item.action;
                        const current = settings.shortcuts[item.action] || '';
                        const isDefault = current === DEFAULT_SHORTCUTS[item.action];
                        return (
                          <div
                            key={item.action}
                            className="flex items-center justify-between gap-3 px-3 py-2"
                          >
                            <span className="text-[12px] text-[#dcdce4]">{item.label}</span>
                            <div className="flex items-center gap-1.5">
                              {!isDefault && !isRec && (
                                <button
                                  title="重置此快捷键"
                                  onClick={() =>
                                    updateSettings({
                                      shortcuts: {
                                        ...settings.shortcuts,
                                        [item.action]: DEFAULT_SHORTCUTS[item.action],
                                      },
                                    })
                                  }
                                  className="p-1 rounded text-[#787886] hover:text-white hover:bg-[#262630]"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                onClick={() => setRecordingAction(isRec ? null : item.action)}
                                className={`min-w-[104px] px-2.5 py-1 rounded-md border text-[11px] font-mono transition-colors ${
                                  isRec
                                    ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-[#b4beff] animate-pulse'
                                    : current
                                    ? 'bg-[#202028] border-[#31313c] text-[#e8e8f0] hover:border-[#6e7bf2]/70'
                                    : 'bg-[#1a1a20] border-dashed border-[#343440] text-[#6d6d7a] hover:text-[#b8b8c6]'
                                }`}
                              >
                                {isRec ? '请按键…' : current || '未设置'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {tab === 'storage' && (
              <div className="space-y-4">
                <div>
                  <h3 className="text-[13px] font-medium text-[#f0f0f2] mb-1">默认存储位置</h3>
                  <p className="text-[11px] text-[#828290] leading-relaxed">
                    画布文件与粘贴的图片副本分别存放在不同目录，互不干扰。本地原地索引的文件夹仍保留在原处不重复拷贝。
                  </p>
                </div>

                <div className="rounded-xl border border-[#282832] bg-[#131317] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-[#f0f0f2]">
                    <LayoutDashboard className="w-4 h-4 text-[#828ef5]" />
                    <span>画布默认存储位置</span>
                  </div>
                  <div className="text-[11px] text-[#d8d8e4] font-mono break-all select-text bg-[#191920] rounded-md px-2.5 py-1.5 border border-[#262630]">
                    {settings.boardsDir || '加载中…'}
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-[#b4b4c2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={migrateBoards}
                      onChange={(e) => setMigrateBoards(e.target.checked)}
                      className="accent-[#6e7bf2]"
                    />
                    <span>切换时自动迁移现有画布文件（*.json）</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={switchingTarget !== null}
                      onClick={handleChooseBoardsDir}
                      className="px-3 py-1.5 rounded-lg bg-[#6e7bf2] hover:bg-[#7e8af4] disabled:opacity-60 text-white text-[11px] font-medium"
                    >
                      {switchingTarget === 'boards' ? '正在切换…' : '选择目录'}
                    </button>
                    <button
                      onClick={() => window.meowbox.openFolderPath(settings.boardsDir)}
                      className="px-3 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2d2d37] border border-[#30303c] text-[#e0e0e8] text-[11px] flex items-center gap-1"
                    >
                      <FolderOpen className="w-3 h-3" /> 打开目录
                    </button>
                    {settings.defaultBoardsDir &&
                      settings.boardsDir.toLowerCase() !== settings.defaultBoardsDir.toLowerCase() && (
                        <button
                          disabled={switchingTarget !== null}
                          onClick={handleRestoreBoardsDir}
                          className="px-3 py-1.5 rounded-lg bg-[#202026] hover:bg-[#2a2a33] border border-[#2f2f39] text-[#b4b4c2] text-[11px]"
                        >
                          恢复默认
                        </button>
                      )}
                  </div>
                </div>

                <div className="rounded-xl border border-[#282832] bg-[#131317] p-4 space-y-3">
                  <div className="flex items-center gap-2 text-[12px] font-medium text-[#f0f0f2]">
                    <ImageIcon className="w-4 h-4 text-emerald-400" />
                    <span>图片默认存储位置</span>
                    <span className="text-[10px] text-[#787886] font-normal">（Ctrl+V 粘贴/托管副本）</span>
                  </div>
                  <div className="text-[11px] text-[#d8d8e4] font-mono break-all select-text bg-[#191920] rounded-md px-2.5 py-1.5 border border-[#262630]">
                    {settings.imagesDir || '加载中…'}
                  </div>
                  <label className="flex items-center gap-2 text-[11px] text-[#b4b4c2] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={migrateImages}
                      onChange={(e) => setMigrateImages(e.target.checked)}
                      className="accent-[#6e7bf2]"
                    />
                    <span>切换时自动迁移已粘贴的图片副本并更新画布引用</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button
                      disabled={switchingTarget !== null}
                      onClick={handleChooseImagesDir}
                      className="px-3 py-1.5 rounded-lg bg-[#6e7bf2] hover:bg-[#7e8af4] disabled:opacity-60 text-white text-[11px] font-medium"
                    >
                      {switchingTarget === 'images' ? '正在切换…' : '选择目录'}
                    </button>
                    <button
                      onClick={() => window.meowbox.openFolderPath(settings.imagesDir)}
                      className="px-3 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2d2d37] border border-[#30303c] text-[#e0e0e8] text-[11px] flex items-center gap-1"
                    >
                      <FolderOpen className="w-3 h-3" /> 打开目录
                    </button>
                    {settings.defaultImagesDir &&
                      settings.imagesDir.toLowerCase() !== settings.defaultImagesDir.toLowerCase() && (
                        <button
                          disabled={switchingTarget !== null}
                          onClick={handleRestoreImagesDir}
                          className="px-3 py-1.5 rounded-lg bg-[#202026] hover:bg-[#2a2a33] border border-[#2f2f39] text-[#b4b4c2] text-[11px]"
                        >
                          恢复默认
                        </button>
                      )}
                  </div>
                </div>
              </div>
            )}

            {tab === 'about' && (
              <div className="space-y-5 max-w-[560px]">
                {/* App Header Card */}
                <div className="p-4 rounded-xl bg-[#131318] border border-[#262630] flex items-center gap-4">
                  <img
                    src={appIconUrl}
                    alt={APP_NAME}
                    draggable={false}
                    className="w-14 h-14 rounded-2xl shrink-0 border border-white/10 shadow-lg"
                  />
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[16px] font-semibold text-white">{APP_NAME}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-[#6e7bf2]/20 text-[#aeb6ff] border border-[#6e7bf2]/30">
                        v{APP_VERSION}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                        {APP_LICENSE} 开源协议
                      </span>
                    </div>
                    <div className="text-[12px] text-[#9a9aaa]">
                      面向画师与设计师的本地参考图库、无限画布与速写练习工具
                    </div>
                    <div className="inline-flex items-center gap-1 text-[11px] text-emerald-300/90">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>100% 纯本地运行 · 无广告 · 零数据上传</span>
                    </div>
                  </div>
                </div>

                {/* WeChat Appreciation Card */}
                <div className="p-4 rounded-xl bg-[#131318] border border-[#262630] flex flex-col sm:flex-row items-center gap-4">
                  <div className="bg-white p-2 rounded-xl shrink-0 shadow-md">
                    <img
                      src={WECHAT_SPONSOR_QR}
                      alt="微信赞赏码"
                      draggable={false}
                      className="w-32 h-32 object-contain rounded-lg block"
                    />
                  </div>
                  <div className="space-y-2 text-center sm:text-left">
                    <div className="text-[13px] font-semibold text-white flex items-center justify-center sm:justify-start gap-1.5">
                      <Heart className="w-4 h-4 text-rose-400 fill-rose-500/70" />
                      <span>微信扫码 · 自愿赞赏支持</span>
                    </div>
                    <p className="text-[12px] text-[#a0a0b0] leading-relaxed">
                      MeowBox 永久开源免费，无广告无订阅。如果它帮到了你的创作，欢迎微信扫一扫请作者喝杯咖啡，资助将用于持续维护与购买 Windows 代码签名证书。
                    </p>
                  </div>
                </div>

                {/* Project Links */}
                <div className="p-4 rounded-xl bg-[#131318] border border-[#262630] space-y-2.5">
                  <div className="text-[12px] font-medium text-[#d8d8e4]">项目链接</div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={GITHUB_REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2d2d37] border border-[#30303c] text-[#e4e4ee] text-[11px] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" /> GitHub 开源仓库
                    </a>
                    <a
                      href={GITHUB_RELEASES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2d2d37] border border-[#30303c] text-[#e4e4ee] text-[11px] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" /> 下载最新版 (Releases)
                    </a>
                    <a
                      href={GITHUB_ISSUES_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-[#23232b] hover:bg-[#2d2d37] border border-[#30303c] text-[#e4e4ee] text-[11px] inline-flex items-center gap-1.5 transition-colors"
                    >
                      <ExternalLink className="w-3 h-3" /> 反馈问题 / 提建议 (Issues)
                    </a>
                  </div>
                </div>

                {/* Open-Source Acknowledgements */}
                <div className="p-4 rounded-xl bg-[#131318] border border-[#262630] space-y-2">
                  <div className="text-[12px] font-medium text-[#d8d8e4]">开源组件致谢</div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      'Electron',
                      'React',
                      'Tailwind CSS',
                      'Zustand',
                      'Lucide Icons',
                      'Vite',
                      'TypeScript',
                    ].map((lib) => (
                      <span
                        key={lib}
                        className="px-2 py-0.5 rounded-md bg-[#1e1e26] border border-[#2b2b36] text-[11px] text-[#b4b4c4]"
                      >
                        {lib}
                      </span>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#7c7c8c] leading-relaxed pt-1">
                    本项目基于 GPL-3.0 协议开源发布，依赖组件遵循各自 MIT / ISC / Apache-2.0 协议。软件未内置 FFmpeg，仅在用户本地已安装时按需调用以支持更多视频格式预览。
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
