import { create } from 'zustand';
import type {
  AppSettings,
  BoardData,
  BoardMeta,
  CanvasItem,
  Folder,
  FrameCanvasItem,
  ImageCanvasItem,
  IndexedDir,
  IndexProgress,
  LibraryAsset,
  LibraryLayout,
  NoteCanvasItem,
  PaletteCanvasItem,
  PaneId,
  SmartView,
  SortBy,
  SortOrder,
  ToastMessage,
  UrlImportResult,
  ViewMode,
  ViewportState,
} from '../types';
import { extractImageMetadata, getDefaultTagColor } from '../utils/color';
import { alignItems, autoPackItems, distributeItems, type AlignMode } from '../utils/geometry';
import { getMediaUrl, getThumbUrl, uid } from '../utils/media';
import { DEFAULT_SHORTCUTS } from '../utils/shortcuts';
import { DEFAULT_WATERMARK, renderWatermarkedImage } from '../utils/watermark';
import { defaultThresholdsForLevels } from '../utils/notan';

const MAX_HISTORY = 50;

let metaSaveTimer: ReturnType<typeof setTimeout> | null = null;
let bgMetaSaveTimer: ReturnType<typeof setTimeout> | null = null;
let boardSaveTimer: ReturnType<typeof setTimeout> | null = null;
let extractionRunning = false;

interface AppState {
  // Hydration
  initialized: boolean;
  loading: boolean;

  // Library persistent state
  assets: LibraryAsset[];
  folders: Folder[];
  indexedDirs: IndexedDir[];
  boardsMeta: BoardMeta[];
  tagColors: Record<string, string>;

  // View & UI chrome
  viewMode: ViewMode;
  activePanes: PaneId[];
  paneWeights: number[];
  draggingLibraryAssetIds: string[];
  sidebarOpen: boolean;
  inspectorOpen: boolean;
  alwaysOnTop: boolean;
  windowOpacity: number;
  clickThrough: boolean;
  globalGrayscale: boolean;
  focusMode: boolean;
  showGrid: boolean;
  snapEnabled: boolean;
  isMaximized: boolean;
  duplicatesOpen: boolean;
  croppingNodeId: string | null;

  // Library filters
  smartView: SmartView;
  activeFolderId: string | null;
  tagFilters: string[];
  tagStampMode: boolean;
  activeStampTag: string | null;
  favoritesOnly: boolean;
  excludedFileTypes: string[];
  searchQuery: string;
  sortBy: SortBy;
  sortOrder: SortOrder;
  libraryLayout: LibraryLayout;
  columnWidth: number;

  // Library selection & lightbox
  selectedAssetIds: string[];
  lastSelectedAssetId: string | null;
  lightboxAssetId: string | null;
  lightboxFromBoard: boolean;

  // Canvas state
  activeBoard: BoardData | null;
  selectedItemIds: string[];
  editingNodeId: string | null;
  historyPast: CanvasItem[][];
  historyFuture: CanvasItem[][];

  // Toasts & Indexing Progress
  toasts: ToastMessage[];
  indexProgress: IndexProgress | null;

  // Settings
  settings: AppSettings;
  settingsOpen: boolean;
  urlImportOpen: boolean;

  // Actions
  init: () => Promise<void>;
  pushToast: (text: string, type?: 'info' | 'success' | 'error') => void;
  dismissToast: (id: string) => void;
  setIndexProgress: (progress: IndexProgress | null) => void;
  setSettingsOpen: (open: boolean) => void;
  setUrlImportOpen: (open: boolean) => void;
  applyUrlImportResult: (res: UrlImportResult) => Promise<void>;
  updateSettings: (
    patch: Partial<Pick<AppSettings, 'uiFontSize' | 'minimizeToTray' | 'shortcuts' | 'watermark'>>
  ) => Promise<void>;
  setWindowOpacity: (val: number) => Promise<void>;
  setClickThrough: (enabled: boolean) => Promise<void>;
  setDuplicatesOpen: (open: boolean) => void;
  setCroppingNodeId: (id: string | null) => void;
  refreshLibraryFromMain: () => Promise<void>;
  toggleDirAutoWatch: (dirId: string) => Promise<void>;
  importPurFile: (filePath?: string) => Promise<void>;
  resetShortcuts: () => Promise<void>;
  changeBoardsDir: (newDir: string, migrate: boolean) => Promise<void>;
  changeImagesDir: (newDir: string, migrate: boolean) => Promise<void>;
  copyOriginalFile: (filePath: string) => Promise<void>;
  copyWatermarkedImage: (filePath: string) => Promise<void>;
  copyWatermarkedFile: (filePath: string, name: string) => Promise<void>;
  exportWatermarkedImage: (filePath: string, name: string) => Promise<void>;

  // Chrome toggles
  setViewMode: (mode: ViewMode) => void;
  togglePane: (pane: PaneId) => void;
  setSoloPane: (pane: PaneId) => void;
  movePane: (pane: PaneId, dir: 'left' | 'right') => void;
  setPaneOrder: (nextOrder: PaneId[]) => void;
  setPaneWeights: (weights: number[]) => void;
  ensurePaneOpen: (pane: PaneId) => void;
  setDraggingLibraryAssetIds: (ids: string[]) => void;
  toggleSidebar: () => void;
  toggleInspector: () => void;
  toggleAlwaysOnTop: () => Promise<void>;
  toggleGlobalGrayscale: () => void;
  toggleFocusMode: () => void;
  toggleGrid: () => void;
  toggleSnap: () => void;
  setIsMaximized: (val: boolean) => void;

  // Filters
  setSmartView: (view: SmartView) => void;
  setActiveFolderId: (id: string | null) => void;
  toggleTagFilter: (tag: string) => void;
  clearTagFilters: () => void;
  setFavoritesOnly: (val: boolean) => void;
  toggleFavoritesOnly: () => void;
  toggleFileType: (typeKey: string) => void;
  resetFileTypes: () => void;
  setSearchQuery: (q: string) => void;
  setSortBy: (s: SortBy) => void;
  toggleSortOrder: () => void;
  setLibraryLayout: (l: LibraryLayout) => void;
  setColumnWidth: (w: number) => void;
  clearAllFilters: () => void;

  // Library operations
  importFiles: () => Promise<LibraryAsset[]>;
  importPaths: (paths: string[], targetFolderId?: string | null) => Promise<LibraryAsset[]>;
  importUrls: (
    urls: string[],
    targetFolderId?: string | null,
    referer?: string,
    silentError?: boolean
  ) => Promise<LibraryAsset[]>;
  importBuffers: (
    items: { name: string; mime: string; bytes: Uint8Array }[],
    targetFolderId?: string | null
  ) => Promise<LibraryAsset[]>;
  indexFolder: () => Promise<void>;
  rescanDir: (dirId: string) => Promise<void>;
  pasteClipboardImage: (dataUrl?: string, placeOnCanvasAt?: { x: number; y: number } | null) => Promise<LibraryAsset | null>;
  removeAssets: (ids: string[], deleteFromDisk: boolean) => Promise<void>;
  updateAsset: (id: string, patch: Partial<LibraryAsset>) => void;
  batchUpdateAssets: (ids: string[], updater: (asset: LibraryAsset) => LibraryAsset) => void;
  toggleFavoriteAssets: (ids: string[], forceValue?: boolean) => void;
  addTagToAssets: (ids: string[], tag: string, color?: string) => void;
  removeTagFromAssets: (ids: string[], tag: string) => void;
  setTagColor: (tag: string, color: string) => void;
  getTagColor: (tag: string) => string;
  setTagStampMode: (enabled: boolean) => void;
  setActiveStampTag: (tag: string | null) => void;
  createTag: (rawTag: string, color?: string) => string | null;
  renameTag: (oldTag: string, newRawTag: string) => void;
  deleteTag: (tag: string) => void;
  stampToggleTagOnAsset: (assetId: string, tag: string) => void;
  assignAssetsToFolder: (ids: string[], folderId: string, add?: boolean) => void;
  createFolder: (name: string, parentId?: string | null) => Folder;
  renameFolder: (id: string, name: string) => void;
  deleteFolder: (id: string, removeAssets?: boolean) => void;
  removeIndexedDir: (dirId: string) => void;
  selectAsset: (id: string, mode?: 'single' | 'toggle' | 'range', orderedIds?: string[]) => void;
  clearAssetSelection: () => void;
  openLightbox: (assetId: string, fromBoard?: boolean) => void;
  closeLightbox: () => void;
  locateAssetInLibrary: (assetId: string) => void;
  runMetadataExtraction: () => Promise<void>;

  // Board management
  openBoard: (boardId: string) => Promise<void>;
  createBoard: (name?: string) => Promise<void>;
  renameBoard: (boardId: string, name: string) => Promise<void>;
  duplicateBoard: (boardId: string) => Promise<void>;
  deleteBoard: (boardId: string) => Promise<void>;

