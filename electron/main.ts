import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  net,
  protocol,
  shell,
  Tray,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import {
  createId,
  normalizePathKey,
  PSD_EXTS,
  StorageManager,
  SUPPORTED_IMAGE_EXTS,
  VIDEO_EXTS,
} from './storage.ts';
import { ensurePsdPreview } from './psdPreview.ts';
import { ensurePlayableVideo, ensureVideoThumb } from './videoPreview.ts';
import { extractImagesFromPur } from './purImporter.ts';
import { fetchGenericUrlCandidates } from './urlImporter.ts';
import type {
  AppSettings,
  BoardData,
  Folder,
  ImageCanvasItem,
  ImportResult,
  IndexProgress,
  LibraryAsset,
  LibraryMetaPayload,
  RescanResult,
  UrlImportOptions,
  UrlImportResult,
} from '../src/types/index.ts';

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

function sendIndexProgress(progress: IndexProgress): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('library:index-progress', progress);
  }
}

function copyFilePathToWindowsClipboard(filePath: string): Promise<boolean> {
  return new Promise((resolve) => {
    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      resolve(false);
      return;
    }
    if (process.platform === 'win32') {
      const script =
        'Add-Type -AssemblyName System.Windows.Forms; $c = New-Object System.Collections.Specialized.StringCollection; [void]$c.Add($env:MEOWBOX_CLIP_FILE); [System.Windows.Forms.Clipboard]::SetFileDropList($c)';
      execFile(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-STA', '-Command', script],
        {
          env: { ...process.env, MEOWBOX_CLIP_FILE: resolved },
          windowsHide: true,
          timeout: 8000,
        },
        (err) => {
          resolve(!err);
        }
      );
      return;
    }
    resolve(false);
  });
}

function getShareTempDir(): string {
  const dir = path.join(app.getPath('temp'), 'meowbox-share');
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function pruneOldShareFiles(dir: string, maxKeep = 40): void {
  try {
    const files = fs
      .readdirSync(dir)
      .map((name) => {
        const full = path.join(dir, name);
        return { full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);
    for (let i = maxKeep; i < files.length; i++) {
      try {
        fs.unlinkSync(files[i].full);
      } catch {
        // ignore locked files
      }
    }
  } catch {
    // ignore
  }
}

const isSmokeTest = process.argv.includes('--smoke-test');

if (process.platform === 'win32') {
  app.setAppUserModelId('com.meowbox.desktop');
}

if (!isSmokeTest) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
  } else {
    app.on('second-instance', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (!mainWindow.isVisible()) mainWindow.show();
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });
  }
}

// Must be called BEFORE app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'meowbox-media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: false,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let storage: StorageManager;
let tray: Tray | null = null;
let isQuitting = false;
let isClickThrough = false;
const activeWatchers = new Map<string, fs.FSWatcher>();
const watchTimers = new Map<string, ReturnType<typeof setTimeout>>();
const rendererErrors: string[] = [];

function resolveBuildAsset(filename: string): string {
  const candidates = [
    path.join(app.getAppPath(), 'build', filename),
    path.join(__dirname, '../build', filename),
    path.join(process.cwd(), 'build', filename),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return candidates[0];
}

function updateTrayMenu(): void {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    {
      label: mainWindow?.isVisible() ? '隐藏窗口' : '显示 MeowBox',
      click: () => {
        if (!mainWindow) return;
        if (mainWindow.isVisible()) mainWindow.hide();
        else {
          mainWindow.show();
          mainWindow.focus();
        }
      },
    },
    {
      label: mainWindow?.isAlwaysOnTop() ? '取消窗口置顶' : '窗口置顶',
      click: () => {
        if (!mainWindow) return;
        mainWindow.setAlwaysOnTop(!mainWindow.isAlwaysOnTop(), 'floating');
        updateTrayMenu();
      },
    },
    ...(isClickThrough
      ? [
          {
            label: '关闭鼠标穿透 (Ctrl+Alt+P)',
            click: () => setClickThroughState(false),
          },
        ]
      : []),
    { type: 'separator' as const },
    {
      label: '退出 MeowBox',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function createTray(): void {
  if (isSmokeTest || tray) return;
  try {
    const trayIconPath = resolveBuildAsset('tray-icon.png');
    let img = fs.existsSync(trayIconPath)
      ? nativeImage.createFromPath(trayIconPath)
      : nativeImage.createEmpty();
    if (img.isEmpty()) {
      const fallbackIconPath = resolveBuildAsset('icon.png');
      if (fs.existsSync(fallbackIconPath)) {
        const full = nativeImage.createFromPath(fallbackIconPath);
        if (!full.isEmpty()) {
          img = full.resize({ width: 32, height: 32 });
        }
      }
    }
    tray = new Tray(img);
    tray.setToolTip('MeowBox');
    tray.on('click', () => {
      if (!mainWindow) return;
      if (mainWindow.isVisible()) {
        mainWindow.focus();
      } else {
        mainWindow.show();
        mainWindow.focus();
      }
      updateTrayMenu();
    });
    updateTrayMenu();
  } catch {
    // ignore tray creation error on restricted environments
  }
}

function setClickThroughState(enabled: boolean): boolean {
  isClickThrough = enabled;
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setIgnoreMouseEvents(enabled, { forward: true });
    mainWindow.webContents.send('window:click-through-changed', enabled);
  }
  if (enabled) {
    try {
      globalShortcut.register('CommandOrControl+Alt+P', () => {
        setClickThroughState(false);
      });
    } catch {
      // ignore if already registered
    }
  } else {
    try {
      globalShortcut.unregister('CommandOrControl+Alt+P');
    } catch {
      // ignore
    }
  }
  updateTrayMenu();
  return isClickThrough;
}

async function runSilentRescanDir(dirId: string): Promise<{ dirName: string; added: number; removed: number } | null> {
  const lib = storage.loadLibrary();
  const idxDir = lib.indexedDirs.find((d) => d.id === dirId);
  if (!idxDir || !fs.existsSync(idxDir.path)) return null;

  if (!lib.folders.some((f) => f.id === idxDir.folderId)) {
    const recreatedRoot: Folder = {
      id: idxDir.folderId,
      name: idxDir.name,
      parentId: null,
      createdAt: Date.now(),
    };
    lib.folders.push(recreatedRoot);
  }
  const folderLookup = storage.buildFolderLookup(lib.folders);
  const scan = await storage.scanDirectoryRecursiveAsync(
    idxDir.path,
    folderLookup,
    idxDir.folderId
  );

  for (const f of scan.foldersAdded) {
    lib.folders.push(f);
  }

  const foundSet = new Set(scan.files.map((f) => normalizePathKey(f.filePath)));
  const existingSet = new Set(lib.assets.map((a) => normalizePathKey(a.filePath)));

  let removedCount = 0;
  lib.assets = lib.assets.filter((asset) => {
    if (asset.indexedDirId === idxDir.id) {
      const key = normalizePathKey(asset.filePath);
      if (!foundSet.has(key) && !fs.existsSync(asset.filePath)) {
        removedCount++;
        return false;
      }
    }
    return true;
  });

  let addedCount = 0;
  for (const item of scan.files) {
    const key = normalizePathKey(item.filePath);
    if (existingSet.has(key)) continue;
    const asset = await storage.buildAssetFromPathAsync(item.filePath, {
      sourceType: 'indexed',
      indexedDirId: idxDir.id,
      folderIds: [item.folderId],
    });
    if (asset) {
      existingSet.add(key);
      lib.assets.unshift(asset);
      addedCount++;
    }
  }

  if (addedCount > 0 || removedCount > 0 || scan.foldersAdded.length > 0) {
    idxDir.lastScannedAt = Date.now();
    idxDir.fileCount = scan.files.length;
    await storage.saveLibraryAsync(lib);
    return { dirName: idxDir.name, added: addedCount, removed: removedCount };
  }
  return null;
}

function clearWatchers(): void {
  for (const timer of watchTimers.values()) {
    clearTimeout(timer);
  }
  watchTimers.clear();
  for (const w of activeWatchers.values()) {
    try {
      w.close();
    } catch {
      // ignore
    }
  }
  activeWatchers.clear();
}

function syncWatchers(): void {
  if (isSmokeTest) return;
  clearWatchers();
  const lib = storage.loadLibrary();
  for (const dir of lib.indexedDirs) {
    if (dir.autoWatch === false) continue;
    if (!fs.existsSync(dir.path)) continue;
    try {
      const watcher = fs.watch(dir.path, { recursive: true }, () => {
        const prev = watchTimers.get(dir.id);
        if (prev) clearTimeout(prev);
        watchTimers.set(
          dir.id,
          setTimeout(async () => {
            watchTimers.delete(dir.id);
            const result = await runSilentRescanDir(dir.id);
            if (result && mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('library:dir-synced', result);
            }
          }, 1500)
        );
      });
      watcher.on('error', () => {
        // ignore transient watcher errors
      });
      activeWatchers.set(dir.id, watcher);
    } catch {
      // recursive fs.watch unsupported path
    }
  }
}

const VIDEO_PLACEHOLDER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240" viewBox="0 0 320 240"><rect width="320" height="240" fill="#16161c"/><circle cx="160" cy="112" r="28" fill="#252532" stroke="#45455c" stroke-width="2"/><polygon points="152,98 152,126 176,112" fill="#9ba5ff"/><text x="160" y="164" font-family="sans-serif" font-size="13" font-weight="600" fill="#88889e" text-anchor="middle" letter-spacing="2">VIDEO</text></svg>`;

function createSafeNodeWebStream(
  filePath: string,
  start: number,
  end: number
): ReadableStream<Uint8Array> {
  let nodeStream: fs.ReadStream | null = null;
  let closed = false;

  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream = fs.createReadStream(filePath, { start, end });
      nodeStream.on('data', (chunk) => {
        if (closed) return;
        try {
          const buf = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
          controller.enqueue(new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength));
        } catch {
          closed = true;
          nodeStream?.destroy();
        }
      });
      nodeStream.on('end', () => {
        if (closed) return;
        closed = true;
        try {
          controller.close();
        } catch {
          // ignore already closed
        }
      });
      nodeStream.on('error', (err) => {
        if (closed) return;
        closed = true;
        try {
          controller.error(err);
        } catch {
          // ignore already closed
        }
      });
    },
    cancel() {
      if (closed) return;
      closed = true;
      nodeStream?.destroy();
      nodeStream = null;
    },
  });
}

