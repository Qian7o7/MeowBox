import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type {
  AppSettings,
  BoardData,
  IndexProgress,
  LibraryMetaPayload,
  MeowBoxAPI,
  UrlImportOptions,
} from '../src/types/index.ts';

const api: MeowBoxAPI = {
  // Window controls
  minimize: () => ipcRenderer.invoke('window:minimize'),
  maximize: () => ipcRenderer.invoke('window:maximize'),
  close: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  setAlwaysOnTop: (flag: boolean) => ipcRenderer.invoke('window:setAlwaysOnTop', flag),
  setWindowOpacity: (opacity: number) => ipcRenderer.invoke('window:setOpacity', opacity),
  setClickThrough: (enabled: boolean) => ipcRenderer.invoke('window:setClickThrough', enabled),
  onClickThroughChanged: (cb: (enabled: boolean) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, enabled: boolean) => cb(enabled);
    ipcRenderer.on('window:click-through-changed', handler);
    return () => {
      ipcRenderer.removeListener('window:click-through-changed', handler);
    };
  },
  onMaximizedChanged: (cb: (isMax: boolean) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, isMax: boolean) => cb(isMax);
    ipcRenderer.on('window:maximized-changed', handler);
    return () => {
      ipcRenderer.removeListener('window:maximized-changed', handler);
    };
  },
  onIndexProgress: (cb: (progress: IndexProgress) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, progress: IndexProgress) => cb(progress);
    ipcRenderer.on('library:index-progress', handler);
    return () => {
      ipcRenderer.removeListener('library:index-progress', handler);
    };
  },
  onDirSynced: (cb: (info: { dirName: string; added: number; removed: number }) => void) => {
    const handler = (
      _event: Electron.IpcRendererEvent,
      info: { dirName: string; added: number; removed: number }
    ) => cb(info);
    ipcRenderer.on('library:dir-synced', handler);
    return () => {
      ipcRenderer.removeListener('library:dir-synced', handler);
    };
  },

  // Library
  loadLibrary: () => ipcRenderer.invoke('library:load'),
  saveLibraryMeta: (payload: LibraryMetaPayload) => ipcRenderer.invoke('library:saveMeta', payload),
  importFiles: (targetFolderId?: string | null) =>
    ipcRenderer.invoke('library:importFiles', targetFolderId ?? null),
  importPaths: (paths: string[], targetFolderId?: string | null) =>
    ipcRenderer.invoke('library:importPaths', paths, targetFolderId ?? null),
  importImageUrls: (urls: string[], targetFolderId?: string | null, referer?: string) =>
    ipcRenderer.invoke('library:importFromUrls', urls, targetFolderId ?? null, referer),
  importFromWebUrls: (input: string, options: UrlImportOptions) =>
    ipcRenderer.invoke('library:importFromWebUrls', input, options),
  importImageBuffers: (
    items: { name: string; mime: string; bytes: Uint8Array }[],
    targetFolderId?: string | null
  ) => ipcRenderer.invoke('library:importFromBuffers', items, targetFolderId ?? null),
  startNativeDrag: (files: string[], iconPath?: string) => {
    ipcRenderer.send('app:start-drag', { files, iconPath });
  },
  indexFolder: () => ipcRenderer.invoke('library:indexFolder'),
  rescanDir: (dirId: string) => ipcRenderer.invoke('library:rescanDir', dirId),
  toggleDirAutoWatch: (dirId: string, enabled: boolean) =>
    ipcRenderer.invoke('library:toggleDirAutoWatch', dirId, enabled),
  findDuplicates: () => ipcRenderer.invoke('library:findDuplicates'),
  importPurFile: (filePath?: string) => ipcRenderer.invoke('board:importPur', filePath),
  saveClipboardImage: (dataUrl?: string, targetFolderId?: string | null) =>
    ipcRenderer.invoke('library:saveClipboardImage', dataUrl ?? null, targetFolderId ?? null),
  removeAssets: (ids: string[], deleteFromDisk: boolean) =>
    ipcRenderer.invoke('library:removeAssets', ids, deleteFromDisk),
  revealInExplorer: (filePath: string) => ipcRenderer.invoke('library:revealInExplorer', filePath),
  openPathExternal: (filePath: string) => ipcRenderer.invoke('library:openExternal', filePath),
  copyImageToClipboard: (filePath: string) =>
    ipcRenderer.invoke('library:copyImageToClipboard', filePath),
  copyFileToClipboard: (filePath: string) =>
    ipcRenderer.invoke('library:copyFileToClipboard', filePath),
  copyDataUrlToClipboard: (dataUrl: string) =>
    ipcRenderer.invoke('library:copyDataUrlToClipboard', dataUrl),
  copyDataUrlAsFileToClipboard: (dataUrl: string, suggestedName: string) =>
    ipcRenderer.invoke('library:copyDataUrlAsFileToClipboard', dataUrl, suggestedName),
  saveDataUrlPng: (dataUrl: string, suggestedName: string) =>
    ipcRenderer.invoke('library:saveDataUrlPng', dataUrl, suggestedName),
  generateThumb: (assetId: string, filePath: string) =>
    ipcRenderer.invoke('library:generateThumb', assetId, filePath),

  // Boards
  loadBoard: (boardId: string) => ipcRenderer.invoke('board:load', boardId),
  saveBoard: (board: BoardData) => ipcRenderer.invoke('board:save', board),
  deleteBoard: (boardId: string) => ipcRenderer.invoke('board:delete', boardId),
  exportBoardPng: (dataUrl: string, suggestedName: string) =>
    ipcRenderer.invoke('board:exportPng', dataUrl, suggestedName),

  // File path helper for Electron v32+ drag & drop
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },

  // Settings & separate storage locations
  loadSettings: () => ipcRenderer.invoke('settings:load'),
  saveSettings: (
    patch: Partial<Pick<AppSettings, 'uiFontSize' | 'minimizeToTray' | 'shortcuts' | 'watermark'>>
  ) => ipcRenderer.invoke('settings:save', patch),
  chooseFolder: (title?: string) => ipcRenderer.invoke('settings:chooseFolder', title),
  chooseWatermarkImage: () => ipcRenderer.invoke('settings:chooseWatermarkImage'),
  setBoardsDir: (newDir: string, migrate: boolean) =>
    ipcRenderer.invoke('settings:setBoardsDir', newDir, migrate),
  setImagesDir: (newDir: string, migrate: boolean) =>
    ipcRenderer.invoke('settings:setImagesDir', newDir, migrate),
  openFolderPath: (dirPath: string) => ipcRenderer.invoke('settings:openFolder', dirPath),

  // Smoke test hook
  reportReady: (status: { ok: boolean; errors: string[] }) => {
    ipcRenderer.send('app:smoke-ready', status);
  },
};

contextBridge.exposeInMainWorld('meowbox', api);