  // Canvas editing
  setViewport: (vp: ViewportState) => void;
  setSelectedItemIds: (ids: string[]) => void;
  setEditingNodeId: (id: string | null) => void;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  addAssetsToCanvas: (
    assets: LibraryAsset[],
    worldCenter?: { x: number; y: number }
  ) => void;
  addNoteToCanvas: (worldPos?: { x: number; y: number }) => void;
  addFrameToCanvas: (worldPos?: { x: number; y: number }) => void;
  addPaletteToCanvas: (
    colors?: string[],
    title?: string,
    worldPos?: { x: number; y: number }
  ) => void;
  updateCanvasItems: (
    updater: (items: CanvasItem[]) => CanvasItem[],
    recordHistory?: boolean
  ) => void;
  deleteSelectedCanvasItems: () => void;
  bringToFront: (ids: string[]) => void;
  sendToBack: (ids: string[]) => void;
  flipSelectedItems: (axis: 'x' | 'y') => void;
  toggleGrayscaleSelectedItems: () => void;
  toggleLockSelectedItems: () => void;
  resetSelectedTransform: () => void;
  duplicateNodeAsNotan: (itemId: string) => void;
  alignSelectedItems: (mode: AlignMode) => void;
  distributeSelectedItems: (axis: 'horizontal' | 'vertical') => void;
  autoPackCanvasItems: (onlySelected?: boolean) => void;
}

function scheduleSaveLibrary(get: () => AppState) {
  if (metaSaveTimer) clearTimeout(metaSaveTimer);
  metaSaveTimer = setTimeout(() => {
    metaSaveTimer = null;
    const s = get();
    window.meowbox.saveLibraryMeta({
      version: 1,
      assets: s.assets,
      folders: s.folders,
      indexedDirs: s.indexedDirs,
      boardsMeta: s.boardsMeta,
      tagColors: s.tagColors,
    });
  }, 260);
}

function scheduleBgSaveLibrary(get: () => AppState) {
  if (bgMetaSaveTimer) clearTimeout(bgMetaSaveTimer);
  bgMetaSaveTimer = setTimeout(() => {
    bgMetaSaveTimer = null;
    const s = get();
    window.meowbox.saveLibraryMeta({
      version: 1,
      assets: s.assets,
      folders: s.folders,
      indexedDirs: s.indexedDirs,
      boardsMeta: s.boardsMeta,
      tagColors: s.tagColors,
    });
  }, 2500);
}

function scheduleSaveBoard(get: () => AppState) {
  if (boardSaveTimer) clearTimeout(boardSaveTimer);
  boardSaveTimer = setTimeout(() => {
    boardSaveTimer = null;
    const board = get().activeBoard;
    if (!board) return;
    window.meowbox.saveBoard(board);
  }, 220);
}

export function flushPendingSaves(): void {
  const hasMetaPending = metaSaveTimer !== null || bgMetaSaveTimer !== null;
  if (metaSaveTimer) {
    clearTimeout(metaSaveTimer);
    metaSaveTimer = null;
  }
  if (bgMetaSaveTimer) {
    clearTimeout(bgMetaSaveTimer);
    bgMetaSaveTimer = null;
  }
  if (hasMetaPending) {
    const s = useAppStore.getState();
    if (s.initialized) {
      window.meowbox.saveLibraryMeta({
        version: 1,
        assets: s.assets,
        folders: s.folders,
        indexedDirs: s.indexedDirs,
        boardsMeta: s.boardsMeta,
        tagColors: s.tagColors,
      });
    }
  }
  if (boardSaveTimer) {
    clearTimeout(boardSaveTimer);
    boardSaveTimer = null;
    const board = useAppStore.getState().activeBoard;
    if (board) {
      window.meowbox.saveBoard(board);
    }
  }
}

function getNextZIndex(items: CanvasItem[]): number {
  if (items.length === 0) return 1;
  return Math.max(...items.map((i) => i.zIndex)) + 1;
}

function getMinZIndex(items: CanvasItem[]): number {
  if (items.length === 0) return 0;
  return Math.min(...items.map((i) => i.zIndex)) - 1;
}

function defaultWeightsForCount(count: number): number[] {
  if (count <= 1) return [1];
  if (count === 2) return [0.45, 0.55];
  return [0.32, 0.38, 0.30];
}

function deriveViewMode(panes: PaneId[]): ViewMode {
  const hasLib = panes.includes('library');
  const hasCanvas = panes.includes('canvas');
  if (hasLib && hasCanvas) return 'split';
  if (hasCanvas) return 'canvas';
  return 'library';
}

