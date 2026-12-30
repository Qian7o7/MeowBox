import type { ShortcutMap } from '../utils/shortcuts';
import type { WatermarkSettings } from '../utils/watermark';

export type ViewMode = 'library' | 'canvas' | 'split';

export type PaneId = 'library' | 'canvas' | 'timer';

export interface NotanConfig {
  enabled: boolean;
  levels: 2 | 3 | 4 | 5;
  thresholds: number[]; // length === levels - 1, ascending 0..255
  blur: number; // 0..12
  invert: boolean;
  compareSplit?: number; // undefined = full Notan; 0..1 = split curtain (left original, right notan)
}

export type SmartView = 'all' | 'uncategorized' | 'favorites' | 'recent';

export type LibraryLayout = 'masonry' | 'grid' | 'list';

export type MediaType = 'image' | 'video' | 'psd';

export interface CropRect {
  x: number; // 0..1 normalized
  y: number;
  width: number;
  height: number;
}

export type GridOverlayType = 'none' | 'thirds' | 'diagonals' | 'crosshair' | 'square';

export interface GridOverlayConfig {
  type: GridOverlayType;
  divisions?: number; // for square grid (e.g. 4, 6, 8, 12)
}

export interface DuplicateGroup {
  hash: string;
  sizeBytes: number;
  assetIds: string[];
}

export interface AppSettings {
  uiFontSize: number;
  minimizeToTray: boolean;
  boardsDir: string;
  imagesDir: string;
  defaultBoardsDir: string;
  defaultImagesDir: string;
  shortcuts: ShortcutMap;
  watermark: WatermarkSettings;
}

export type SortBy = 'addedAt' | 'name' | 'size' | 'dimensions';

export type SortOrder = 'asc' | 'desc';

export type NoteColor = 'dark' | 'amber' | 'blue' | 'green' | 'rose';

export interface LibraryAsset {
  id: string;
  name: string;
  filePath: string;
  sourceType: 'indexed' | 'managed';
  indexedDirId?: string;
  width: number;
  height: number;
  sizeBytes: number;
  ext: string;
  mediaType?: MediaType;
  folderIds: string[];
  tags: string[];
  favorite: boolean;
  rating?: number; // legacy optional field for backward compatibility
  colors: string[]; // up to 5 hex colors
  note: string;
  addedAt: number;
  modifiedAt: number;
  hasThumb?: boolean;
}

export interface Folder {
  id: string;
  name: string;
  parentId: string | null;
  color?: string;
  createdAt: number;
}

export interface IndexedDir {
  id: string;
  path: string;
  name: string;
  folderId: string;
  lastScannedAt: number;
  fileCount: number;
  autoWatch?: boolean;
}

export interface BoardMeta {
  id: string;
  name: string;
  updatedAt: number;
  itemCount: number;
}

export interface LibraryMetaPayload {
  version: number;
  assets: LibraryAsset[];
  folders: Folder[];
  indexedDirs: IndexedDir[];
  boardsMeta: BoardMeta[];
  tagColors?: Record<string, string>;
}

export interface ViewportState {
  x: number;
  y: number;
  zoom: number;
}

export interface BaseCanvasItem {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  locked: boolean;
}

export interface ImageCanvasItem extends BaseCanvasItem {
  type: 'image';
  assetId: string;
  filePath: string;
  name: string;
  mediaType?: MediaType;
  naturalWidth: number;
  naturalHeight: number;
  flipX: boolean;
  flipY: boolean;
  grayscale: boolean;
  opacity: number; // 0.1 .. 1
  crop?: CropRect;
  gridOverlay?: GridOverlayConfig;
  notan?: NotanConfig;
}

export interface NoteCanvasItem extends BaseCanvasItem {
  type: 'note';
  text: string;
  bgColor: string;
  bgOpacity: number; // 0..1 (0 = transparent)
  textColor: string;
  fontSize: number;
  color?: NoteColor; // legacy optional field
}

export interface FrameCanvasItem extends BaseCanvasItem {
  type: 'frame';
  rotation: 0;
  title: string;
  color: string;
}

export interface PaletteCanvasItem extends BaseCanvasItem {
  type: 'palette';
  title: string;
  colors: string[];
  layout: 'horizontal' | 'vertical';
}

export type CanvasItem = ImageCanvasItem | NoteCanvasItem | FrameCanvasItem | PaletteCanvasItem;

export interface BoardData {
  id: string;
  name: string;
  viewport: ViewportState;
  items: CanvasItem[];
  updatedAt: number;
}

export interface ToastMessage {
  id: string;
  text: string;
  type?: 'info' | 'success' | 'error';
}

export interface ImportResult {
  added: LibraryAsset[];
  foldersAdded: Folder[];
  indexedDir?: IndexedDir;
  skipped: number;
  errors: string[];
}