async function serveFileWithRange(
  filePath: string,
  request: Request,
  mimeType: string
): Promise<Response> {
  const stat = await fs.promises.stat(filePath);
  const fileSize = stat.size;
  if (fileSize === 0) {
    return new Response(null, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Content-Length': '0',
        'Accept-Ranges': 'bytes',
      },
    });
  }

  const rangeHeader = request.headers.get('range');
  if (rangeHeader) {
    const match = /bytes=(\d*)-(\d*)/i.exec(rangeHeader);
    if (match) {
      let start = match[1] ? Number(match[1]) : 0;
      let end = match[2] ? Number(match[2]) : fileSize - 1;
      if (!match[1] && match[2]) {
        const suffixLen = Number(match[2]);
        start = Math.max(0, fileSize - suffixLen);
        end = fileSize - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start >= fileSize || start < 0) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${fileSize}` },
        });
      }
      end = Math.min(end, fileSize - 1);
      if (start > end) {
        return new Response(null, {
          status: 416,
          headers: { 'Content-Range': `bytes */${fileSize}` },
        });
      }
      return new Response(createSafeNodeWebStream(filePath, start, end), {
        status: 206,
        headers: {
          'Content-Type': mimeType,
          'Content-Length': String(end - start + 1),
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
        },
      });
    }
  }

  return new Response(createSafeNodeWebStream(filePath, 0, fileSize - 1), {
    status: 200,
    headers: {
      'Content-Type': mimeType,
      'Content-Length': String(fileSize),
      'Accept-Ranges': 'bytes',
    },
  });
}

function registerMediaProtocol(): void {
  protocol.handle('meowbox-media', async (request) => {
    try {
      const url = new URL(request.url);
      if (url.hostname === 'thumb') {
        const assetId = url.searchParams.get('id');
        const fallbackPath = url.searchParams.get('path');
        if (assetId) {
          const thumbPath = storage.getThumbPath(assetId);
          if (fs.existsSync(thumbPath)) {
            return net.fetch(pathToFileURL(thumbPath).toString());
          }
        }
        if (fallbackPath && fs.existsSync(fallbackPath)) {
          const ext = path.extname(fallbackPath).toLowerCase();
          if (VIDEO_EXTS.has(ext)) {
            const vthumb = await ensureVideoThumb(fallbackPath, storage.thumbsDir);
            if (vthumb) return net.fetch(pathToFileURL(vthumb).toString());
            return new Response(VIDEO_PLACEHOLDER_SVG, {
              status: 200,
              headers: { 'Content-Type': 'image/svg+xml' },
            });
          }
          if (PSD_EXTS.has(ext)) {
            const preview = await ensurePsdPreview(fallbackPath, storage.thumbsDir);
            if (preview) return net.fetch(pathToFileURL(preview).toString());
            return new Response('PSD preview unavailable', { status: 404 });
          }
          if (SUPPORTED_IMAGE_EXTS.has(ext)) {
            return net.fetch(pathToFileURL(fallbackPath).toString());
          }
        }
        return new Response('Not found', { status: 404 });
      }

      if (url.hostname === 'file') {
        const filePath = url.searchParams.get('path');
        if (!filePath) return new Response('Missing path', { status: 400 });
        const resolved = path.resolve(filePath);
        const ext = path.extname(resolved).toLowerCase();
        if (!SUPPORTED_IMAGE_EXTS.has(ext)) {
          return new Response('Unsupported file type', { status: 403 });
        }
        if (!fs.existsSync(resolved)) {
          return new Response('File not found', { status: 404 });
        }
        if (VIDEO_EXTS.has(ext)) {
          const playable = await ensurePlayableVideo(
            resolved,
            path.join(storage.thumbsDir, 'video-cache')
          );
          const target = playable ?? resolved;
          const targetExt = path.extname(target).toLowerCase();
          const mime =
            targetExt === '.webm'
              ? 'video/webm'
              : targetExt === '.mov'
              ? 'video/quicktime'
              : 'video/mp4';
          return await serveFileWithRange(target, request, mime);
        }
        if (PSD_EXTS.has(ext)) {
          const preview = await ensurePsdPreview(resolved, storage.thumbsDir);
          if (preview) return net.fetch(pathToFileURL(preview).toString());
          return new Response('PSD preview unavailable', { status: 404 });
        }
        return net.fetch(pathToFileURL(resolved).toString());
      }

      return new Response('Invalid request', { status: 400 });
    } catch (err) {
      return new Response(String(err), { status: 500 });
    }
  });
}

function createWindow(): void {
  const iconPath = resolveBuildAsset('icon.png');
  const winIcon = fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined;
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    frame: false,
    backgroundColor: '#111113',
    title: 'MeowBox',
    icon: winIcon && !winIcon.isEmpty() ? winIcon : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  if (winIcon && !winIcon.isEmpty()) {
    mainWindow.setIcon(winIcon);
  }

  mainWindow.on('close', (e) => {
    if (!isQuitting && !isSmokeTest && storage.loadSettings().minimizeToTray) {
      e.preventDefault();
      mainWindow?.hide();
      updateTrayMenu();
    }
  });

  mainWindow.once('ready-to-show', () => {
    if (!isSmokeTest) {
      mainWindow?.show();
    }
  });

  mainWindow.on('maximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', true);
  });

  mainWindow.on('unmaximize', () => {
    mainWindow?.webContents.send('window:maximized-changed', false);
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  mainWindow.webContents.on('console-message', (_event, level, message) => {
    if (level >= 3) {
      rendererErrors.push(`console.error: ${message}`);
    }
  });

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[main] render-process-gone:', details);
    if (isSmokeTest) {
      console.error('SMOKE_TEST_FAIL: render-process-gone');
      app.exit(1);
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  if (isSmokeTest) {
    const timer = setTimeout(() => {
      console.error('SMOKE_TEST_FAIL: timed out waiting for renderer ready');
      app.exit(1);
    }, 15000);
    timer.unref();
  }
}

async function importPathsIntoLibrary(
  rawPaths: string[],
  targetFolderId: string | null
): Promise<ImportResult> {
  const lib = storage.loadLibrary();
  const existingPaths = new Set(lib.assets.map((a) => normalizePathKey(a.filePath)));
  const folderLookup = storage.buildFolderLookup(lib.folders);

  const added: LibraryAsset[] = [];
  const foldersAdded: Folder[] = [];
  const errors: string[] = [];
  let skipped = 0;
  let lastProgressAt = 0;

  const maybeEmitProgress = (processed: number, total: number, label: string, force = false) => {
    const now = Date.now();
    if (force || now - lastProgressAt >= 120) {
      lastProgressAt = now;
      sendIndexProgress({ active: true, processed, total, label });
    }
  };

  try {
    maybeEmitProgress(0, rawPaths.length, '正在准备导入…', true);

    for (let pi = 0; pi < rawPaths.length; pi++) {
      const p = rawPaths[pi];
      if (!p) continue;
      try {
        const resolved = path.resolve(p);
        let stat: fs.Stats;
        try {
          stat = await fs.promises.stat(resolved);
        } catch {
          errors.push(`路径不存在: ${resolved}`);
          continue;
        }

        if (stat.isDirectory()) {
          const dirName = path.basename(resolved) || resolved;
          let rootFolderId = targetFolderId;
          const lookupKey = `${targetFolderId ?? 'ROOT'}::${dirName.toLowerCase()}`;
          let rootFolder = folderLookup.get(lookupKey);
          if (!rootFolder) {
            rootFolder = {
              id: createId('folder'),
              name: dirName,
              parentId: targetFolderId,
              createdAt: Date.now(),
            };
            folderLookup.set(lookupKey, rootFolder);
            lib.folders.push(rootFolder);
            foldersAdded.push(rootFolder);
          }
          rootFolderId = rootFolder.id;

          const idxRecord = storage.createIndexedDirRecord(resolved, rootFolderId, 0);
          const scan = await storage.scanDirectoryRecursiveAsync(
            resolved,
            folderLookup,
            rootFolderId,
            (found) => maybeEmitProgress(0, found, `正在扫描「${dirName}」…`)
          );
          for (const f of scan.foldersAdded) {
            lib.folders.push(f);
            foldersAdded.push(f);
          }

          let count = 0;
          const totalFiles = scan.files.length;
          for (let i = 0; i < totalFiles; i++) {
            if (i % 20 === 0) {
              await yieldEventLoop();
              maybeEmitProgress(i, totalFiles, `正在索引「${dirName}」`);
            }
            const item = scan.files[i];
            const key = normalizePathKey(item.filePath);
            if (existingPaths.has(key)) {
              skipped++;
              count++;
              continue;
            }
            const asset = await storage.buildAssetFromPathAsync(item.filePath, {
              sourceType: 'indexed',
              indexedDirId: idxRecord.id,
              folderIds: [item.folderId],
            });
            if (asset) {
              existingPaths.add(key);
              lib.assets.unshift(asset);
              added.push(asset);
              count++;
            } else {
              skipped++;
            }
          }
          idxRecord.fileCount = count;
          lib.indexedDirs.push(idxRecord);
        } else if (stat.isFile()) {
          if (pi % 20 === 0) {
            await yieldEventLoop();
            maybeEmitProgress(pi, rawPaths.length, '正在导入图片…');
          }
          const key = normalizePathKey(resolved);
          if (existingPaths.has(key)) {
            skipped++;
            continue;
          }
          const asset = await storage.buildAssetFromPathAsync(resolved, {
            sourceType: 'indexed',
            folderIds: targetFolderId ? [targetFolderId] : [],
          });
          if (asset) {
            existingPaths.add(key);
            lib.assets.unshift(asset);
            added.push(asset);
          } else {
            skipped++;
          }
        }
      } catch (err) {
        errors.push(`${p}: ${String(err)}`);
      }
    }

    await storage.saveLibraryAsync(lib);
    return { added, foldersAdded, skipped, errors };
  } finally {
    sendIndexProgress({ active: false, processed: 0, total: 0, label: '' });
  }
}

function registerIpcHandlers(): void {
  // Smoke test signal
  ipcMain.on('app:smoke-ready', (_event, status: { ok: boolean; errors: string[] }) => {
    if (!isSmokeTest) return;
    const allErrors = [...rendererErrors, ...(status.errors || [])];
    if (status.ok && allErrors.length === 0) {
      console.log('SMOKE_TEST_OK');
      app.exit(0);
    } else {
      console.error('SMOKE_TEST_FAIL:', allErrors.join(' | '));
      app.exit(1);
    }
  });

  // Window controls
  ipcMain.handle('window:minimize', () => {
    mainWindow?.minimize();
  });

  ipcMain.handle('window:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  });

  ipcMain.handle('window:close', () => {
    mainWindow?.close();
  });

  ipcMain.handle('window:isMaximized', () => {
    return mainWindow?.isMaximized() ?? false;
  });

  ipcMain.handle('window:setAlwaysOnTop', (_event, flag: boolean) => {
    if (!mainWindow) return false;
    mainWindow.setAlwaysOnTop(flag, 'floating');
    updateTrayMenu();
    return mainWindow.isAlwaysOnTop();
  });

  ipcMain.handle('window:setOpacity', (_event, opacity: number) => {
    if (!mainWindow) return 1;
    const clamped = Math.max(0.25, Math.min(1, Number(opacity) || 1));
    mainWindow.setOpacity(clamped);
    return clamped;
  });

  ipcMain.handle('window:setClickThrough', (_event, enabled: boolean) => {
    return setClickThroughState(Boolean(enabled));
  });

  // Library
  ipcMain.handle('library:load', () => {
    return storage.loadLibrary();
  });

  ipcMain.handle('library:saveMeta', async (_event, payload: LibraryMetaPayload) => {
    await storage.saveLibraryAsync(payload);
    const expectedWatched = new Set(
      (payload.indexedDirs || []).filter((d) => d.autoWatch !== false).map((d) => d.id)
    );
    let needsSync = expectedWatched.size !== activeWatchers.size;
    if (!needsSync) {
      for (const id of activeWatchers.keys()) {
        if (!expectedWatched.has(id)) {
          needsSync = true;
          break;
        }
      }
    }
    if (needsSync) {
      syncWatchers();
    }
  });

  ipcMain.handle('library:importFiles', async (_event, targetFolderId: string | null) => {
    if (!mainWindow) {
      return { added: [], foldersAdded: [], skipped: 0, errors: [] };
    }
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '导入参考图片',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: '媒体文件',
          extensions: [
            'png',
            'jpg',
            'jpeg',
            'webp',
            'gif',
            'bmp',
            'avif',
            'svg',
            'psd',
            'mp4',
            'webm',
            'mov',
          ],
        },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) {
      return { added: [], foldersAdded: [], skipped: 0, errors: [] };
    }
    return await importPathsIntoLibrary(res.filePaths, targetFolderId);
  });

  ipcMain.handle(
    'library:importPaths',
    async (_event, paths: string[], targetFolderId: string | null) => {
      return await importPathsIntoLibrary(paths, targetFolderId);
    }
  );

  ipcMain.handle('library:indexFolder', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择要原地索引的本地素材文件夹',
      properties: ['openDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;

    const dirPath = path.resolve(res.filePaths[0]);
    const dirName = path.basename(dirPath) || dirPath;
    let lastProgressAt = 0;
    const maybeEmitProgress = (processed: number, total: number, label: string, force = false) => {
      const now = Date.now();
      if (force || now - lastProgressAt >= 120) {
        lastProgressAt = now;
        sendIndexProgress({ active: true, processed, total, label });
      }
    };

    try {
      maybeEmitProgress(0, 0, `正在扫描「${dirName}」…`, true);
      const lib = storage.loadLibrary();
      const existingDir = lib.indexedDirs.find(
        (d) => normalizePathKey(d.path) === normalizePathKey(dirPath)
      );

      let targetRootFolder: Folder;
      let idxRecordId: string;
      const foldersAdded: Folder[] = [];

      if (existingDir) {
        targetRootFolder =
          lib.folders.find((f) => f.id === existingDir.folderId) ?? {
            id: existingDir.folderId,
            name: dirName,
            parentId: null,
            createdAt: Date.now(),
          };
        idxRecordId = existingDir.id;
      } else {
        targetRootFolder = {
          id: createId('folder'),
          name: dirName,
          parentId: null,
          createdAt: Date.now(),
        };
        lib.folders.push(targetRootFolder);
        foldersAdded.push(targetRootFolder);
        idxRecordId = storage.createIndexedDirRecord(dirPath, targetRootFolder.id, 0).id;
      }

      const folderLookup = storage.buildFolderLookup(lib.folders);
      const existingAssets = new Set(lib.assets.map((a) => normalizePathKey(a.filePath)));

      const scan = await storage.scanDirectoryRecursiveAsync(
        dirPath,
        folderLookup,
        targetRootFolder.id,
        (found) => maybeEmitProgress(0, found, `正在扫描「${dirName}」…`)
      );

      for (const f of scan.foldersAdded) {
        lib.folders.push(f);
        foldersAdded.push(f);
      }

      const added: LibraryAsset[] = [];
      let skipped = 0;
      const totalFiles = scan.files.length;

      for (let i = 0; i < totalFiles; i++) {
        if (i % 20 === 0) {
          await yieldEventLoop();
          maybeEmitProgress(i, totalFiles, `正在索引「${dirName}」`);
        }
        const item = scan.files[i];
        const key = normalizePathKey(item.filePath);
        if (existingAssets.has(key)) {
          skipped++;
          continue;
        }
        const asset = await storage.buildAssetFromPathAsync(item.filePath, {
          sourceType: 'indexed',
          indexedDirId: idxRecordId,
          folderIds: [item.folderId],
        });
        if (asset) {
          existingAssets.add(key);
          lib.assets.unshift(asset);
          added.push(asset);
        } else {
          skipped++;
        }
      }

      let finalRecord = existingDir;
      if (finalRecord) {
        finalRecord.lastScannedAt = Date.now();
        finalRecord.fileCount = scan.files.length;
      } else {
        finalRecord = {
          id: idxRecordId,
          path: dirPath,
          name: dirName,
          folderId: targetRootFolder.id,
          lastScannedAt: Date.now(),
          fileCount: scan.files.length,
        };
        lib.indexedDirs.push(finalRecord);
      }

      maybeEmitProgress(totalFiles, totalFiles, '正在保存索引…', true);
      await storage.saveLibraryAsync(lib);
      syncWatchers();

      return {
        added,
        foldersAdded,
        indexedDir: finalRecord,
        skipped,
        errors: [],
      } as ImportResult;
    } finally {
      sendIndexProgress({ active: false, processed: 0, total: 0, label: '' });
    }
  });

  ipcMain.handle('library:rescanDir', async (_event, dirId: string): Promise<RescanResult | null> => {
    const lib = storage.loadLibrary();
    const idxDir = lib.indexedDirs.find((d) => d.id === dirId);
    if (!idxDir || !fs.existsSync(idxDir.path)) return null;

    let lastProgressAt = 0;
    const maybeEmitProgress = (processed: number, total: number, label: string, force = false) => {
      const now = Date.now();
      if (force || now - lastProgressAt >= 120) {
        lastProgressAt = now;
        sendIndexProgress({ active: true, processed, total, label });
      }
    };

    try {
      maybeEmitProgress(0, 0, `正在同步「${idxDir.name}」…`, true);
      const foldersAdded: Folder[] = [];
      if (!lib.folders.some((f) => f.id === idxDir.folderId)) {
        const recreatedRoot: Folder = {
          id: idxDir.folderId,
          name: idxDir.name,
          parentId: null,
          createdAt: Date.now(),
        };
        lib.folders.push(recreatedRoot);
        foldersAdded.push(recreatedRoot);
      }
      const folderLookup = storage.buildFolderLookup(lib.folders);
      const scan = await storage.scanDirectoryRecursiveAsync(
        idxDir.path,
        folderLookup,
        idxDir.folderId,
        (found) => maybeEmitProgress(0, found, `正在扫描「${idxDir.name}」…`)
      );

      for (const f of scan.foldersAdded) {
        lib.folders.push(f);
        foldersAdded.push(f);
      }

      const foundSet = new Set(scan.files.map((f) => normalizePathKey(f.filePath)));
      const existingSet = new Set(lib.assets.map((a) => normalizePathKey(a.filePath)));

      // Prune missing indexed assets belonging to this dir
      const removedIds: string[] = [];
      lib.assets = lib.assets.filter((asset) => {
        if (asset.indexedDirId === idxDir.id) {
          const key = normalizePathKey(asset.filePath);
          if (!foundSet.has(key) && !fs.existsSync(asset.filePath)) {
            removedIds.push(asset.id);
            return false;
          }
        }
        return true;
      });

      const added: LibraryAsset[] = [];
      const totalFiles = scan.files.length;
      for (let i = 0; i < totalFiles; i++) {
        if (i % 20 === 0) {
          await yieldEventLoop();
          maybeEmitProgress(i, totalFiles, `正在同步「${idxDir.name}」`);
        }
        const item = scan.files[i];
        const key = normalizePathKey(item.filePath);
        if (existingSet.has(key)) continue;
        const asset = await storage.buildAssetFromPathAsync(item.filePath, {
          sourceType: 'indexed',
          indexedDirId: idxDir.id,
          folderIds: [item.folderId],
        });
        if (asset) {
          existingSet.add(key);
          lib.assets.unshift(asset);
          added.push(asset);
        }
      }

      idxDir.lastScannedAt = Date.now();
      idxDir.fileCount = scan.files.length;
      await storage.saveLibraryAsync(lib);

      return {
        added,
        removedIds,
        foldersAdded,
        indexedDir: idxDir,
      };
    } finally {
      sendIndexProgress({ active: false, processed: 0, total: 0, label: '' });
    }
  });

  ipcMain.handle(
    'library:saveClipboardImage',
    async (_event, dataUrl: string | null, targetFolderId: string | null) => {
      let buffer: Buffer | null = null;
      if (dataUrl && dataUrl.startsWith('data:image/')) {
        const base64 = dataUrl.split(',')[1];
        if (base64) buffer = Buffer.from(base64, 'base64');
      } else {
        const clipImg = clipboard.readImage();
        if (!clipImg.isEmpty()) {
          buffer = clipImg.toPNG();
        }
      }

      if (!buffer || buffer.length === 0) return null;

      const filePath = storage.saveManagedBuffer(buffer, 'png');
      const asset = await storage.buildAssetFromPathAsync(filePath, {
        sourceType: 'managed',
        folderIds: targetFolderId ? [targetFolderId] : [],
      });
      if (!asset) return null;

      const dateStr = new Date().toLocaleTimeString('zh-CN', {
        hour12: false,
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
      asset.name = `剪贴板图片 ${dateStr.replace(/:/g, '')}`;

      const lib = storage.loadLibrary();
      lib.assets.unshift(asset);
      await storage.saveLibraryAsync(lib);
      return asset;
    }
  );

  ipcMain.handle(
    'library:removeAssets',
    async (_event, ids: string[], deleteFromDisk: boolean) => {
      const idSet = new Set(ids);
      const lib = storage.loadLibrary();
      const failedPaths: string[] = [];
      const removedIds: string[] = [];

      const kept: LibraryAsset[] = [];
      for (const asset of lib.assets) {
        if (!idSet.has(asset.id)) {
          kept.push(asset);
          continue;
        }
        if (deleteFromDisk && fs.existsSync(asset.filePath)) {
          try {
            await shell.trashItem(asset.filePath);
          } catch {
            failedPaths.push(asset.filePath);
          }
        }
        // Clean thumbnail cache if present
        const thumbPath = storage.getThumbPath(asset.id);
        if (fs.existsSync(thumbPath)) {
          try {
            fs.unlinkSync(thumbPath);
          } catch {
            // ignore
          }
        }
        removedIds.push(asset.id);
      }

      lib.assets = kept;
      storage.saveLibrary(lib);
      return { removedIds, failedPaths };
    }
  );

  ipcMain.handle('library:revealInExplorer', (_event, filePath: string) => {
    if (filePath && fs.existsSync(filePath)) {
      shell.showItemInFolder(path.resolve(filePath));
    }
  });

  ipcMain.handle('library:openExternal', async (_event, filePath: string) => {
    if (!filePath || !fs.existsSync(filePath)) return false;
    const err = await shell.openPath(path.resolve(filePath));
    return !err;
  });

  // Native drag-out to QQ / WeChat / Explorer / Photoshop / CSP
  const FALLBACK_1PX_PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    'base64'
  );
  const RASTER_DRAG_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp']);

  ipcMain.on(
    'app:start-drag',
    (event, payload: { files?: string[]; iconPath?: string }) => {
      try {
        const rawFiles = Array.isArray(payload?.files) ? payload.files : [];
        const validFiles = rawFiles
          .filter((p): p is string => typeof p === 'string' && p.length > 0)
          .map((p) => path.resolve(p))
          .filter((p) => fs.existsSync(p));
        if (validFiles.length === 0) return;

        let icon = nativeImage.createEmpty();
        const tryLoadIcon = (p?: string) => {
          if (!p || !fs.existsSync(p)) return;
          const img = nativeImage.createFromPath(p);
          if (!img.isEmpty()) {
            icon = img.resize({ width: 64 });
          }
        };

        if (payload.iconPath) tryLoadIcon(payload.iconPath);
        if (icon.isEmpty() && RASTER_DRAG_EXTS.has(path.extname(validFiles[0]).toLowerCase())) {
          tryLoadIcon(validFiles[0]);
        }
        if (icon.isEmpty()) {
          tryLoadIcon(resolveBuildAsset('icon.png'));
        }
        if (icon.isEmpty()) {
          icon = nativeImage.createFromBuffer(FALLBACK_1PX_PNG);
        }

        event.sender.startDrag({
          file: validFiles[0],
          files: validFiles,
          icon,
        });
      } catch (err) {
        console.error('[main] start-drag failed:', err);
      }
    }
  );

  // Download images dragged from browsers (Chrome/Edge/Firefox)
  const detectExtFromMagic = (buf: Buffer): string | null => {
    if (buf.length < 12) return null;
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
    if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return 'gif';
    if (buf[0] === 0x42 && buf[1] === 0x4d) return 'bmp';
    if (
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    ) {
      return 'webp';
    }
    if (
      buf[4] === 0x66 &&
      buf[5] === 0x74 &&
      buf[6] === 0x79 &&
      buf[7] === 0x70
    ) {
      const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
      if (brand === 'avif' || brand === 'avis' || brand === 'mif1') return 'avif';
    }
    const head = buf.subarray(0, 256).toString('utf8').trimStart().toLowerCase();
    if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) {
      return 'svg';
    }
    return null;
  };

  const detectExtFromMime = (ct: string): string | null => {
    const lower = ct.toLowerCase();
    if (lower.includes('image/png')) return 'png';
    if (lower.includes('image/jpeg') || lower.includes('image/jpg')) return 'jpg';
    if (lower.includes('image/webp')) return 'webp';
    if (lower.includes('image/gif')) return 'gif';
    if (lower.includes('image/bmp')) return 'bmp';
    if (lower.includes('image/avif')) return 'avif';
    if (lower.includes('image/svg')) return 'svg';
    return null;
  };

  const detectExtFromUrlPath = (rawUrl: string): string | null => {
    try {
      const ext = path.extname(new URL(rawUrl).pathname).toLowerCase().replace(/^\./, '');
      if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'svg'].includes(ext)) {
        return ext === 'jpeg' ? 'jpg' : ext;
      }
    } catch {
      // ignore
    }
    return null;
  };

  const deriveNameFromUrl = (rawUrl: string): string => {
    const stamp = new Date()
      .toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .replace(/:/g, '');
    try {
      const base = decodeURIComponent(path.basename(new URL(rawUrl).pathname));
      const withoutExt = base.replace(/\.[^.]+$/, '').trim();
      if (withoutExt && withoutExt.length >= 2 && withoutExt.length <= 64 && !/^[a-f0-9-]{28,}$/i.test(withoutExt)) {
        return withoutExt;
      }
    } catch {
      // ignore
    }
    return `网页图片 ${stamp}`;
  };

  const extractImageUrlFromHtmlPage = (html: string): string | null => {
    const ogMatch =
      /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i.exec(html);
    if (ogMatch && /^https?:\/\//i.test(ogMatch[1])) {
      return ogMatch[1].replace(/&amp;/gi, '&');
    }
    const twMatch =
      /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i.exec(html) ||
      /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i.exec(html);
    if (twMatch && /^https?:\/\//i.test(twMatch[1])) {
      return twMatch[1].replace(/&amp;/gi, '&');
    }
    return null;
  };

  const fetchImageBufferFromUrl = async (
    candidateUrl: string,
    referer?: string,
    allowHtmlFallback = true
  ): Promise<{ buffer: Buffer; ext: string; sourceUrl: string } | null> => {
    let derivedRef = referer;
    if (!derivedRef) {
      try {
        derivedRef = new URL(candidateUrl).origin + '/';
      } catch {
        derivedRef = undefined;
      }
    }

    const res = await net.fetch(candidateUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        ...(derivedRef ? { Referer: derivedRef } : {}),
      },
      redirect: 'follow',
    });
    if (!res.ok) return null;

    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const arrBuf = await res.arrayBuffer();
    const buffer = Buffer.from(arrBuf);
    if (buffer.length === 0) return null;

    if (ct.includes('text/html') && allowHtmlFallback) {
      const html = buffer.toString('utf8');
      const extracted = extractImageUrlFromHtmlPage(html);
      if (extracted) {
        return await fetchImageBufferFromUrl(extracted, candidateUrl, false);
      }
      return null;
    }

    const ext =
      detectExtFromMagic(buffer) || detectExtFromMime(ct) || detectExtFromUrlPath(candidateUrl);
    if (!ext || ct.includes('text/html')) return null;
    return { buffer, ext, sourceUrl: candidateUrl };
  };

  ipcMain.handle(
    'library:importFromBuffers',
    async (
      _event,
      items: { name: string; mime: string; bytes: Uint8Array }[],
      targetFolderId: string | null
    ): Promise<ImportResult> => {
      const added: LibraryAsset[] = [];
      const errors: string[] = [];
      const lib = storage.loadLibrary();
      const stamp = new Date()
        .toLocaleTimeString('zh-CN', {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
        .replace(/:/g, '');

      for (const item of (Array.isArray(items) ? items : []).slice(0, 12)) {
        try {
          const buffer = Buffer.from(item.bytes);
          if (buffer.length === 0) continue;
          const ext = detectExtFromMagic(buffer) || detectExtFromMime(item.mime || '') || 'png';
          const savedPath = storage.saveManagedBuffer(buffer, ext);
          const asset = await storage.buildAssetFromPathAsync(savedPath, {
            sourceType: 'managed',
            folderIds: targetFolderId ? [targetFolderId] : [],
          });
          if (asset) {
            const cleanName = (item.name || '').replace(/\.[^.]+$/, '').trim();
            asset.name = cleanName || `网页图片 ${stamp}`;
            lib.assets.unshift(asset);
            added.push(asset);
          }
        } catch (err) {
          errors.push(String(err));
        }
      }

      if (added.length > 0) {
        await storage.saveLibraryAsync(lib);
      }
      return { added, foldersAdded: [], skipped: 0, errors };
    }
  );

  ipcMain.handle(
    'library:importFromUrls',
    async (
      _event,
      urls: string[],
      targetFolderId: string | null,
      referer?: string
    ): Promise<ImportResult> => {
      const added: LibraryAsset[] = [];
      const errors: string[] = [];
      let skipped = 0;

      const lib = storage.loadLibrary();
      const targetList = Array.isArray(urls) ? urls.slice(0, 12) : [];

      for (const rawUrl of targetList) {
        try {
          let buffer: Buffer | null = null;
          let ext: string | null = null;
          let displayName = '';

          if (rawUrl.startsWith('data:image/')) {
            const match = /^data:(image\/[^;,]+);base64,(.+)$/i.exec(rawUrl);
            if (!match) {
              errors.push('不支持的 data URL 图片格式');
              continue;
            }
            buffer = Buffer.from(match[2], 'base64');
            ext = detectExtFromMagic(buffer) || detectExtFromMime(match[1]) || 'png';
            const stamp = new Date()
              .toLocaleTimeString('zh-CN', {
                hour12: false,
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })
              .replace(/:/g, '');
            displayName = `网页图片 ${stamp}`;
          } else if (/^https?:\/\//i.test(rawUrl)) {
            const fetched = await fetchImageBufferFromUrl(rawUrl, referer, true);
            if (!fetched) {
              errors.push(`下载失败: ${rawUrl}`);
              continue;
            }
            buffer = fetched.buffer;
            ext = fetched.ext;
            displayName = deriveNameFromUrl(fetched.sourceUrl);
          } else {
            skipped++;
            continue;
          }

          if (!buffer || buffer.length === 0 || !ext) {
            errors.push(`图片内容为空: ${rawUrl}`);
            continue;
          }

          const savedPath = storage.saveManagedBuffer(buffer, ext);
          const asset = await storage.buildAssetFromPathAsync(savedPath, {
            sourceType: 'managed',
            folderIds: targetFolderId ? [targetFolderId] : [],
          });
          if (asset) {
            asset.name = displayName;
            lib.assets.unshift(asset);
            added.push(asset);
          } else {
            skipped++;
          }
        } catch (err) {
          errors.push(String(err));
        }
      }

      if (added.length > 0) {
        await storage.saveLibraryAsync(lib);
      }

      return { added, foldersAdded: [], skipped, errors };
    }
  );

  ipcMain.handle(
    'library:importFromWebUrls',
    async (_event, rawInput: string, options: UrlImportOptions): Promise<UrlImportResult> => {
      try {
        const result = await fetchGenericUrlCandidates(rawInput, options?.maxCount || 60);
        const cleanTitle = (options?.folderName || result.title || '网页链接导入')
          .trim()
          .slice(0, 64);

        if (result.items.length === 0) {
          return {
            addedCount: 0,
            failedCount: 0,
            folderName: cleanTitle,
            folderId: null,
            boardId: null,
            error:
              '未能从该链接提取到公开图片（若页面需要登录或由脚本动态加载，建议直接从浏览器拖拽图片入库）',
          };
        }

        const lib = storage.loadLibrary();
        let folderId: string | null = null;
        if (options?.createFolder !== false) {
          const existingFolder = lib.folders.find(
            (f) => f.parentId === null && f.name === cleanTitle
          );
          if (existingFolder) {
            folderId = existingFolder.id;
          } else {
            const created: Folder = {
              id: createId('folder'),
              name: cleanTitle,
              parentId: null,
              createdAt: Date.now(),
            };
            lib.folders.push(created);
            folderId = created.id;
          }
        }

        const addedAssets: LibraryAsset[] = [];
        let failedCount = 0;
        let processed = 0;
        let nextIdx = 0;
        const total = result.items.length;
        const concurrency = 4;

        sendIndexProgress({
          active: true,
          processed: 0,
          total,
          label: `正在导入「${cleanTitle}」`,
        });

        const worker = async () => {
          while (true) {
            const i = nextIdx++;
            if (i >= total) break;
            const item = result.items[i];
            try {
              const fetched = await fetchImageBufferFromUrl(item.url, result.referer, false);
              if (fetched && fetched.buffer.length > 0) {
                const savedPath = storage.saveManagedBuffer(fetched.buffer, fetched.ext);
                const asset = await storage.buildAssetFromPathAsync(savedPath, {
                  sourceType: 'managed',
                  folderIds: folderId ? [folderId] : [],
                });
                if (asset) {
                  asset.name = item.name || deriveNameFromUrl(fetched.sourceUrl);
                  addedAssets.push(asset);
                } else {
                  failedCount++;
                }
              } else {
                failedCount++;
              }
            } catch {
              failedCount++;
            } finally {
              processed++;
              if (processed % 2 === 0 || processed === total) {
                sendIndexProgress({
                  active: true,
                  processed,
                  total,
                  label: `正在导入「${cleanTitle}」`,
                });
              }
            }
          }
        };

        try {
          await Promise.all(
            Array.from({ length: Math.min(concurrency, total) }, () => worker())
          );

          for (let i = addedAssets.length - 1; i >= 0; i--) {
            lib.assets.unshift(addedAssets[i]);
          }

          let boardId: string | null = null;
          if (options?.createBoard && addedAssets.length > 0) {
            boardId = createId('board');
            const cols = Math.ceil(Math.sqrt(addedAssets.length));
            const cellW = 300;
            const cellH = 260;
            const gap = 24;
            const boardItems: ImageCanvasItem[] = addedAssets.map((a, idx) => {
              const natW = a.width > 0 ? a.width : 800;
              const natH = a.height > 0 ? a.height : 600;
              const scale = Math.min(1, 260 / Math.max(natW, natH));
              const w = Math.max(80, Math.round(natW * scale));
              const h = Math.max(60, Math.round(natH * scale));
              const col = idx % cols;
              const row = Math.floor(idx / cols);
              return {
                id: createId('img'),
                type: 'image',
                assetId: a.id,
                filePath: a.filePath,
                name: a.name,
                mediaType: a.mediaType,
                x: col * (cellW + gap),
                y: row * (cellH + gap),
                width: w,
                height: h,
                naturalWidth: natW,
                naturalHeight: natH,
                rotation: 0,
                zIndex: idx + 1,
                flipX: false,
                flipY: false,
                grayscale: false,
                opacity: 1,
                locked: false,
              };
            });
            const newBoard: BoardData = {
              id: boardId,
              name: cleanTitle,
              viewport: { x: 80, y: 60, zoom: 0.7 },
              items: boardItems,
              updatedAt: Date.now(),
            };
            storage.saveBoard(newBoard);
            lib.boardsMeta.push({
              id: boardId,
              name: cleanTitle,
              updatedAt: newBoard.updatedAt,
              itemCount: boardItems.length,
            });
          }

          if (addedAssets.length > 0 || folderId) {
            await storage.saveLibraryAsync(lib);
          }

          return {
            addedCount: addedAssets.length,
            failedCount,
            folderName: cleanTitle,
            folderId,
            boardId,
          };
        } finally {
          sendIndexProgress({ active: false, processed: 0, total: 0, label: '' });
        }
      } catch (err) {
        return {
          addedCount: 0,
          failedCount: 0,
          folderName: '',
          folderId: null,
          boardId: null,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    }
  );

  ipcMain.handle('library:copyImageToClipboard', (_event, filePath: string) => {
    try {
      if (!filePath || !fs.existsSync(filePath)) return false;
      const img = nativeImage.createFromPath(filePath);
      if (img.isEmpty()) return false;
      clipboard.writeImage(img);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('library:copyDataUrlToClipboard', (_event, dataUrl: string) => {
    try {
      if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
      const base64 = dataUrl.split(',')[1];
      if (!base64) return false;
      const img = nativeImage.createFromBuffer(Buffer.from(base64, 'base64'));
      if (img.isEmpty()) return false;
      clipboard.writeImage(img);
      return true;
    } catch {
      return false;
    }
  });

  ipcMain.handle('library:copyFileToClipboard', async (_event, filePath: string) => {
    return await copyFilePathToWindowsClipboard(filePath);
  });

  ipcMain.handle(
    'library:copyDataUrlAsFileToClipboard',
    async (_event, dataUrl: string, suggestedName: string) => {
      try {
        if (!dataUrl || !dataUrl.startsWith('data:image/')) return false;
        const base64 = dataUrl.split(',')[1];
        if (!base64) return false;
        const dir = getShareTempDir();
        const safeBase = (suggestedName || 'image')
          .replace(/[\\/:*?"<>|]/g, '_')
          .replace(/\.png$/i, '')
          .slice(0, 60);
        const outPath = path.join(dir, `${safeBase}_watermark_${Date.now().toString(36)}.png`);
        fs.writeFileSync(outPath, Buffer.from(base64, 'base64'));
        pruneOldShareFiles(dir, 40);
        return await copyFilePathToWindowsClipboard(outPath);
      } catch {
        return false;
      }
    }
  );

  ipcMain.handle(
    'library:saveDataUrlPng',
    async (_event, dataUrl: string, suggestedName: string) => {
      if (!mainWindow) return null;
      const safeName = suggestedName.endsWith('.png') ? suggestedName : `${suggestedName}.png`;
      const res = await dialog.showSaveDialog(mainWindow, {
        title: '保存带水印图片',
        defaultPath: safeName,
        filters: [{ name: 'PNG 图片', extensions: ['png'] }],
      });
      if (res.canceled || !res.filePath) return null;
      const base64 = dataUrl.split(',')[1];
      if (!base64) return null;
      fs.writeFileSync(res.filePath, Buffer.from(base64, 'base64'));
      return res.filePath;
    }
  );

  ipcMain.handle('library:generateThumb', (_event, assetId: string, filePath: string) => {
    return storage.generateThumbnail(assetId, filePath);
  });

  // Boards
  ipcMain.handle('board:load', (_event, boardId: string) => {
    return storage.loadBoard(boardId);
  });

  ipcMain.handle('board:save', (_event, board: BoardData) => {
    storage.saveBoard(board);
  });

  ipcMain.handle('board:delete', (_event, boardId: string) => {
    storage.deleteBoard(boardId);
  });

  ipcMain.handle(
    'board:exportPng',
    async (_event, dataUrl: string, suggestedName: string) => {
      if (!mainWindow) return null;
      const res = await dialog.showSaveDialog(mainWindow, {
        title: '导出画布为 PNG',
        defaultPath: suggestedName.endsWith('.png') ? suggestedName : `${suggestedName}.png`,
        filters: [{ name: 'PNG 图片', extensions: ['png'] }],
      });
      if (res.canceled || !res.filePath) return null;
      const base64 = dataUrl.split(',')[1];
      if (!base64) return null;
      fs.writeFileSync(res.filePath, Buffer.from(base64, 'base64'));
      return res.filePath;
    }
  );

  // Settings & separate storage locations
  ipcMain.handle('settings:load', () => {
    return storage.loadSettings();
  });

  ipcMain.handle(
    'library:toggleDirAutoWatch',
    async (_event, dirId: string, enabled: boolean) => {
      const lib = storage.loadLibrary();
      const target = lib.indexedDirs.find((d) => d.id === dirId);
      if (!target) return;
      target.autoWatch = enabled;
      await storage.saveLibraryAsync(lib);
      syncWatchers();
    }
  );

  ipcMain.handle('library:findDuplicates', async () => {
    return await storage.findDuplicatesAsync();
  });

  ipcMain.handle('board:importPur', async (_event, optionalPath?: string) => {
    if (!mainWindow) return null;
    let purPath = optionalPath;
    if (!purPath) {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: '导入 PureRef (.pur) 参考板',
        properties: ['openFile'],
        filters: [{ name: 'PureRef 文件', extensions: ['pur'] }],
      });
      if (res.canceled || res.filePaths.length === 0) return null;
      purPath = res.filePaths[0];
    }

    const resolved = path.resolve(purPath);
    if (!fs.existsSync(resolved)) return null;

    const boardName = path.basename(resolved, path.extname(resolved)) || 'PureRef 导入画布';
    sendIndexProgress({ active: true, processed: 0, total: 0, label: `正在解析「${boardName}.pur」…` });

    try {
      const extractDir = path.join(storage.assetsDir, `pur_${Date.now().toString(36)}`);
      const extractedPaths = await extractImagesFromPur(resolved, extractDir, boardName);
      if (extractedPaths.length === 0) {
        return null;
      }

      const lib = storage.loadLibrary();
      const folder: Folder = {
        id: createId('folder'),
        name: `[PureRef] ${boardName}`,
        parentId: null,
        createdAt: Date.now(),
      };
      lib.folders.push(folder);

      const addedAssets: LibraryAsset[] = [];
      for (let i = 0; i < extractedPaths.length; i++) {
        if (i % 15 === 0) {
          await yieldEventLoop();
          sendIndexProgress({
            active: true,
            processed: i,
            total: extractedPaths.length,
            label: `正在导入 PureRef 图片…`,
          });
        }
        const asset = await storage.buildAssetFromPathAsync(extractedPaths[i], {
          sourceType: 'managed',
          folderIds: [folder.id],
        });
        if (asset) {
          lib.assets.unshift(asset);
          addedAssets.push(asset);
        }
      }

      // Lay out extracted images neatly on a new board
      const cols = Math.max(1, Math.ceil(Math.sqrt(addedAssets.length)));
      const cellMax = 300;
      const gap = 24;
      const items = addedAssets.map((a, idx) => {
        const natW = a.width > 0 ? a.width : 800;
        const natH = a.height > 0 ? a.height : 600;
        const scale = Math.min(1, cellMax / Math.max(natW, natH));
        const w = Math.max(80, Math.round(natW * scale));
        const h = Math.max(60, Math.round(natH * scale));
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        return {
          id: createId('img'),
          type: 'image' as const,
          assetId: a.id,
          filePath: a.filePath,
          name: a.name,
          mediaType: a.mediaType,
          x: col * (cellMax + gap),
          y: row * (cellMax * 0.9 + gap),
          width: w,
          height: h,
          naturalWidth: natW,
          naturalHeight: natH,
          rotation: 0,
          zIndex: idx + 1,
          flipX: false,
          flipY: false,
          grayscale: false,
          opacity: 1,
          locked: false,
        };
      });

      const board: BoardData = {
        id: createId('board'),
        name: boardName,
        viewport: { x: 80, y: 80, zoom: 0.8 },
        items,
        updatedAt: Date.now(),
      };

      lib.boardsMeta.push({
        id: board.id,
        name: board.name,
        updatedAt: board.updatedAt,
        itemCount: board.items.length,
      });

      await storage.saveLibraryAsync(lib);
      storage.saveBoard(board);
      return { board, addedCount: addedAssets.length, folderName: folder.name };
    } finally {
      sendIndexProgress({ active: false, processed: 0, total: 0, label: '' });
    }
  });

  ipcMain.handle(
    'settings:save',
    (
      _event,
      patch: Partial<Pick<AppSettings, 'uiFontSize' | 'minimizeToTray' | 'shortcuts' | 'watermark'>>
    ) => {
      return storage.saveSettings(patch);
    }
  );

  ipcMain.handle('settings:chooseFolder', async (_event, title?: string) => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: title || '选择目录',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle('settings:chooseWatermarkImage', async () => {
    if (!mainWindow) return null;
    const res = await dialog.showOpenDialog(mainWindow, {
      title: '选择透明水印图片',
      properties: ['openFile'],
      filters: [
        {
          name: '水印图片',
          extensions: ['png', 'webp', 'svg', 'gif', 'jpg', 'jpeg'],
        },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    try {
      return storage.saveWatermarkImage(res.filePaths[0]);
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    'settings:setBoardsDir',
    async (_event, newDir: string, migrate: boolean) => {
      return await storage.changeBoardsDir(newDir, migrate);
    }
  );

  ipcMain.handle(
    'settings:setImagesDir',
    async (_event, newDir: string, migrate: boolean) => {
      return await storage.changeImagesDir(newDir, migrate);
    }
  );

  ipcMain.handle('settings:openFolder', async (_event, dirPath: string) => {
    if (dirPath && fs.existsSync(dirPath)) {
      await shell.openPath(path.resolve(dirPath));
    }
  });
}

app.on('before-quit', () => {
  isQuitting = true;
  clearWatchers();
  if (tray) {
    tray.destroy();
    tray = null;
  }
  globalShortcut.unregisterAll();
});

app.whenReady().then(() => {
  if (!isSmokeTest && !app.hasSingleInstanceLock()) return;
  storage = new StorageManager();
  registerMediaProtocol();
  registerIpcHandlers();
  createWindow();
  createTray();
  syncWatchers();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    } else {
      mainWindow?.show();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