export const useAppStore = create<AppState>((set, get) => ({
  initialized: false,
  loading: true,

  assets: [],
  folders: [],
  indexedDirs: [],
  boardsMeta: [],
  tagColors: {},

  viewMode: 'split',
  activePanes: ['library', 'canvas'],
  paneWeights: [0.42, 0.58],
  draggingLibraryAssetIds: [],
  sidebarOpen: true,
  inspectorOpen: true,
  alwaysOnTop: false,
  windowOpacity: 1,
  clickThrough: false,
  globalGrayscale: false,
  focusMode: false,
  showGrid: true,
  snapEnabled: true,
  isMaximized: false,
  duplicatesOpen: false,
  croppingNodeId: null,

  smartView: 'all',
  activeFolderId: null,
  tagFilters: [],
  tagStampMode: false,
  activeStampTag: null,
  favoritesOnly: false,
  excludedFileTypes: [],
  searchQuery: '',
  sortBy: 'addedAt',
  sortOrder: 'desc',
  libraryLayout: 'masonry',
  columnWidth: 210,

  selectedAssetIds: [],
  lastSelectedAssetId: null,
  lightboxAssetId: null,
  lightboxFromBoard: false,

  activeBoard: null,
  selectedItemIds: [],
  editingNodeId: null,
  historyPast: [],
  historyFuture: [],

  toasts: [],
  indexProgress: null,

  settings: {
    uiFontSize: 13,
    minimizeToTray: true,
    boardsDir: '',
    imagesDir: '',
    defaultBoardsDir: '',
    defaultImagesDir: '',
    shortcuts: { ...DEFAULT_SHORTCUTS },
    watermark: { ...DEFAULT_WATERMARK },
  },
  settingsOpen: false,
  urlImportOpen: false,

  init: async () => {
    try {
      const [lib, isMax, loadedSettings] = await Promise.all([
        window.meowbox.loadLibrary(),
        window.meowbox.isMaximized(),
        window.meowbox.loadSettings(),
      ]);

      let activeBoard: BoardData | null = null;
      if (lib.boardsMeta.length > 0) {
        activeBoard = await window.meowbox.loadBoard(lib.boardsMeta[0].id);
        if (!activeBoard) {
          activeBoard = {
            id: lib.boardsMeta[0].id,
            name: lib.boardsMeta[0].name,
            viewport: { x: 0, y: 0, zoom: 1 },
            items: [],
            updatedAt: Date.now(),
          };
        }
      }

      set({
        assets: lib.assets || [],
        folders: lib.folders || [],
        indexedDirs: lib.indexedDirs || [],
        boardsMeta: lib.boardsMeta || [],
        tagColors: lib.tagColors || {},
        settings: loadedSettings,
        activeBoard,
        isMaximized: isMax,
        initialized: true,
        loading: false,
      });

      // Kick off background color & dimension extraction
      setTimeout(() => {
        get().runMetadataExtraction();
      }, 300);
    } catch (err) {
      set({ initialized: true, loading: false });
      get().pushToast(`初始化失败: ${String(err)}`, 'error');
    }
  },

  pushToast: (text, type = 'info') => {
    const id = uid('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, type }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 3000);
  },

  dismissToast: (id) => {
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  },

  setIndexProgress: (progress) => {
    set({ indexProgress: progress && progress.active ? progress : null });
  },

  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setUrlImportOpen: (urlImportOpen) => set({ urlImportOpen }),

  applyUrlImportResult: async (res) => {
    if (res.addedCount > 0) {
      const lib = await window.meowbox.loadLibrary();
      set({
        assets: lib.assets || [],
        folders: lib.folders || [],
        indexedDirs: lib.indexedDirs || [],
        boardsMeta: lib.boardsMeta || [],
        tagColors: lib.tagColors || {},
        ...(res.folderId ? { activeFolderId: res.folderId } : {}),
      });
      if (res.boardId) {
        await get().openBoard(res.boardId);
        get().ensurePaneOpen('canvas');
      }
      get().pushToast(
        `已导入 ${res.addedCount} 张图片到「${res.folderName}」${
          res.failedCount > 0 ? `（跳过 ${res.failedCount} 张失败）` : ''
        }`,
        'success'
      );
      get().runMetadataExtraction();
    } else if (res.error) {
      get().pushToast(res.error, 'error');
    } else {
      get().pushToast('未能导入任何图片，请检查链接是否可公开访问', 'error');
    }
  },

  updateSettings: async (patch) => {
    set((s) => ({
      settings: {
        ...s.settings,
        ...(patch.uiFontSize !== undefined ? { uiFontSize: patch.uiFontSize } : {}),
        ...(patch.minimizeToTray !== undefined ? { minimizeToTray: patch.minimizeToTray } : {}),
        ...(patch.shortcuts ? { shortcuts: { ...patch.shortcuts } } : {}),
        ...(patch.watermark ? { watermark: { ...patch.watermark } } : {}),
      },
    }));
    const saved = await window.meowbox.saveSettings(patch);
    set({ settings: saved });
  },

  setWindowOpacity: async (val) => {
    const clamped = Math.max(0.25, Math.min(1, val));
    set({ windowOpacity: clamped });
    await window.meowbox.setWindowOpacity(clamped);
  },

  setClickThrough: async (enabled) => {
    const actual = await window.meowbox.setClickThrough(enabled);
    set({ clickThrough: actual });
    if (actual) {
      get().pushToast('已开启鼠标穿透 · 按 Ctrl+Alt+P 恢复交互');
    }
  },

  setDuplicatesOpen: (duplicatesOpen) => set({ duplicatesOpen }),
  setCroppingNodeId: (croppingNodeId) => set({ croppingNodeId }),

  refreshLibraryFromMain: async () => {
    const lib = await window.meowbox.loadLibrary();
    set({
      assets: lib.assets || [],
      folders: lib.folders || [],
      indexedDirs: lib.indexedDirs || [],
      boardsMeta: lib.boardsMeta || [],
      tagColors: lib.tagColors || {},
    });
    get().runMetadataExtraction();
  },

  toggleDirAutoWatch: async (dirId) => {
    const target = get().indexedDirs.find((d) => d.id === dirId);
    if (!target) return;
    const next = target.autoWatch === false ? true : false;
    await window.meowbox.toggleDirAutoWatch(dirId, next);
    set((s) => ({
      indexedDirs: s.indexedDirs.map((d) => (d.id === dirId ? { ...d, autoWatch: next } : d)),
    }));
    get().pushToast(next ? `已开启「${target.name}」自动监听同步` : `已暂停「${target.name}」自动监听`);
  },

  importPurFile: async (filePath) => {
    try {
      const res = await window.meowbox.importPurFile(filePath);
      if (!res) {
        if (filePath) get().pushToast('未能从该 .pur 文件中提取到图片', 'error');
        return;
      }
      const lib = await window.meowbox.loadLibrary();
      set((s) => ({
        assets: lib.assets || [],
        folders: lib.folders || [],
        indexedDirs: lib.indexedDirs || [],
        boardsMeta: lib.boardsMeta || [],
        tagColors: lib.tagColors || {},
        activeBoard: res.board,
        selectedItemIds: [],
        historyPast: [],
        historyFuture: [],
        viewMode: s.viewMode === 'library' ? 'split' : s.viewMode,
      }));
      get().pushToast(`已从 PureRef 导入 ${res.addedCount} 张参考图并创建画布「${res.board.name}」`, 'success');
      get().runMetadataExtraction();
    } catch (err) {
      get().pushToast(`导入 .pur 失败: ${String(err)}`, 'error');
    }
  },

  resetShortcuts: async () => {
    await get().updateSettings({ shortcuts: { ...DEFAULT_SHORTCUTS } });
    get().pushToast('已恢复全部默认快捷键', 'success');
  },

  changeBoardsDir: async (newDir, migrate) => {
    try {
      const res = await window.meowbox.setBoardsDir(newDir, migrate);
      let activeBoard: BoardData | null = null;
      if (res.library.boardsMeta.length > 0) {
        activeBoard = await window.meowbox.loadBoard(res.library.boardsMeta[0].id);
      }
      set({
        settings: res.settings,
        boardsMeta: res.library.boardsMeta || [],
        activeBoard,
        selectedItemIds: [],
        historyPast: [],
        historyFuture: [],
      });
      get().pushToast(
        migrate ? `画布位置已更改（已迁移 ${res.migratedCount} 个画布）` : '已切换画布默认存储位置',
        'success'
      );
    } catch (err) {
      get().pushToast(`更改画布存储位置失败: ${String(err)}`, 'error');
    }
  },

  changeImagesDir: async (newDir, migrate) => {
    try {
      const res = await window.meowbox.setImagesDir(newDir, migrate);
      let activeBoard: BoardData | null = get().activeBoard;
      if (activeBoard) {
        activeBoard = await window.meowbox.loadBoard(activeBoard.id);
      }
      set({
        settings: res.settings,
        assets: res.library.assets || [],
        activeBoard,
      });
      get().pushToast(
        migrate ? `图片位置已更改（已迁移 ${res.migratedCount} 张托管图）` : '已切换图片默认存储位置',
        'success'
      );
    } catch (err) {
      get().pushToast(`更改图片存储位置失败: ${String(err)}`, 'error');
    }
  },

  copyOriginalFile: async (filePath) => {
    const ok = await window.meowbox.copyFileToClipboard(filePath);
    get().pushToast(
      ok ? '已复制原图文件到剪贴板（发 QQ / 微信更防压缩）' : '复制文件失败',
      ok ? 'success' : 'error'
    );
  },

  copyWatermarkedImage: async (filePath) => {
    const wm = get().settings.watermark;
    if (wm.type === 'text' && !wm.textConfig.text.trim()) {
      get().pushToast('请先在「设置 → 水印」中填写水印文字');
      return;
    }
    if (wm.type === 'image' && !wm.imageConfig.imagePath) {
      get().pushToast('请先在「设置 → 水印」中选择透明水印图');
      return;
    }
    const wmUrl = wm.imageConfig.imagePath ? getMediaUrl(wm.imageConfig.imagePath) : undefined;
    const dataUrl = await renderWatermarkedImage(getMediaUrl(filePath), wm, wmUrl);
    if (!dataUrl) {
      get().pushToast('生成水印图片失败', 'error');
      return;
    }
    const ok = await window.meowbox.copyDataUrlToClipboard(dataUrl);
    get().pushToast(ok ? '已复制带水印原分辨率图片（位图）' : '复制失败', ok ? 'success' : 'error');
  },

  copyWatermarkedFile: async (filePath, name) => {
    const wm = get().settings.watermark;
    if (wm.type === 'text' && !wm.textConfig.text.trim()) {
      get().pushToast('请先在「设置 → 水印」中填写水印文字');
      return;
    }
    if (wm.type === 'image' && !wm.imageConfig.imagePath) {
      get().pushToast('请先在「设置 → 水印」中选择透明水印图');
      return;
    }
    const wmUrl = wm.imageConfig.imagePath ? getMediaUrl(wm.imageConfig.imagePath) : undefined;
    const dataUrl = await renderWatermarkedImage(getMediaUrl(filePath), wm, wmUrl);
    if (!dataUrl) {
      get().pushToast('生成水印图片失败', 'error');
      return;
    }
    const ok = await window.meowbox.copyDataUrlAsFileToClipboard(dataUrl, name);
    get().pushToast(
      ok ? '已复制带水印 PNG 文件到剪贴板（防压缩）' : '复制水印文件失败',
      ok ? 'success' : 'error'
    );
  },

  exportWatermarkedImage: async (filePath, name) => {
    const wm = get().settings.watermark;
    if (wm.type === 'image' && !wm.imageConfig.imagePath) {
      get().pushToast('请先在「设置 → 水印」中选择透明水印图');
      return;
    }
    const wmUrl = wm.imageConfig.imagePath ? getMediaUrl(wm.imageConfig.imagePath) : undefined;
    const dataUrl = await renderWatermarkedImage(getMediaUrl(filePath), wm, wmUrl);
    if (!dataUrl) {
      get().pushToast('生成水印图片失败', 'error');
      return;
    }
    const saved = await window.meowbox.saveDataUrlPng(dataUrl, `${name}_watermark.png`);
    if (saved) {
      get().pushToast('已导出带水印 PNG 图片', 'success');
    }
  },

  setViewMode: (viewMode) =>
    set((s) => {
      if (viewMode === 'library') {
        return { viewMode, activePanes: ['library'], paneWeights: [1] };
      }
      if (viewMode === 'canvas') {
        return { viewMode, activePanes: ['canvas'], paneWeights: [1] };
      }
      // 'split': ensure both library & canvas are open, preserve timer if already open
      const hasTimer = s.activePanes.includes('timer');
      const next: PaneId[] = hasTimer ? ['library', 'canvas', 'timer'] : ['library', 'canvas'];
      return {
        viewMode: 'split',
        activePanes: next,
        paneWeights: defaultWeightsForCount(next.length),
      };
    }),
  togglePane: (pane) =>
    set((s) => {
      const exists = s.activePanes.includes(pane);
      if (exists) {
        if (s.activePanes.length <= 1) return s;
        const next = s.activePanes.filter((p) => p !== pane);
        return {
          activePanes: next,
          paneWeights: defaultWeightsForCount(next.length),
          viewMode: deriveViewMode(next),
        };
      }
      const next = [...s.activePanes, pane];
      return {
        activePanes: next,
        paneWeights: defaultWeightsForCount(next.length),
        viewMode: deriveViewMode(next),
      };
    }),
  setSoloPane: (pane) =>
    set({
      activePanes: [pane],
      paneWeights: [1],
      viewMode: deriveViewMode([pane]),
    }),
  movePane: (pane, dir) =>
    set((s) => {
      const idx = s.activePanes.indexOf(pane);
      if (idx < 0) return s;
      const targetIdx = dir === 'left' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= s.activePanes.length) return s;
      const nextPanes = [...s.activePanes];
      const nextWeights =
        s.paneWeights.length === nextPanes.length
          ? [...s.paneWeights]
          : defaultWeightsForCount(nextPanes.length);
      [nextPanes[idx], nextPanes[targetIdx]] = [nextPanes[targetIdx], nextPanes[idx]];
      [nextWeights[idx], nextWeights[targetIdx]] = [nextWeights[targetIdx], nextWeights[idx]];
      return {
        activePanes: nextPanes,
        paneWeights: nextWeights,
        viewMode: deriveViewMode(nextPanes),
      };
    }),
  setPaneOrder: (nextOrder) =>
    set(() => {
      if (!nextOrder || nextOrder.length === 0) return {};
      const dedup = Array.from(new Set(nextOrder));
      return {
        activePanes: dedup,
        paneWeights: defaultWeightsForCount(dedup.length),
        viewMode: deriveViewMode(dedup),
      };
    }),
  setPaneWeights: (paneWeights) => set({ paneWeights }),
  ensurePaneOpen: (pane) =>
    set((s) => {
      if (s.activePanes.includes(pane)) return s;
      const next = [...s.activePanes, pane];
      return {
        activePanes: next,
        paneWeights: defaultWeightsForCount(next.length),
        viewMode: deriveViewMode(next),
      };
    }),
  setDraggingLibraryAssetIds: (draggingLibraryAssetIds) => set({ draggingLibraryAssetIds }),
  toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  toggleAlwaysOnTop: async () => {
    const next = !get().alwaysOnTop;
    const actual = await window.meowbox.setAlwaysOnTop(next);
    set({ alwaysOnTop: actual });
    get().pushToast(actual ? '窗口已置顶（方便边画边看参考）' : '已取消窗口置顶');
  },
  toggleGlobalGrayscale: () => {
    const next = !get().globalGrayscale;
    set({ globalGrayscale: next });
    get().pushToast(next ? '已开启全局灰度（明度检查）' : '已关闭全局灰度');
  },
  toggleFocusMode: () => {
    set((s) => ({ focusMode: !s.focusMode }));
  },
  toggleGrid: () => set((s) => ({ showGrid: !s.showGrid })),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
  setIsMaximized: (isMaximized) => set({ isMaximized }),

  setSmartView: (smartView) => set({ smartView, activeFolderId: null }),
  setActiveFolderId: (activeFolderId) => set({ activeFolderId }),
  toggleTagFilter: (tag) =>
    set((s) => ({
      tagFilters: s.tagFilters.includes(tag)
        ? s.tagFilters.filter((t) => t !== tag)
        : [...s.tagFilters, tag],
    })),
  clearTagFilters: () => set({ tagFilters: [] }),
  setFavoritesOnly: (favoritesOnly) => set({ favoritesOnly }),
  toggleFavoritesOnly: () => set((s) => ({ favoritesOnly: !s.favoritesOnly })),
  toggleFileType: (typeKey) =>
    set((s) => ({
      excludedFileTypes: s.excludedFileTypes.includes(typeKey)
        ? s.excludedFileTypes.filter((k) => k !== typeKey)
        : [...s.excludedFileTypes, typeKey],
    })),
  resetFileTypes: () => set({ excludedFileTypes: [] }),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setSortBy: (sortBy) => set({ sortBy }),
  toggleSortOrder: () => set((s) => ({ sortOrder: s.sortOrder === 'desc' ? 'asc' : 'desc' })),
  setLibraryLayout: (libraryLayout) => set({ libraryLayout }),
  setColumnWidth: (columnWidth) => set({ columnWidth }),
  clearAllFilters: () =>
    set({
      smartView: 'all',
      activeFolderId: null,
      tagFilters: [],
      favoritesOnly: false,
      excludedFileTypes: [],
      searchQuery: '',
    }),

  importFiles: async () => {
    const targetFolderId = get().activeFolderId;
    const res = await window.meowbox.importFiles(targetFolderId);
    if (res.added.length > 0 || res.foldersAdded.length > 0) {
      set((s) => ({
        assets: [...res.added, ...s.assets],
        folders: [...s.folders, ...res.foldersAdded],
      }));
      get().pushToast(
        `已导入 ${res.added.length} 张图片${res.skipped > 0 ? `（跳过 ${res.skipped} 张重复/不支持）` : ''}`,
        'success'
      );
      get().runMetadataExtraction();
    } else if (res.skipped > 0) {
      get().pushToast(`所选文件已存在于图库中（跳过 ${res.skipped} 张）`);
    }
    return res.added;
  },

  importPaths: async (paths, targetFolderId = null) => {
    if (!paths || paths.length === 0) return [];
    const folderId = targetFolderId ?? get().activeFolderId;
    const res = await window.meowbox.importPaths(paths, folderId);
    if (res.added.length > 0 || res.foldersAdded.length > 0) {
      set((s) => ({
        assets: [...res.added, ...s.assets],
        folders: [...s.folders, ...res.foldersAdded],
      }));
      // Reload indexedDirs if folders were added
      const lib = await window.meowbox.loadLibrary();
      set({ indexedDirs: lib.indexedDirs });
      get().pushToast(
        `已导入 ${res.added.length} 张图片${res.skipped > 0 ? `（跳过 ${res.skipped} 张）` : ''}`,
        'success'
      );
      get().runMetadataExtraction();
    } else if (res.skipped > 0) {
      get().pushToast(`图片已在图库中（跳过 ${res.skipped} 张重复）`);
    }
    return res.added;
  },

  importUrls: async (urls, targetFolderId = null, referer, silentError = false) => {
    if (!urls || urls.length === 0) return [];
    const folderId = targetFolderId ?? get().activeFolderId;
    if (!silentError) {
      get().pushToast('正在从网页下载图片…');
    }
    try {
      const res = await window.meowbox.importImageUrls(urls, folderId, referer);
      if (res.added.length > 0) {
        set((s) => ({
          assets: [...res.added, ...s.assets],
        }));
        get().pushToast(`已从网页导入 ${res.added.length} 张参考图`, 'success');
        get().runMetadataExtraction();
      } else if (!silentError) {
        const msg =
          res.errors.length > 0
            ? '无法下载该网页图片（可能受防盗链限制，可尝试右键复制图片后按 Ctrl+V 粘贴）'
            : '未检测到可导入的网页图片';
        get().pushToast(msg, 'error');
      }
      return res.added;
    } catch (err) {
      if (!silentError) {
        get().pushToast(`下载网页图片失败: ${String(err)}`, 'error');
      }
      return [];
    }
  },

  importBuffers: async (items, targetFolderId = null) => {
    if (!items || items.length === 0) return [];
    const folderId = targetFolderId ?? get().activeFolderId;
    try {
      const res = await window.meowbox.importImageBuffers(items, folderId);
      if (res.added.length > 0) {
        set((s) => ({
          assets: [...res.added, ...s.assets],
        }));
        get().pushToast(`已导入 ${res.added.length} 张网页图片`, 'success');
        get().runMetadataExtraction();
      }
      return res.added;
    } catch (err) {
      get().pushToast(`导入网页图片失败: ${String(err)}`, 'error');
      return [];
    }
  },

  indexFolder: async () => {
    const res = await window.meowbox.indexFolder();
    if (!res) return;
    const lib = await window.meowbox.loadLibrary();
    set({
      assets: lib.assets,
      folders: lib.folders,
      indexedDirs: lib.indexedDirs,
    });
    if (res.indexedDir) {
      set({ activeFolderId: res.indexedDir.folderId });
    }
    get().pushToast(
      `已索引文件夹，新增 ${res.added.length} 张参考图${res.skipped > 0 ? `（已有 ${res.skipped} 张）` : ''}`,
      'success'
    );
    get().runMetadataExtraction();
  },

  rescanDir: async (dirId) => {
    const res = await window.meowbox.rescanDir(dirId);
    if (!res) {
      get().pushToast('无法重新扫描该目录（可能已移动或删除）', 'error');
      return;
    }
    const lib = await window.meowbox.loadLibrary();
    set({
      assets: lib.assets,
      folders: lib.folders,
      indexedDirs: lib.indexedDirs,
    });
    get().pushToast(
      `同步完成：新增 ${res.added.length} 张，移除失效 ${res.removedIds.length} 张`,
      'success'
    );
    if (res.added.length > 0) get().runMetadataExtraction();
  },

  pasteClipboardImage: async (dataUrl, placeOnCanvasAt = null) => {
    const targetFolderId = get().activeFolderId;
    const asset = await window.meowbox.saveClipboardImage(dataUrl, targetFolderId);
    if (!asset) {
      get().pushToast('剪贴板中没有可用的图片');
      return null;
    }
    set((s) => ({ assets: [asset, ...s.assets], selectedAssetIds: [asset.id] }));
    if (placeOnCanvasAt || get().viewMode === 'canvas') {
      get().addAssetsToCanvas([asset], placeOnCanvasAt ?? undefined);
    }
    get().pushToast('已从剪贴板粘贴图片', 'success');
    get().runMetadataExtraction();
    return asset;
  },

  removeAssets: async (ids, deleteFromDisk) => {
    if (ids.length === 0) return;
    const res = await window.meowbox.removeAssets(ids, deleteFromDisk);
    const removedSet = new Set(res.removedIds);
    set((s) => ({
      assets: s.assets.filter((a) => !removedSet.has(a.id)),
      selectedAssetIds: s.selectedAssetIds.filter((id) => !removedSet.has(id)),
      lightboxAssetId:
        s.lightboxAssetId && removedSet.has(s.lightboxAssetId) ? null : s.lightboxAssetId,
    }));
    if (res.failedPaths.length > 0) {
      get().pushToast(`已移除 ${res.removedIds.length} 项，但 ${res.failedPaths.length} 个文件移至回收站失败`, 'error');
    } else {
      get().pushToast(
        deleteFromDisk
          ? `已将 ${res.removedIds.length} 项移至回收站`
          : `已从图库移除 ${res.removedIds.length} 项（本地文件已保留）`,
        'success'
      );
    }
  },

  updateAsset: (id, patch) => {
    set((s) => ({
      assets: s.assets.map((a) => (a.id === id ? { ...a, ...patch } : a)),
    }));
    scheduleSaveLibrary(get);
  },

  batchUpdateAssets: (ids, updater) => {
    const idSet = new Set(ids);
    set((s) => ({
      assets: s.assets.map((a) => (idSet.has(a.id) ? updater(a) : a)),
    }));
    scheduleSaveLibrary(get);
  },

  toggleFavoriteAssets: (ids, forceValue) => {
    if (ids.length === 0) return;
    get().batchUpdateAssets(ids, (asset) => ({
      ...asset,
      favorite: forceValue !== undefined ? forceValue : !asset.favorite,
    }));
  },

  addTagToAssets: (ids, rawTag, color) => {
    const tag = rawTag.trim().replace(/^#/, '');
    if (!tag) return;
    const s = get();
    const existingColor = s.tagColors[tag];
    if (color || !existingColor) {
      set((st) => ({
        tagColors: {
          ...st.tagColors,
          [tag]: color || existingColor || getDefaultTagColor(tag),
        },
      }));
    }
    if (ids.length === 0) {
      scheduleSaveLibrary(get);
      return;
    }
    get().batchUpdateAssets(ids, (asset) => {
      if (asset.tags.includes(tag)) return asset;
      return { ...asset, tags: [...asset.tags, tag] };
    });
  },

  removeTagFromAssets: (ids, tag) => {
    if (ids.length === 0) return;
    get().batchUpdateAssets(ids, (asset) => ({
      ...asset,
      tags: asset.tags.filter((t) => t !== tag),
    }));
  },

  setTagColor: (tag, color) => {
    set((st) => ({
      tagColors: {
        ...st.tagColors,
        [tag]: color,
      },
    }));
    scheduleSaveLibrary(get);
  },

  getTagColor: (tag) => {
    return get().tagColors[tag] || getDefaultTagColor(tag);
  },

  setTagStampMode: (enabled) => {
    set((s) => ({
      tagStampMode: enabled,
      activeStampTag: enabled ? s.activeStampTag : null,
    }));
  },

  setActiveStampTag: (tag) => {
    set({ activeStampTag: tag });
  },

  createTag: (rawTag, color) => {
    const tag = rawTag.trim().replace(/^#/, '');
    if (!tag) return null;
    set((s) => ({
      tagColors: {
        ...s.tagColors,
        [tag]: color || s.tagColors[tag] || getDefaultTagColor(tag),
      },
    }));
    scheduleSaveLibrary(get);
    return tag;
  },

  renameTag: (oldTag, newRawTag) => {
    const newTag = newRawTag.trim().replace(/^#/, '');
    if (!newTag || newTag === oldTag) return;
    set((s) => {
      const nextColors = { ...s.tagColors };
      const oldColor = nextColors[oldTag] || getDefaultTagColor(oldTag);
      delete nextColors[oldTag];
      if (!nextColors[newTag]) nextColors[newTag] = oldColor;

      return {
        tagColors: nextColors,
        assets: s.assets.map((a) => {
          if (!a.tags.includes(oldTag)) return a;
          const replaced = a.tags.map((t) => (t === oldTag ? newTag : t));
          return { ...a, tags: Array.from(new Set(replaced)) };
        }),
        tagFilters: s.tagFilters.map((t) => (t === oldTag ? newTag : t)),
        activeStampTag: s.activeStampTag === oldTag ? newTag : s.activeStampTag,
      };
    });
    scheduleSaveLibrary(get);
  },

  deleteTag: (tag) => {
    set((s) => {
      const nextColors = { ...s.tagColors };
      delete nextColors[tag];
      return {
        tagColors: nextColors,
        assets: s.assets.map((a) =>
          a.tags.includes(tag) ? { ...a, tags: a.tags.filter((t) => t !== tag) } : a
        ),
        tagFilters: s.tagFilters.filter((t) => t !== tag),
        activeStampTag: s.activeStampTag === tag ? null : s.activeStampTag,
      };
    });
    scheduleSaveLibrary(get);
  },

  stampToggleTagOnAsset: (assetId, tag) => {
    if (!tag) return;
    set((s) => ({
      assets: s.assets.map((a) => {
        if (a.id !== assetId) return a;
        const has = a.tags.includes(tag);
        return {
          ...a,
          tags: has ? a.tags.filter((t) => t !== tag) : [...a.tags, tag],
        };
      }),
    }));
    scheduleSaveLibrary(get);
  },

  assignAssetsToFolder: (ids, folderId, add = true) => {
    if (ids.length === 0) return;
    get().batchUpdateAssets(ids, (asset) => {
      const has = asset.folderIds.includes(folderId);
      if (add && !has) return { ...asset, folderIds: [...asset.folderIds, folderId] };
      if (!add && has) return { ...asset, folderIds: asset.folderIds.filter((f) => f !== folderId) };
      return asset;
    });
  },

  createFolder: (name, parentId = null) => {
    const folder: Folder = {
      id: uid('folder'),
      name: name.trim() || '新建文件夹',
      parentId,
      createdAt: Date.now(),
    };
    set((s) => ({ folders: [...s.folders, folder] }));
    scheduleSaveLibrary(get);
    return folder;
  },

  renameFolder: (id, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      folders: s.folders.map((f) => (f.id === id ? { ...f, name: trimmed } : f)),
    }));
    scheduleSaveLibrary(get);
  },

  deleteFolder: (id, removeAssets = false) => {
    const s = get();
    const folderName = s.folders.find((f) => f.id === id)?.name || '文件夹';
    // Collect folder + all descendants
    const toRemove = new Set<string>([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of s.folders) {
        if (f.parentId && toRemove.has(f.parentId) && !toRemove.has(f.id)) {
          toRemove.add(f.id);
          changed = true;
        }
      }
    }

    const removedIndexedDirIds = new Set<string>(
      s.indexedDirs.filter((d) => toRemove.has(d.folderId)).map((d) => d.id)
    );

    const removedAssetIds = new Set<string>();
    if (removeAssets) {
      for (const a of s.assets) {
        const fromRemovedIndex = Boolean(a.indexedDirId && removedIndexedDirIds.has(a.indexedDirId));
        const onlyInRemovedFolders =
          a.folderIds.some((fid) => toRemove.has(fid)) &&
          a.folderIds.every((fid) => toRemove.has(fid));
        if (fromRemovedIndex || onlyInRemovedFolders) {
          removedAssetIds.add(a.id);
        }
      }
    }

    set((st) => ({
      folders: st.folders.filter((f) => !toRemove.has(f.id)),
      indexedDirs: st.indexedDirs.filter((d) => !removedIndexedDirIds.has(d.id)),
      assets: (removeAssets ? st.assets.filter((a) => !removedAssetIds.has(a.id)) : st.assets).map(
        (a) => ({
          ...a,
          folderIds: a.folderIds.filter((fid) => !toRemove.has(fid)),
        })
      ),
      selectedAssetIds: st.selectedAssetIds.filter((aid) => !removedAssetIds.has(aid)),
      lastSelectedAssetId:
        st.lastSelectedAssetId && removedAssetIds.has(st.lastSelectedAssetId)
          ? null
          : st.lastSelectedAssetId,
      lightboxAssetId:
        st.lightboxAssetId && removedAssetIds.has(st.lightboxAssetId) ? null : st.lightboxAssetId,
      activeFolderId:
        st.activeFolderId && toRemove.has(st.activeFolderId) ? null : st.activeFolderId,
    }));

    scheduleSaveLibrary(get);
    flushPendingSaves();

    if (removeAssets && removedAssetIds.size > 0) {
      get().pushToast(
        `已移除文件夹「${folderName}」及 ${removedAssetIds.size} 张图库素材（硬盘原文件已保留）`,
        'success'
      );
    } else if (removeAssets) {
      get().pushToast(`已删除文件夹「${folderName}」`, 'info');
    } else {
      get().pushToast(`已删除文件夹「${folderName}」，原图片已保留在图库中`, 'info');
    }
  },

  removeIndexedDir: (dirId) => {
    const s = get();
    const dir = s.indexedDirs.find((d) => d.id === dirId);
    if (!dir) return;

    const toRemove = new Set<string>();
    if (dir.folderId) toRemove.add(dir.folderId);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of s.folders) {
        if (f.parentId && toRemove.has(f.parentId) && !toRemove.has(f.id)) {
          toRemove.add(f.id);
          changed = true;
        }
      }
    }

    const removedAssetIds = new Set<string>();
    for (const a of s.assets) {
      const belongsToDir = a.indexedDirId === dir.id;
      const onlyInRemovedFolders =
        a.folderIds.some((fid) => toRemove.has(fid)) &&
        a.folderIds.every((fid) => toRemove.has(fid));
      if (belongsToDir || onlyInRemovedFolders) {
        removedAssetIds.add(a.id);
      }
    }

    set((st) => ({
      indexedDirs: st.indexedDirs.filter((d) => d.id !== dir.id),
      folders: st.folders.filter((f) => !toRemove.has(f.id)),
      assets: st.assets
        .filter((a) => !removedAssetIds.has(a.id))
        .map((a) => ({
          ...a,
          folderIds: a.folderIds.filter((fid) => !toRemove.has(fid)),
        })),
      selectedAssetIds: st.selectedAssetIds.filter((aid) => !removedAssetIds.has(aid)),
      lastSelectedAssetId:
        st.lastSelectedAssetId && removedAssetIds.has(st.lastSelectedAssetId)
          ? null
          : st.lastSelectedAssetId,
      lightboxAssetId:
        st.lightboxAssetId && removedAssetIds.has(st.lightboxAssetId) ? null : st.lightboxAssetId,
      activeFolderId:
        st.activeFolderId && toRemove.has(st.activeFolderId) ? null : st.activeFolderId,
    }));

    scheduleSaveLibrary(get);
    flushPendingSaves();

    get().pushToast(
      `已移除索引目录「${dir.name}」及 ${removedAssetIds.size} 张图库素材（硬盘原文件已保留）`,
      'success'
    );
  },

  selectAsset: (id, mode = 'single', orderedIds = []) => {
    const s = get();
    if (mode === 'toggle') {
      const exists = s.selectedAssetIds.includes(id);
      const next = exists
        ? s.selectedAssetIds.filter((x) => x !== id)
        : [...s.selectedAssetIds, id];
      set({ selectedAssetIds: next, lastSelectedAssetId: id });
    } else if (mode === 'range' && s.lastSelectedAssetId && orderedIds.length > 0) {
      const a = orderedIds.indexOf(s.lastSelectedAssetId);
      const b = orderedIds.indexOf(id);
      if (a >= 0 && b >= 0) {
        const [start, end] = a < b ? [a, b] : [b, a];
        const range = orderedIds.slice(start, end + 1);
        set({ selectedAssetIds: range });
      } else {
        set({ selectedAssetIds: [id], lastSelectedAssetId: id });
      }
    } else {
      set({ selectedAssetIds: [id], lastSelectedAssetId: id });
    }
  },

  clearAssetSelection: () => set({ selectedAssetIds: [] }),

  openLightbox: (assetId, fromBoard = false) =>
    set({ lightboxAssetId: assetId, lightboxFromBoard: fromBoard }),
  closeLightbox: () => set({ lightboxAssetId: null, lightboxFromBoard: false }),

  locateAssetInLibrary: (assetId) => {
    get().ensurePaneOpen('library');
    set({
      smartView: 'all',
      activeFolderId: null,
      tagFilters: [],
      favoritesOnly: false,
      excludedFileTypes: [],
      searchQuery: '',
      selectedAssetIds: [assetId],
      lastSelectedAssetId: assetId,
    });
  },

  runMetadataExtraction: async () => {
    if (extractionRunning) return;
    extractionRunning = true;
    try {
      let processedCount = 0;
      const maxPerSession = 200;
      while (processedCount < maxPerSession) {
        const pending = get().assets.filter(
          (a) =>
            a.mediaType !== 'video' &&
            (a.colors.length === 0 || a.width === 0 || a.height === 0)
        );
        if (pending.length === 0) break;

        const batch = pending.slice(0, 2);
        let updatedAny = false;
        const updates = new Map<string, { width: number; height: number; colors: string[] }>();

        await Promise.all(
          batch.map(async (asset) => {
            const url = asset.hasThumb ? getThumbUrl(asset) : getMediaUrl(asset.filePath);
            const meta = await extractImageMetadata(url);
            if (meta.colors.length > 0 || meta.width > 0) {
              updates.set(asset.id, meta);
              updatedAny = true;
            } else {
              // Avoid infinite loop for broken image
              updates.set(asset.id, {
                width: asset.width || -1,
                height: asset.height || -1,
                colors: ['#2a2a30'],
              });
            }
          })
        );

        processedCount += batch.length;

        set((s) => ({
          assets: s.assets.map((a) => {
            const u = updates.get(a.id);
            if (!u) return a;
            return {
              ...a,
              width: a.width > 0 ? a.width : Math.max(0, u.width),
              height: a.height > 0 ? a.height : Math.max(0, u.height),
              colors: a.colors.length > 0 ? a.colors : u.colors,
            };
          }),
        }));

        if (updatedAny) {
          scheduleBgSaveLibrary(get);
        }

        // Yield generously to UI thread so scrolling and dragging never stutter
        await new Promise((r) => setTimeout(r, 180));
        if (pending.length <= 2) break;
      }
    } finally {
      extractionRunning = false;
    }
  },

  // Board management
  openBoard: async (boardId) => {
    const current = get().activeBoard;
    if (current) {
      await window.meowbox.saveBoard(current);
    }
    const loaded = await window.meowbox.loadBoard(boardId);
    const meta = get().boardsMeta.find((b) => b.id === boardId);
    if (loaded) {
      set({
        activeBoard: loaded,
        selectedItemIds: [],
        editingNodeId: null,
        historyPast: [],
        historyFuture: [],
      });
    } else if (meta) {
      set({
        activeBoard: {
          id: meta.id,
          name: meta.name,
          viewport: { x: 0, y: 0, zoom: 1 },
          items: [],
          updatedAt: Date.now(),
        },
        selectedItemIds: [],
        editingNodeId: null,
        historyPast: [],
        historyFuture: [],
      });
    }
  },

  createBoard: async (name) => {
    const count = get().boardsMeta.length;
    const id = uid('board');
    const board: BoardData = {
      id,
      name: name?.trim() || `灵感画布 ${count + 1}`,
      viewport: { x: 0, y: 0, zoom: 1 },
      items: [],
      updatedAt: Date.now(),
    };
    await window.meowbox.saveBoard(board);
    const meta: BoardMeta = {
      id: board.id,
      name: board.name,
      updatedAt: board.updatedAt,
      itemCount: 0,
    };
    set((s) => ({
      boardsMeta: [...s.boardsMeta, meta],
      activeBoard: board,
      selectedItemIds: [],
      historyPast: [],
      historyFuture: [],
      viewMode: s.viewMode === 'library' ? 'split' : s.viewMode,
    }));
    scheduleSaveLibrary(get);
    get().pushToast(`已创建画布「${board.name}」`, 'success');
  },

  renameBoard: async (boardId, name) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    set((s) => ({
      boardsMeta: s.boardsMeta.map((b) =>
        b.id === boardId ? { ...b, name: trimmed, updatedAt: Date.now() } : b
      ),
      activeBoard:
        s.activeBoard && s.activeBoard.id === boardId
          ? { ...s.activeBoard, name: trimmed, updatedAt: Date.now() }
          : s.activeBoard,
    }));
    const active = get().activeBoard;
    if (active && active.id === boardId) {
      await window.meowbox.saveBoard(active);
    } else {
      const loaded = await window.meowbox.loadBoard(boardId);
      if (loaded) await window.meowbox.saveBoard({ ...loaded, name: trimmed });
    }
    scheduleSaveLibrary(get);
  },

  duplicateBoard: async (boardId) => {
    const source =
      get().activeBoard?.id === boardId
        ? get().activeBoard
        : await window.meowbox.loadBoard(boardId);
    if (!source) return;
    const id = uid('board');
    const copy: BoardData = {
      ...source,
      id,
      name: `${source.name} 副本`,
      items: source.items.map((it) => ({ ...it, id: uid(it.type) })),
      updatedAt: Date.now(),
    };
    await window.meowbox.saveBoard(copy);
    set((s) => ({
      boardsMeta: [
        ...s.boardsMeta,
        {
          id: copy.id,
          name: copy.name,
          updatedAt: copy.updatedAt,
          itemCount: copy.items.length,
        },
      ],
      activeBoard: copy,
      selectedItemIds: [],
      historyPast: [],
      historyFuture: [],
    }));
    scheduleSaveLibrary(get);
    get().pushToast(`已复制画布「${copy.name}」`, 'success');
  },

  deleteBoard: async (boardId) => {
    const list = get().boardsMeta;
    if (list.length <= 1) {
      get().pushToast('至少需要保留一个画布');
      return;
    }
    await window.meowbox.deleteBoard(boardId);
    const remaining = list.filter((b) => b.id !== boardId);
    set({ boardsMeta: remaining });
    if (get().activeBoard?.id === boardId) {
      await get().openBoard(remaining[0].id);
    }
    scheduleSaveLibrary(get);
  },

  // Canvas editing
  setViewport: (viewport) => {
    set((s) => {
      if (!s.activeBoard) return s;
      return {
        activeBoard: { ...s.activeBoard, viewport },
      };
    });
    scheduleSaveBoard(get);
  },

  setSelectedItemIds: (selectedItemIds) => set({ selectedItemIds }),
  setEditingNodeId: (editingNodeId) => set({ editingNodeId }),

  pushHistory: () => {
    const board = get().activeBoard;
    if (!board) return;
    const snapshot = board.items.map((it) => ({ ...it }));
    set((s) => ({
      historyPast: [...s.historyPast.slice(-(MAX_HISTORY - 1)), snapshot],
      historyFuture: [],
    }));
  },

  undo: () => {
    const s = get();
    if (!s.activeBoard || s.historyPast.length === 0) return;
    const prev = s.historyPast[s.historyPast.length - 1];
    const currentSnap = s.activeBoard.items.map((it) => ({ ...it }));
    set({
      activeBoard: { ...s.activeBoard, items: prev, updatedAt: Date.now() },
      historyPast: s.historyPast.slice(0, -1),
      historyFuture: [currentSnap, ...s.historyFuture.slice(0, MAX_HISTORY - 1)],
      selectedItemIds: [],
    });
    scheduleSaveBoard(get);
  },

  redo: () => {
    const s = get();
    if (!s.activeBoard || s.historyFuture.length === 0) return;
    const next = s.historyFuture[0];
    const currentSnap = s.activeBoard.items.map((it) => ({ ...it }));
    set({
      activeBoard: { ...s.activeBoard, items: next, updatedAt: Date.now() },
      historyPast: [...s.historyPast.slice(-(MAX_HISTORY - 1)), currentSnap],
      historyFuture: s.historyFuture.slice(1),
      selectedItemIds: [],
    });
    scheduleSaveBoard(get);
  },

  addAssetsToCanvas: (assetsToAdd, worldCenter) => {
    const s = get();
    if (!s.activeBoard || assetsToAdd.length === 0) return;
    get().pushHistory();

    let z = getNextZIndex(s.activeBoard.items);
    const vp = s.activeBoard.viewport;
    // Default spawn center near viewport center
    const baseX = worldCenter ? worldCenter.x : (420 - vp.x) / vp.zoom;
    const baseY = worldCenter ? worldCenter.y : (280 - vp.y) / vp.zoom;

    const newItems: ImageCanvasItem[] = [];
    const cols = Math.ceil(Math.sqrt(assetsToAdd.length));
    const cellGap = 24;

    assetsToAdd.forEach((asset, idx) => {
      const natW = asset.width > 0 ? asset.width : 800;
      const natH = asset.height > 0 ? asset.height : 600;
      const targetMax = 320;
      const scale = Math.min(1, targetMax / Math.max(natW, natH));
      const w = Math.max(80, Math.round(natW * scale));
      const h = Math.max(60, Math.round(natH * scale));

      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const offsetX =
        assetsToAdd.length === 1 ? -w / 2 : (col - (cols - 1) / 2) * (targetMax + cellGap) - w / 2;
      const offsetY =
        assetsToAdd.length === 1
          ? -h / 2
          : (row - (Math.ceil(assetsToAdd.length / cols) - 1) / 2) * (targetMax * 0.85 + cellGap) -
            h / 2;

      newItems.push({
        id: uid('img'),
        type: 'image',
        assetId: asset.id,
        filePath: asset.filePath,
        name: asset.name,
        mediaType: asset.mediaType,
        x: Math.round(baseX + offsetX),
        y: Math.round(baseY + offsetY),
        width: w,
        height: h,
        naturalWidth: natW,
        naturalHeight: natH,
        rotation: 0,
        zIndex: z++,
        flipX: false,
        flipY: false,
        grayscale: false,
        opacity: 1,
        locked: false,
      });
    });

    const mergedItems = [...s.activeBoard.items, ...newItems];
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: mergedItems, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: mergedItems.length, updatedAt: Date.now() } : b
      ),
      selectedItemIds: newItems.map((i) => i.id),
    }));
    scheduleSaveBoard(get);
  },

  addNoteToCanvas: (worldPos) => {
    const s = get();
    if (!s.activeBoard) return;
    get().pushHistory();
    const vp = s.activeBoard.viewport;
    const x = worldPos ? worldPos.x - 120 : (420 - vp.x) / vp.zoom - 120;
    const y = worldPos ? worldPos.y - 55 : (280 - vp.y) / vp.zoom - 55;
    const note: NoteCanvasItem = {
      id: uid('note'),
      type: 'note',
      x: Math.round(x),
      y: Math.round(y),
      width: 240,
      height: 110,
      rotation: 0,
      zIndex: getNextZIndex(s.activeBoard.items),
      text: '',
      bgColor: '#1e1e24',
      bgOpacity: 0,
      textColor: '#ffffff',
      fontSize: 16,
      locked: false,
    };
    const merged = [...s.activeBoard.items, note];
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: merged, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: merged.length } : b
      ),
      selectedItemIds: [note.id],
      editingNodeId: note.id,
    }));
    scheduleSaveBoard(get);
  },

  addFrameToCanvas: (worldPos) => {
    const s = get();
    if (!s.activeBoard) return;
    get().pushHistory();
    const vp = s.activeBoard.viewport;
    const x = worldPos ? worldPos.x - 240 : (420 - vp.x) / vp.zoom - 240;
    const y = worldPos ? worldPos.y - 170 : (280 - vp.y) / vp.zoom - 170;
    const frame: FrameCanvasItem = {
      id: uid('frame'),
      type: 'frame',
      x: Math.round(x),
      y: Math.round(y),
      width: 480,
      height: 340,
      rotation: 0,
      zIndex: getMinZIndex(s.activeBoard.items),
      title: '参考分组',
      color: '#6e7bf2',
      locked: false,
    };
    const merged = [...s.activeBoard.items, frame];
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: merged, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: merged.length } : b
      ),
      selectedItemIds: [frame.id],
    }));
    scheduleSaveBoard(get);
  },

  addPaletteToCanvas: (colors, title, worldPos) => {
    const s = get();
    if (!s.activeBoard) return;

    let finalColors = colors && colors.length > 0 ? colors : [];
    let finalTitle = title || '色卡';
    if (finalColors.length === 0) {
      if (s.selectedItemIds.length > 0) {
        const node = s.activeBoard.items.find(
          (i) => i.id === s.selectedItemIds[0] && i.type === 'image'
        );
        if (node && node.type === 'image') {
          const asset = s.assets.find((a) => a.id === node.assetId);
          if (asset && asset.colors.length > 0) {
            finalColors = [...asset.colors];
            if (!title) finalTitle = `${asset.name.slice(0, 12)} 主色`;
          }
        }
      }
      if (finalColors.length === 0 && s.selectedAssetIds.length > 0) {
        const asset = s.assets.find((a) => a.id === s.selectedAssetIds[0]);
        if (asset && asset.colors.length > 0) {
          finalColors = [...asset.colors];
          if (!title) finalTitle = `${asset.name.slice(0, 12)} 主色`;
        }
      }
      if (finalColors.length === 0) {
        finalColors = ['#202024', '#6e7bf2', '#e5484d', '#f5a623', '#30a46c'];
        if (!title) finalTitle = '自定义色卡';
      }
    }

    get().pushHistory();
    const vp = s.activeBoard.viewport;
    const width = Math.max(180, finalColors.length * 46 + 16);
    const height = 92;
    const x = worldPos ? worldPos.x - width / 2 : (420 - vp.x) / vp.zoom - width / 2;
    const y = worldPos ? worldPos.y - height / 2 : (280 - vp.y) / vp.zoom - height / 2;

    const paletteItem: PaletteCanvasItem = {
      id: uid('pal'),
      type: 'palette',
      x: Math.round(x),
      y: Math.round(y),
      width,
      height,
      rotation: 0,
      zIndex: getNextZIndex(s.activeBoard.items),
      title: finalTitle,
      colors: finalColors,
      layout: 'horizontal',
      locked: false,
    };

    const merged = [...s.activeBoard.items, paletteItem];
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: merged, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: merged.length } : b
      ),
      selectedItemIds: [paletteItem.id],
    }));
    scheduleSaveBoard(get);
    get().pushToast(`已添加色卡「${finalTitle}」到画布`, 'success');
  },

  updateCanvasItems: (updater, recordHistory = false) => {
    const s = get();
    if (!s.activeBoard) return;
    if (recordHistory) get().pushHistory();
    const next = updater(s.activeBoard.items);
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: next, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: next.length } : b
      ),
    }));
    scheduleSaveBoard(get);
  },

  deleteSelectedCanvasItems: () => {
    const s = get();
    if (!s.activeBoard || s.selectedItemIds.length === 0) return;
    const sel = new Set(s.selectedItemIds);
    const unlockedCount = s.activeBoard.items.filter((i) => sel.has(i.id) && !i.locked).length;
    if (unlockedCount === 0) {
      get().pushToast('选中的元素已锁定，按 L 解锁后再删除');
      return;
    }
    get().pushHistory();
    const remaining = s.activeBoard.items.filter((it) => !sel.has(it.id) || it.locked);
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: remaining, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: remaining.length } : b
      ),
      selectedItemIds: [],
    }));
    scheduleSaveBoard(get);
  },

  bringToFront: (ids) => {
    const idSet = new Set(ids);
    get().updateCanvasItems((items) => {
      let z = getNextZIndex(items);
      return items.map((it) => (idSet.has(it.id) ? { ...it, zIndex: z++ } : it));
    }, true);
  },

  sendToBack: (ids) => {
    const idSet = new Set(ids);
    get().updateCanvasItems((items) => {
      let z = getMinZIndex(items) - ids.length;
      return items.map((it) => (idSet.has(it.id) ? { ...it, zIndex: z++ } : it));
    }, true);
  },

  flipSelectedItems: (axis) => {
    const sel = new Set(get().selectedItemIds);
    if (sel.size === 0) return;
    get().updateCanvasItems(
      (items) =>
        items.map((it) => {
          if (!sel.has(it.id) || it.type !== 'image' || it.locked) return it;
          return axis === 'x' ? { ...it, flipX: !it.flipX } : { ...it, flipY: !it.flipY };
        }),
      true
    );
  },

  toggleGrayscaleSelectedItems: () => {
    const sel = new Set(get().selectedItemIds);
    if (sel.size === 0) {
      get().toggleGlobalGrayscale();
      return;
    }
    get().updateCanvasItems(
      (items) =>
        items.map((it) => {
          if (!sel.has(it.id) || it.type !== 'image') return it;
          return { ...it, grayscale: !it.grayscale };
        }),
      true
    );
  },

  toggleLockSelectedItems: () => {
    const sel = new Set(get().selectedItemIds);
    if (sel.size === 0) return;
    get().updateCanvasItems(
      (items) =>
        items.map((it) => (sel.has(it.id) ? { ...it, locked: !it.locked } : it)),
      true
    );
  },

  resetSelectedTransform: () => {
    const sel = new Set(get().selectedItemIds);
    if (sel.size === 0) return;
    get().updateCanvasItems(
      (items) =>
        items.map((it) => {
          if (!sel.has(it.id) || it.locked) return it;
          if (it.type === 'image') {
            const ratio =
              it.naturalWidth > 0 && it.naturalHeight > 0
                ? it.naturalHeight / it.naturalWidth
                : it.height / Math.max(1, it.width);
            return {
              ...it,
              rotation: 0,
              flipX: false,
              flipY: false,
              opacity: 1,
              grayscale: false,
              crop: undefined,
              gridOverlay: undefined,
              notan: undefined,
              height: Math.max(40, Math.round(it.width * ratio)),
            };
          }
          return { ...it, rotation: 0 };
        }),
      true
    );
  },

  duplicateNodeAsNotan: (itemId) => {
    const s = get();
    if (!s.activeBoard) return;
    const orig = s.activeBoard.items.find((it) => it.id === itemId && it.type === 'image');
    if (!orig || orig.type !== 'image' || orig.mediaType === 'video') return;
    get().pushHistory();
    const copy: ImageCanvasItem = {
      ...orig,
      id: uid('img'),
      x: Math.round(orig.x + orig.width + 16),
      y: Math.round(orig.y),
      zIndex: getNextZIndex(s.activeBoard.items),
      locked: false,
      notan: {
        enabled: true,
        levels: 2,
        thresholds: defaultThresholdsForLevels(2),
        blur: 1.5,
        invert: false,
      },
    };
    const merged = [...s.activeBoard.items, copy];
    set((st) => ({
      activeBoard: st.activeBoard
        ? { ...st.activeBoard, items: merged, updatedAt: Date.now() }
        : null,
      boardsMeta: st.boardsMeta.map((b) =>
        b.id === st.activeBoard?.id ? { ...b, itemCount: merged.length, updatedAt: Date.now() } : b
      ),
      selectedItemIds: [copy.id],
    }));
    scheduleSaveBoard(get);
    get().pushToast('已在右侧生成黑白二分对比副本', 'success');
  },

  alignSelectedItems: (mode) => {
    const sel = new Set(get().selectedItemIds);
    if (sel.size < 2) return;
    get().updateCanvasItems((items) => {
      const target = items.filter((it) => sel.has(it.id));
      const aligned = new Map(alignItems(target, mode).map((it) => [it.id, it]));
      return items.map((it) => aligned.get(it.id) ?? it);
    }, true);
  },

  distributeSelectedItems: (axis) => {
    const sel = new Set(get().selectedItemIds);
    if (sel.size < 3) return;
    get().updateCanvasItems((items) => {
      const target = items.filter((it) => sel.has(it.id));
      const distributed = new Map(distributeItems(target, axis).map((it) => [it.id, it]));
      return items.map((it) => distributed.get(it.id) ?? it);
    }, true);
  },

  autoPackCanvasItems: (onlySelected = false) => {
    const sel = new Set(get().selectedItemIds);
    get().updateCanvasItems((items) => {
      if (onlySelected && sel.size > 1) {
        const target = items.filter((it) => sel.has(it.id));
        const packed = new Map(autoPackItems(target, 20).map((it) => [it.id, it]));
        return items.map((it) => packed.get(it.id) ?? it);
      }
      return autoPackItems(items, 24);
    }, true);
    get().pushToast('已自动整齐排列画布参考图');
  },
}));