export interface RescanResult {
  added: LibraryAsset[];
  removedIds: string[];
  foldersAdded: Folder[];
  indexedDir: IndexedDir;
}

export interface IndexProgress {
  active: boolean;
  processed: number;
  total: number;
  label: string;
}

export interface UrlImportOptions {
  maxCount: number;
  createFolder: boolean;
  createBoard: boolean;
  folderName?: string;
}

export interface UrlImportResult {
  addedCount: number;
  failedCount: number;
  folderName: string;
  folderId: string | null;
  boardId: string | null;
  error?: string;
}

export interface MeowBoxAPI {
  // Window controls
  minimize: () => Promise<void>;
  maximize: () => Promise<void>;
  close: () => Promise<void>;
  isMaximized: () => Promise<boolean>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  setWindowOpacity: (opacity: number) => Promise<number>;
  setClickThrough: (enabled: boolean) => Promise<boolean>;
  onClickThroughChanged: (cb: (enabled: boolean) => void) => () => void;
  onMaximizedChanged: (cb: (isMax: boolean) => void) => () => void;
  onIndexProgress: (cb: (progress: IndexProgress) => void) => () => void;
  onDirSynced: (cb: (info: { dirName: string; added: number; removed: number }) => void) => () => void;

  // Library
  loadLibrary: () => Promise<LibraryMetaPayload>;
  saveLibraryMeta: (payload: LibraryMetaPayload) => Promise<void>;
  importFiles: (targetFolderId?: string | null) => Promise<ImportResult>;
  importPaths: (paths: string[], targetFolderId?: string | null) => Promise<ImportResult>;
  importImageUrls: (
    urls: string[],
    targetFolderId?: string | null,
    referer?: string
  ) => Promise<ImportResult>;
  importFromWebUrls: (input: string, options: UrlImportOptions) => Promise<UrlImportResult>;
  importImageBuffers: (
    items: { name: string; mime: string; bytes: Uint8Array }[],
    targetFolderId?: string | null
  ) => Promise<ImportResult>;
  startNativeDrag: (files: string[], iconPath?: string) => void;
  indexFolder: () => Promise<ImportResult | null>;
  rescanDir: (dirId: string) => Promise<RescanResult | null>;
  toggleDirAutoWatch: (dirId: string, enabled: boolean) => Promise<void>;
  findDuplicates: () => Promise<DuplicateGroup[]>;
  importPurFile: (
    filePath?: string
  ) => Promise<{ board: BoardData; addedCount: number; folderName: string } | null>;
  saveClipboardImage: (dataUrl?: string, targetFolderId?: string | null) => Promise<LibraryAsset | null>;
  removeAssets: (ids: string[], deleteFromDisk: boolean) => Promise<{ removedIds: string[]; failedPaths: string[] }>;
  revealInExplorer: (filePath: string) => Promise<void>;
  openPathExternal: (filePath: string) => Promise<boolean>;
  copyImageToClipboard: (filePath: string) => Promise<boolean>;
  copyFileToClipboard: (filePath: string) => Promise<boolean>;
  copyDataUrlToClipboard: (dataUrl: string) => Promise<boolean>;
  copyDataUrlAsFileToClipboard: (dataUrl: string, suggestedName: string) => Promise<boolean>;
  saveDataUrlPng: (dataUrl: string, suggestedName: string) => Promise<string | null>;
  generateThumb: (assetId: string, filePath: string) => Promise<boolean>;

  // Boards
  loadBoard: (boardId: string) => Promise<BoardData | null>;
  saveBoard: (board: BoardData) => Promise<void>;
  deleteBoard: (boardId: string) => Promise<void>;
  exportBoardPng: (dataUrl: string, suggestedName: string) => Promise<string | null>;

  // File helper (Electron v32+ webUtils)
  getPathForFile: (file: File) => string;

  // Settings & separate storage locations
  loadSettings: () => Promise<AppSettings>;
  saveSettings: (
    patch: Partial<Pick<AppSettings, 'uiFontSize' | 'minimizeToTray' | 'shortcuts' | 'watermark'>>
  ) => Promise<AppSettings>;
  chooseFolder: (title?: string) => Promise<string | null>;
  chooseWatermarkImage: () => Promise<string | null>;
  setBoardsDir: (
    newDir: string,
    migrate: boolean
  ) => Promise<{ settings: AppSettings; library: LibraryMetaPayload; migratedCount: number }>;
  setImagesDir: (
    newDir: string,
    migrate: boolean
  ) => Promise<{ settings: AppSettings; library: LibraryMetaPayload; migratedCount: number }>;
  openFolderPath: (dirPath: string) => Promise<void>;

  // Smoke test hook
  reportReady: (status: { ok: boolean; errors: string[] }) => void;
}

declare global {
  interface Window {
    meowbox: MeowBoxAPI;
  }
}
