import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  Contrast,
  FolderKanban,
  Ghost,
  LayoutGrid,
  Maximize2,
  Minus,
  PanelLeft,
  PanelRight,
  Pin,
  Plus,
  Settings,
  Square,
  SunMedium,
  Timer,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import type { PaneId } from '../types';
import appIconUrl from '../assets/app-icon.png';

export function TitleBar() {
  const activePanes = useAppStore((s) => s.activePanes);
  const togglePane = useAppStore((s) => s.togglePane);
  const setSoloPane = useAppStore((s) => s.setSoloPane);
  const movePane = useAppStore((s) => s.movePane);
  const setPaneOrder = useAppStore((s) => s.setPaneOrder);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const inspectorOpen = useAppStore((s) => s.inspectorOpen);
  const toggleInspector = useAppStore((s) => s.toggleInspector);
  const alwaysOnTop = useAppStore((s) => s.alwaysOnTop);
  const toggleAlwaysOnTop = useAppStore((s) => s.toggleAlwaysOnTop);
  const windowOpacity = useAppStore((s) => s.windowOpacity);
  const setWindowOpacity = useAppStore((s) => s.setWindowOpacity);
  const clickThrough = useAppStore((s) => s.clickThrough);
  const setClickThrough = useAppStore((s) => s.setClickThrough);
  const globalGrayscale = useAppStore((s) => s.globalGrayscale);
  const toggleGlobalGrayscale = useAppStore((s) => s.toggleGlobalGrayscale);
  const focusMode = useAppStore((s) => s.focusMode);
  const toggleFocusMode = useAppStore((s) => s.toggleFocusMode);
  const isMaximized = useAppStore((s) => s.isMaximized);
  const boardsMeta = useAppStore((s) => s.boardsMeta);
  const activeBoard = useAppStore((s) => s.activeBoard);
  const openBoard = useAppStore((s) => s.openBoard);
  const createBoard = useAppStore((s) => s.createBoard);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const openSettingsShortcut = useAppStore((s) => s.settings.shortcuts.openSettings);

  const [boardMenuOpen, setBoardMenuOpen] = useState(false);
  const [opacityMenuOpen, setOpacityMenuOpen] = useState(false);
  const [layoutMenuOpen, setLayoutMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const opacityRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setBoardMenuOpen(false);
      }
      if (opacityRef.current && !opacityRef.current.contains(e.target as Node)) {
        setOpacityMenuOpen(false);
      }
      if (layoutRef.current && !layoutRef.current.contains(e.target as Node)) {
        setLayoutMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const panesMeta: { id: PaneId; label: string; icon: React.ReactNode }[] = [
    { id: 'library', label: '图库', icon: <LayoutGrid className="w-3.5 h-3.5" /> },
    { id: 'canvas', label: '画布', icon: <FolderKanban className="w-3.5 h-3.5" /> },
    { id: 'timer', label: '计时器', icon: <Timer className="w-3.5 h-3.5" /> },
  ];

  const getPaneLabel = (id: PaneId) =>
    id === 'library' ? '图库' : id === 'canvas' ? '画布' : '计时器';

  return (
    <header className="h-[38px] shrink-0 bg-[#141417] border-b border-[#26262c] flex items-center justify-between px-2 drag-region relative z-40">
      {/* Left: Sidebar toggle + logo */}
      <div className="flex items-center gap-1.5 min-w-[200px]">
        <button
          onClick={toggleSidebar}
          title="切换左侧栏"
          className={`no-drag w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
            sidebarOpen && !focusMode
              ? 'text-[#e4e4e8] bg-[#24242a]'
              : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-1.5 px-1.5">
          <img
            src={appIconUrl}
            alt="MeowBox"
            draggable={false}
            className="w-[18px] h-[18px] rounded-[4px] shrink-0"
          />
          <span className="font-semibold tracking-tight text-[13px] text-[#f0f0f2]">MeowBox</span>
        </div>

        {activePanes.includes('canvas') && activeBoard && (
          <div className="relative no-drag ml-1" ref={menuRef}>
            <button
              onClick={() => setBoardMenuOpen((v) => !v)}
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[12px] text-[#b4b4be] hover:text-[#f0f0f2] hover:bg-[#222228] transition-colors max-w-[160px]"
            >
              <span className="truncate">{activeBoard.name}</span>
              <ChevronDown className="w-3 h-3 shrink-0 opacity-70" />
            </button>
            {boardMenuOpen && (
              <div className="absolute left-0 top-full mt-1 w-52 bg-[#1c1c21] border border-[#2d2d35] rounded-lg shadow-2xl py-1 z-50">
                <div className="px-2.5 py-1 text-[10px] uppercase tracking-wider text-[#6f6f7b]">
                  切换画布
                </div>
                {boardsMeta.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => {
                      openBoard(b.id);
                      setBoardMenuOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 text-left text-[12px] flex items-center justify-between hover:bg-[#27272e] transition-colors ${
                      b.id === activeBoard.id ? 'text-[#828ef5] font-medium' : 'text-[#d4d4dc]'
                    }`}
                  >
                    <span className="truncate">{b.name}</span>
                    <span className="text-[11px] text-[#6f6f7b]">{b.itemCount}</span>
                  </button>
                ))}
                <div className="h-px bg-[#2a2a32] my-1" />
                <button
                  onClick={() => {
                    createBoard();
                    setBoardMenuOpen(false);
                  }}
                  className="w-full px-2.5 py-1.5 text-left text-[12px] text-[#b4b4be] hover:text-[#f0f0f2] hover:bg-[#27272e] flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>新建画布</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Center: Multi-pane switcher (pick any 1, 2, or 3 & reorder positions) */}
      <div className="no-drag flex items-center gap-1">
        <div className="flex items-center bg-[#1c1c21] border border-[#2a2a32] rounded-lg p-0.5 gap-0.5">
          {panesMeta.map((p) => {
            const posIdx = activePanes.indexOf(p.id);
            const active = posIdx >= 0;
            return (
              <button
                key={p.id}
                onClick={() => togglePane(p.id)}
                onDoubleClick={() => setSoloPane(p.id)}
                title={`${p.label}（单击开关分屏，双击独享）`}
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium transition-all ${
                  active
                    ? 'bg-[#2c2c38] text-[#f5f5f7] shadow-sm ring-1 ring-[#6e7bf2]/45'
                    : 'text-[#848490] hover:text-[#d8d8df]'
                }`}
              >
                {p.icon}
                <span>{p.label}</span>
                {active && activePanes.length >= 2 && (
                  <span className="w-3.5 h-3.5 rounded-full bg-[#6e7bf2]/85 text-white text-[9px] leading-none flex items-center justify-center tabular-nums">
                    {posIdx + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Layout Order & Presets Popover */}
        <div className="relative" ref={layoutRef}>
          <button
            onClick={() => setLayoutMenuOpen((v) => !v)}
            title="调整分屏位置与预设布局"
            className={`w-7 h-7 rounded-md border flex items-center justify-center transition-colors ${
              layoutMenuOpen
                ? 'bg-[#6e7bf2]/25 border-[#6e7bf2]/55 text-[#a5b0ff]'
                : 'bg-[#1c1c21] border-[#2a2a32] text-[#8e8e98] hover:text-white'
            }`}
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
          </button>

          {layoutMenuOpen && (
            <div className="absolute left-1/2 -translate-x-1/2 top-full mt-1.5 w-60 p-2.5 rounded-xl bg-[#1c1c22] border border-[#2f2f3b] shadow-2xl z-50 space-y-2.5">
              <div>
                <div className="text-[10px] text-[#7a7a88] mb-1.5">当前顺序（从左到右）</div>
                <div className="space-y-1">
                  {activePanes.map((pid, idx) => (
                    <div
                      key={pid}
                      className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#23232c] text-[12px] text-[#e6e6f0]"
                    >
                      <span className="w-4 h-4 rounded-full bg-[#6e7bf2]/30 text-[#b4beff] text-[10px] flex items-center justify-center tabular-nums shrink-0">
                        {idx + 1}
                      </span>
                      <span className="flex-1">{getPaneLabel(pid)}</span>
                      <button
                        disabled={idx === 0}
                        onClick={() => movePane(pid, 'left')}
                        title="向左移"
                        className="w-5 h-5 rounded flex items-center justify-center hover:bg-white/10 disabled:opacity-30"
                      >
                        <ArrowLeft className="w-3 h-3" />
                      </button>
                      <button
                        disabled={idx === activePanes.length - 1}
                        onClick={() => movePane(pid, 'right')}
                        title="向右移"
                        className="w-5 h-5 rounded flex items-center justify-center hover:bg-white/10 disabled:opacity-30"
                      >
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-[#2a2a36] pt-2">
                <div className="text-[10px] text-[#7a7a88] mb-1.5">快捷分屏预设</div>
                <div className="grid grid-cols-2 gap-1">
                  {(
                    [
                      { label: '图库 | 画布', order: ['library', 'canvas'] as PaneId[] },
                      { label: '画布 | 计时器', order: ['canvas', 'timer'] as PaneId[] },
                      { label: '图库 | 计时器', order: ['library', 'timer'] as PaneId[] },
                      { label: '图库 | 画布 | 计时器', order: ['library', 'canvas', 'timer'] as PaneId[] },
                    ]
                  ).map((preset) => (
                    <button
                      key={preset.label}
                      onClick={() => {
                        setPaneOrder(preset.order);
                        setLayoutMenuOpen(false);
                      }}
                      className="px-2 py-1 rounded-md bg-[#242430] hover:bg-[#313142] text-[10px] text-[#d6d6e4] text-center transition-colors"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: Artist toggles + Inspector + Window controls */}
      <div className="flex items-center gap-0.5 min-w-[200px] justify-end">
        <button
          onClick={toggleGlobalGrayscale}
          title="全局灰度明度检查 (G)"
          className={`no-drag w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
            globalGrayscale
              ? 'bg-[#6e7bf2]/25 text-[#9ba5ff] ring-1 ring-[#6e7bf2]/50'
              : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
          }`}
        >
          <Contrast className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={toggleAlwaysOnTop}
          title={alwaysOnTop ? '取消窗口置顶' : '窗口置顶（边画边看参考）'}
          className={`no-drag w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
            alwaysOnTop
              ? 'bg-[#6e7bf2]/25 text-[#9ba5ff] ring-1 ring-[#6e7bf2]/50'
              : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
          }`}
        >
          <Pin className="w-3.5 h-3.5" />
        </button>

        {/* Window Opacity Popover */}
        <div className="relative no-drag" ref={opacityRef}>
          <button
            onClick={() => setOpacityMenuOpen((v) => !v)}
            title={`窗口透明度: ${Math.round(windowOpacity * 100)}%`}
            className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
              windowOpacity < 0.99 || opacityMenuOpen
                ? 'bg-[#6e7bf2]/25 text-[#9ba5ff] ring-1 ring-[#6e7bf2]/50'
                : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
            }`}
          >
            <SunMedium className="w-3.5 h-3.5" />
          </button>
          {opacityMenuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-48 p-3 rounded-xl bg-[#1c1c22] border border-[#2f2f3b] shadow-2xl z-50 space-y-2">
              <div className="flex justify-between text-[11px]">
                <span className="text-[#a0a0ae]">窗口透明度</span>
                <span className="text-[#f0f0f5] tabular-nums">
                  {Math.round(windowOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1}
                step={0.05}
                value={windowOpacity}
                onChange={(e) => setWindowOpacity(Number(e.target.value))}
                className="meowbox-slider w-full"
              />
              <div className="flex justify-between gap-1">
                {[0.5, 0.75, 1].map((v) => (
                  <button
                    key={v}
                    onClick={() => setWindowOpacity(v)}
                    className="flex-1 py-0.5 rounded bg-[#262630] hover:bg-[#323240] text-[10px] text-[#d4d4de]"
                  >
                    {Math.round(v * 100)}%
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Click-through Ghost Mode */}
        <button
          onClick={() => setClickThrough(!clickThrough)}
          title="鼠标穿透模式（开启后按 Ctrl+Alt+P 恢复交互）"
          className={`no-drag w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
            clickThrough
              ? 'bg-amber-500/25 text-amber-300 ring-1 ring-amber-500/50'
              : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
          }`}
        >
          <Ghost className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={toggleFocusMode}
          title="纯净参考模式 (Tab)"
          className={`no-drag w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
            focusMode
              ? 'bg-[#6e7bf2]/25 text-[#9ba5ff] ring-1 ring-[#6e7bf2]/50'
              : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
          }`}
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={toggleInspector}
          title="切换右侧属性栏"
          className={`no-drag w-7 h-7 rounded-md flex items-center justify-center transition-colors ${
            inspectorOpen && !focusMode
              ? 'text-[#e4e4e8] bg-[#24242a]'
              : 'text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228]'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>

        <button
          onClick={() => setSettingsOpen(true)}
          title={`设置 (${openSettingsShortcut || 'Ctrl+,'})`}
          className="no-drag w-7 h-7 rounded-md flex items-center justify-center text-[#8e8e98] hover:text-[#f0f0f2] hover:bg-[#222228] transition-colors"
        >
          <Settings className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#2a2a32] mx-1.5" />

        {/* Native window controls */}
        <button
          onClick={() => window.meowbox.minimize()}
          title="最小化"
          className="no-drag w-8 h-7 rounded flex items-center justify-center text-[#9898a3] hover:text-[#f0f0f2] hover:bg-[#25252b] transition-colors"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => window.meowbox.maximize()}
          title={isMaximized ? '还原' : '最大化'}
          className="no-drag w-8 h-7 rounded flex items-center justify-center text-[#9898a3] hover:text-[#f0f0f2] hover:bg-[#25252b] transition-colors"
        >
          <Square className="w-3 h-3" />
        </button>
        <button
          onClick={() => window.meowbox.close()}
          title="关闭"
          className="no-drag w-8 h-7 rounded flex items-center justify-center text-[#9898a3] hover:text-white hover:bg-[#c42b1c] transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
}