export const DEFAULT_FILE_TYPE_KEYS = ['JPG', 'PNG', 'WEBP', 'GIF', 'PSD', 'VIDEO'] as const;

export function getAssetFileTypeKey(asset: Pick<LibraryAsset, 'ext' | 'mediaType'>): string {
  const upper = (asset.ext || '').toUpperCase().replace(/^\./, '');
  if (asset.mediaType === 'video' || upper === 'MP4' || upper === 'WEBM' || upper === 'MOV') {
    return 'VIDEO';
  }
  if (asset.mediaType === 'psd' || upper === 'PSD') {
    return 'PSD';
  }
  if (upper === 'JPEG') return 'JPG';
  return upper || 'OTHER';
}

export function getFileTypeLabel(key: string): string {
  if (key === 'VIDEO') return '视频';
  return key;
}

// Selector helper for filtered + sorted library assets
export function useFilteredAssets(): LibraryAsset[] {
  const assets = useAppStore((s) => s.assets);
  const smartView = useAppStore((s) => s.smartView);
  const activeFolderId = useAppStore((s) => s.activeFolderId);
  const folders = useAppStore((s) => s.folders);
  const tagFilters = useAppStore((s) => s.tagFilters);
  const favoritesOnly = useAppStore((s) => s.favoritesOnly);
  const excludedFileTypes = useAppStore((s) => s.excludedFileTypes);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const sortBy = useAppStore((s) => s.sortBy);
  const sortOrder = useAppStore((s) => s.sortOrder);

  let folderDescendantSet: Set<string> | null = null;
  if (activeFolderId) {
    folderDescendantSet = new Set([activeFolderId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) {
        if (f.parentId && folderDescendantSet.has(f.parentId) && !folderDescendantSet.has(f.id)) {
          folderDescendantSet.add(f.id);
          changed = true;
        }
      }
    }
  }

  const q = searchQuery.trim().toLowerCase();
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

  const filtered = assets.filter((asset) => {
    if (folderDescendantSet) {
      if (!asset.folderIds.some((fid) => folderDescendantSet!.has(fid))) return false;
    } else {
      if (smartView === 'uncategorized' && asset.folderIds.length > 0) return false;
      if (smartView === 'favorites' && !asset.favorite) return false;
      if (smartView === 'recent' && asset.addedAt < sevenDaysAgo) return false;
    }

    if (favoritesOnly && !asset.favorite) return false;

    if (excludedFileTypes.length > 0) {
      if (excludedFileTypes.includes(getAssetFileTypeKey(asset))) return false;
    }

    if (tagFilters.length > 0) {
      if (!tagFilters.every((t) => asset.tags.includes(t))) return false;
    }

    if (q) {
      if (!asset.name.toLowerCase().includes(q)) return false;
    }

    return true;
  });

  const dir = sortOrder === 'asc' ? 1 : -1;
  filtered.sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return a.name.localeCompare(b.name, 'zh-CN') * dir;
      case 'size':
        return (a.sizeBytes - b.sizeBytes) * dir;
      case 'dimensions':
        return (a.width * a.height - b.width * b.height) * dir;
      case 'addedAt':
      default:
        return (a.addedAt - b.addedAt) * dir;
    }
  });

  return filtered;
}
