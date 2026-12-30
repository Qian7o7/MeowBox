import { useEffect, useRef } from 'react';
import { flushPendingSaves, useAppStore } from './store/useAppStore';
import { TitleBar } from './components/TitleBar';
import { Sidebar } from './components/Sidebar';
import { LibraryView } from './components/LibraryView';
import { CanvasView } from './components/CanvasView';
import { DrawingTimerView } from './components/DrawingTimerView';
import { InspectorPanel } from './components/InspectorPanel';
import { LightboxModal } from './components/LightboxModal';
import { SettingsModal } from './components/SettingsModal';
import { DuplicatesModal } from './components/DuplicatesModal';
import { UrlImportModal } from './components/UrlImportModal';
import { ToastContainer } from './components/ToastContainer';
import { matchesShortcut } from './utils/shortcuts';
import type { PaneId } from './types';

function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || target.isContentEditable;
}

export default function App() {
  const init = useAppStore((s) => s.init);
  const initialized = useAppStore((s) => s.initialized);
  const activePanes = useAppStore((s) => s.activePanes);
  const paneWeights = useAppStore((s) => s.paneWeights);
  const setPaneWeights = useAppStore((s) => s.setPaneWeights);
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const inspectorOpen = useAppStore((s) => s.inspectorOpen);
  const focusMode = useAppStore((s) => s.focusMode);
  const setIsMaximized = useAppStore((s) => s.setIsMaximized);
  const setIndexProgress = useAppStore((s) => s.setIndexProgress);
  const refreshLibraryFromMain = useAppStore((s) => s.refreshLibraryFromMain);
  const clickThrough = useAppStore((s) => s.clickThrough);
  const pushToast = useAppStore((s) => s.pushToast);
  const uiFontSize = useAppStore((s) => s.settings.uiFontSize);

  // Apply UI font size CSS variable globally
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-font-size', `${uiFontSize || 13}px`);
  }, [uiFontSize]);

  // Dynamic multi-pane divider drag state
  const mainAreaRef = useRef<HTMLDivElement>(null);
  const dividerDragRef = useRef<{
    idx: number;
    startX: number;
    startWeights: number[];
    totalWidth: number;
  } | null>(null);

  useEffect(() => {
    init();
    const unsubMax = window.meowbox.onMaximizedChanged((isMax) => setIsMaximized(isMax));
    const unsubProgress = window.meowbox.onIndexProgress((p) => setIndexProgress(p));
    const unsubClickThrough = window.meowbox.onClickThroughChanged((enabled) => {
      useAppStore.setState({ clickThrough: enabled });
    });
    const unsubDirSynced = window.meowbox.onDirSynced((info) => {
      refreshLibraryFromMain();
      pushToast(`目录「${info.dirName}」已自动同步（+${info.added} / -${info.removed}）`);
    });
    return () => {
      unsubMax();
      unsubProgress();
      unsubClickThrough();
      unsubDirSynced();
    };
  }, [init, setIsMaximized, setIndexProgress, refreshLibraryFromMain, pushToast]);

  // Global customizable keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const s = useAppStore.getState();
      const typing = isTypingTarget(e.target);

      // Ignore global shortcuts while any modal is open
      if (s.lightboxAssetId || s.settingsOpen || s.duplicatesOpen || s.urlImportOpen) return;

      const sc = s.settings.shortcuts;

      if (matchesShortcut(e, sc.openSettings)) {
        e.preventDefault();
        s.setSettingsOpen(true);
        return;
      }

      if (matchesShortcut(e, sc.toggleAlwaysOnTop)) {
        e.preventDefault();
        s.toggleAlwaysOnTop();
        return;
      }

      if (matchesShortcut(e, sc.toggleFocusMode) && !typing) {
        e.preventDefault();
        s.toggleFocusMode();
        return;
      }

      if (matchesShortcut(e, sc.undo) && !typing) {
        e.preventDefault();
        s.undo();
        return;
      }
      if (
        (matchesShortcut(e, sc.redo) ||
          ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y')) &&
        !typing
      ) {
        e.preventDefault();
        s.redo();
        return;
      }
      if (matchesShortcut(e, sc.fitView)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('meowbox:fit-view'));
        return;
      }
      if (matchesShortcut(e, sc.resetZoom)) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('meowbox:reset-zoom'));
        return;
      }
      if (matchesShortcut(e, sc.pasteImage) && !typing) {
        e.preventDefault();
        s.pasteClipboardImage();
        return;
      }

      if (typing) return;

      if (matchesShortcut(e, sc.toggleGrayscale)) {
        if (s.activePanes.includes('canvas') && s.selectedItemIds.length > 0) {
          s.toggleGrayscaleSelectedItems();
        } else {
          s.toggleGlobalGrayscale();
        }
      } else if (
        matchesShortcut(e, sc.flipHorizontal) &&
        s.activePanes.includes('canvas') &&
        s.selectedItemIds.length > 0
      ) {
        s.flipSelectedItems('x');
      } else if (
        matchesShortcut(e, sc.flipVertical) &&
        s.activePanes.includes('canvas') &&
        s.selectedItemIds.length > 0
      ) {
        s.flipSelectedItems('y');
      } else if (
        matchesShortcut(e, sc.toggleLock) &&
        s.activePanes.includes('canvas') &&
        s.selectedItemIds.length > 0
      ) {
        s.toggleLockSelectedItems();
      } else if (matchesShortcut(e, sc.addNote) && s.activePanes.includes('canvas')) {
        e.preventDefault();
        s.addNoteToCanvas();
      } else if (matchesShortcut(e, sc.addFrame) && s.activePanes.includes('canvas')) {
        e.preventDefault();
        s.addFrameToCanvas();
      } else if (e.key === 'Enter' && s.activePanes.includes('canvas') && s.selectedItemIds.length === 1) {
        const target = s.activeBoard?.items.find((it) => it.id === s.selectedItemIds[0]);
        if (target && (target.type === 'note' || target.type === 'frame')) {
          e.preventDefault();
          s.setEditingNodeId(target.id);
        }
      } else if (
        (matchesShortcut(e, sc.deleteSelected) ||
          (sc.deleteSelected === 'Delete' && e.key === 'Backspace')) &&
        s.activePanes.includes('canvas') &&
        s.selectedItemIds.length > 0
      ) {
        e.preventDefault();
        s.deleteSelectedCanvasItems();
      } else if (
        matchesShortcut(e, sc.quickLook) &&
        s.activePanes.includes('library') &&
        s.selectedAssetIds.length === 1
      ) {
        e.preventDefault();
        s.openLightbox(s.selectedAssetIds[0], false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Flush debounced library/board saves when window hides or unloads
  useEffect(() => {
    const onBeforeUnload = () => {
      flushPendingSaves();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSaves();
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  // Dynamic multi-pane divider drag handlers
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = dividerDragRef.current;
      if (!d) return;
      const dx = e.clientX - d.startX;
      const sum = d.startWeights.reduce((acc, w) => acc + w, 0) || 1;
      const deltaWeight = (dx / Math.max(1, d.totalWidth)) * sum;
      const pairSum = d.startWeights[d.idx] + d.startWeights[d.idx + 1];
      const minW = Math.min(0.16 * sum, pairSum * 0.35);
      let leftW = d.startWeights[d.idx] + deltaWeight;
      leftW = Math.max(minW, Math.min(pairSum - minW, leftW));
      const rightW = pairSum - leftW;
      const next = [...d.startWeights];
      next[d.idx] = leftW;
      next[d.idx + 1] = rightW;
      setPaneWeights(next);
    };
    const onUp = () => {
      dividerDragRef.current = null;
      document.body.style.cursor = '';
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [setPaneWeights]);

  if (!initialized) {
    return (
      <div className="h-screen w-screen bg-[#111113] flex items-center justify-center text-[#888894] text-[13px]">
        正在加载 MeowBox 工作区…
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#111113] text-[#f0f0f2] overflow-hidden">
      <TitleBar />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        {sidebarOpen && !focusMode && <Sidebar />}

        <main ref={mainAreaRef} className="flex-1 min-w-0 h-full flex overflow-hidden relative">
          {activePanes.map((paneId: PaneId, idx: number) => {
            const weight = paneWeights[idx] ?? 1 / Math.max(1, activePanes.length);
            return (
              <div key={paneId} className="contents">
                <div
                  style={{ flex: `${weight} 1 0%` }}
                  className="h-full min-w-[220px] flex overflow-hidden"
                >
                  {paneId === 'library' ? (
                    <LibraryView />
                  ) : paneId === 'canvas' ? (
                    <CanvasView />
                  ) : (
                    <DrawingTimerView />
                  )}
                </div>
                {idx < activePanes.length - 1 && (
                  <div
                    onPointerDown={(e) => {
                      e.preventDefault();
                      const rect = mainAreaRef.current?.getBoundingClientRect();
                      const startWeights =
                        paneWeights.length === activePanes.length
                          ? [...paneWeights]
                          : activePanes.map(() => 1 / activePanes.length);
                      dividerDragRef.current = {
                        idx,
                        startX: e.clientX,
                        startWeights,
                        totalWidth: rect?.width || 800,
                      };
                      document.body.style.cursor = 'col-resize';
                    }}
                    title="拖拽调整分屏宽度"
                    className="w-[5px] shrink-0 bg-[#18181d] hover:bg-[#6e7bf2]/60 border-x border-[#26262e] cursor-col-resize transition-colors z-20"
                  />
                )}
              </div>
            );
          })}
        </main>

        {inspectorOpen && !focusMode && <InspectorPanel />}
      </div>

      <LightboxModal />
      <SettingsModal />
      <DuplicatesModal />
      <UrlImportModal />
      <ToastContainer />

      {clickThrough && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 z-[70] px-3.5 py-1.5 rounded-full bg-amber-500/90 text-black text-[12px] font-medium shadow-2xl pointer-events-none">
          鼠标穿透模式中 · 按 Ctrl+Alt+P 恢复操作
        </div>
      )}
    </div>
  );
}
