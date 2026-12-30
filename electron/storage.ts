import { app, nativeImage } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { readImageDimensionsFast } from './imageSize.ts';
import { DEFAULT_SHORTCUTS } from '../src/utils/shortcuts.ts';
import { normalizeWatermarkSettings } from '../src/utils/watermark.ts';
import type {
  AppSettings,
  BoardData,
  BoardMeta,
  DuplicateGroup,
  Folder,
  IndexedDir,
  LibraryAsset,
  LibraryMetaPayload,
} from '../src/types/index.ts';

export const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov']);
export const PSD_EXTS = new Set(['.psd']);

export const SUPPORTED_IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.bmp',
  '.avif',
  '.svg',
  '.mp4',
  '.webm',
  '.mov',
  '.psd',
]);

export function detectMediaType(ext: string): 'image' | 'video' | 'psd' {
  const lower = ext.toLowerCase();
  if (VIDEO_EXTS.has(lower)) return 'video';
  if (PSD_EXTS.has(lower)) return 'psd';
  return 'image';
}

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.svn',
  '__pycache__',
  '$recycle.bin',
  'system volume information',
]);

const THUMB_SIZE_THRESHOLD = 450 * 1024; // 450 KB
const THUMB_MAX_WIDTH = 420;
const THUMB_SUPPORTED_EXTS = new Set(['.png', '.jpg', '.jpeg', '.bmp']);

export function normalizePathKey(p: string): string {
  const resolved = path.resolve(p);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function createId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}_${Date.now().toString(36)}`;
}

function yieldEventLoop(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

export class StorageManager {
  public readonly configFile: string;
  public readonly baseDir: string;
  public readonly libraryFile: string;
  public readonly thumbsDir: string;
  public readonly defaultBoardsDir: string;
  public readonly defaultImagesDir: string;
  public boardsDir!: string;
  public assetsDir!: string;
  private settings: AppSettings;
  private saveChain: Promise<void> = Promise.resolve();

  constructor() {
    this.configFile = path.join(app.getPath('userData'), 'meowbox-config.json');
    this.baseDir = path.join(app.getPath('userData'), 'meowbox-data');
    this.migrateLegacyReferaData();
    this.libraryFile = path.join(this.baseDir, 'library.json');
    this.thumbsDir = path.join(this.baseDir, 'thumbs');
    this.defaultBoardsDir = path.join(this.baseDir, 'boards');
    this.defaultImagesDir = path.join(this.baseDir, 'assets');
    this.settings = this.readSettingsInternal();
    try {
      this.boardsDir = path.resolve(this.settings.boardsDir);
      this.assetsDir = path.resolve(this.settings.imagesDir);
      this.ensureDirs();
    } catch {
      this.settings.boardsDir = this.defaultBoardsDir;
      this.settings.imagesDir = this.defaultImagesDir;
      this.boardsDir = this.defaultBoardsDir;
      this.assetsDir = this.defaultImagesDir;
      this.ensureDirs();
    }
  }

  private migrateLegacyReferaData(): void {
    try {
      const legacyUserData = path.join(path.dirname(app.getPath('userData')), 'refera');
      const legacyDataDir = path.join(legacyUserData, 'refera-data');
      const legacyConfigFile = path.join(legacyUserData, 'refera-config.json');

      if (!fs.existsSync(this.baseDir) && fs.existsSync(legacyDataDir)) {
        fs.mkdirSync(path.dirname(this.baseDir), { recursive: true });
        fs.cpSync(legacyDataDir, this.baseDir, { recursive: true });

        if (fs.existsSync(legacyConfigFile) && !fs.existsSync(this.configFile)) {
          const saved = this.readJsonSafe<Record<string, unknown>>(legacyConfigFile);
          if (saved && typeof saved === 'object') {
            const rewritePrefix = (val: unknown): unknown => {
              if (typeof val !== 'string' || !val.trim()) return val;
              const resolved = path.resolve(val);
              const legacyKey = normalizePathKey(legacyDataDir);
              if (normalizePathKey(resolved).startsWith(legacyKey)) {
                const rel = path.relative(legacyDataDir, resolved);
                return path.join(this.baseDir, rel);
              }
              return val;
            };
            const migrated = {
              ...saved,
              boardsDir: rewritePrefix(saved.boardsDir),
              imagesDir: rewritePrefix(saved.imagesDir),
            };
            fs.writeFileSync(this.configFile, JSON.stringify(migrated, null, 2), 'utf-8');
          }
        }
      }
    } catch {
      // ignore migration errors so startup is never blocked
    }
  }

  private readSettingsInternal(): AppSettings {
    const saved = this.readJsonSafe<Partial<AppSettings> & { dataDir?: string }>(this.configFile);
    const uiFontSize =
      typeof saved?.uiFontSize === 'number' && saved.uiFontSize >= 11 && saved.uiFontSize <= 18
        ? Math.round(saved.uiFontSize)
        : 13;

    // Backward-compatible migration if older config only had single `dataDir`
    const legacyBase =
      typeof saved?.dataDir === 'string' && saved.dataDir.trim() ? path.resolve(saved.dataDir) : null;

    const boardsDir =
      typeof saved?.boardsDir === 'string' && saved.boardsDir.trim()
        ? path.resolve(saved.boardsDir)
        : legacyBase
        ? path.join(legacyBase, 'boards')
        : this.defaultBoardsDir;

    const imagesDir =
      typeof saved?.imagesDir === 'string' && saved.imagesDir.trim()
        ? path.resolve(saved.imagesDir)
        : legacyBase
        ? path.join(legacyBase, 'assets')
        : this.defaultImagesDir;

    return {
      uiFontSize,
      minimizeToTray: typeof saved?.minimizeToTray === 'boolean' ? saved.minimizeToTray : true,
      boardsDir,
      imagesDir,
      defaultBoardsDir: this.defaultBoardsDir,
      defaultImagesDir: this.defaultImagesDir,
      shortcuts: {
        ...DEFAULT_SHORTCUTS,
        ...(saved?.shortcuts && typeof saved.shortcuts === 'object' ? saved.shortcuts : {}),
      },
      watermark: normalizeWatermarkSettings(saved?.watermark),
    };
  }

  private persistSettingsInternal(): void {
    this.atomicWriteJson(this.configFile, {
      uiFontSize: this.settings.uiFontSize,
      minimizeToTray: this.settings.minimizeToTray,
      boardsDir: this.settings.boardsDir,
      imagesDir: this.settings.imagesDir,
      shortcuts: this.settings.shortcuts,
      watermark: this.settings.watermark,
    });
  }

  public loadSettings(): AppSettings {
    return {
      ...this.settings,
      shortcuts: { ...this.settings.shortcuts },
      watermark: { ...this.settings.watermark },
    };
  }

  public saveSettings(
    patch: Partial<Pick<AppSettings, 'uiFontSize' | 'minimizeToTray' | 'shortcuts' | 'watermark'>>
  ): AppSettings {
    if (typeof patch.uiFontSize === 'number') {
      this.settings.uiFontSize = Math.max(11, Math.min(18, Math.round(patch.uiFontSize)));
    }
    if (typeof patch.minimizeToTray === 'boolean') {
      this.settings.minimizeToTray = patch.minimizeToTray;
    }
    if (patch.shortcuts) {
      this.settings.shortcuts = {
        ...DEFAULT_SHORTCUTS,
        ...patch.shortcuts,
      };
    }
    if (patch.watermark) {
      this.settings.watermark = normalizeWatermarkSettings(patch.watermark);
    }
    this.persistSettingsInternal();
    return this.loadSettings();
  }

  public async changeBoardsDir(
    targetDir: string,
    migrate: boolean
  ): Promise<{ settings: AppSettings; library: LibraryMetaPayload; migratedCount: number }> {
    await this.saveChain;
    const oldBoardsDir = this.boardsDir;
    const resolvedTarget = path.resolve(targetDir);
    const sameDir = normalizePathKey(oldBoardsDir) === normalizePathKey(resolvedTarget);
    let migratedCount = 0;

    if (!sameDir) {
      await fs.promises.mkdir(resolvedTarget, { recursive: true });
      if (migrate && fs.existsSync(oldBoardsDir)) {
        const entries = await fs.promises.readdir(oldBoardsDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
          const src = path.join(oldBoardsDir, entry.name);
          const dst = path.join(resolvedTarget, entry.name);
          await fs.promises.copyFile(src, dst);
          migratedCount++;
        }
      }
      this.boardsDir = resolvedTarget;
      this.settings.boardsDir = resolvedTarget;
      this.persistSettingsInternal();
    }

    const library = this.loadLibrary();
    return {
      settings: this.loadSettings(),
      library,
      migratedCount,
    };
  }

  public async changeImagesDir(
    targetDir: string,
    migrate: boolean
  ): Promise<{ settings: AppSettings; library: LibraryMetaPayload; migratedCount: number }> {
    await this.saveChain;
    const oldAssetsDir = this.assetsDir;
    const resolvedTarget = path.resolve(targetDir);
    const sameDir = normalizePathKey(oldAssetsDir) === normalizePathKey(resolvedTarget);
    let migratedCount = 0;

    if (!sameDir) {
      await fs.promises.mkdir(resolvedTarget, { recursive: true });
      if (migrate && fs.existsSync(oldAssetsDir)) {
        const oldAssetsKey = normalizePathKey(oldAssetsDir);
        const rewriteManagedPath = (p: string): string => {
          if (!p) return p;
          if (normalizePathKey(p).startsWith(oldAssetsKey)) {
            const rel = path.relative(oldAssetsDir, p);
            return path.join(resolvedTarget, rel);
          }
          return p;
        };

        const entries = await fs.promises.readdir(oldAssetsDir, { withFileTypes: true });
        for (const entry of entries) {
          if (!entry.isFile()) continue;
          const src = path.join(oldAssetsDir, entry.name);
          const dst = path.join(resolvedTarget, entry.name);
          await fs.promises.copyFile(src, dst);
          migratedCount++;
        }

        // Update managed asset paths in library.json
        const lib = this.readJsonSafe<LibraryMetaPayload>(this.libraryFile);
        if (lib) {
          lib.assets = (lib.assets || []).map((a) =>
            a.sourceType === 'managed' ? { ...a, filePath: rewriteManagedPath(a.filePath) } : a
          );
          await this.atomicWriteJsonAsync(this.libraryFile, lib);
        }

        // Update managed image paths in all boards
        if (fs.existsSync(this.boardsDir)) {
          const boardEntries = await fs.promises.readdir(this.boardsDir, { withFileTypes: true });
          for (const be of boardEntries) {
            if (!be.isFile() || !be.name.endsWith('.json')) continue;
            const bp = path.join(this.boardsDir, be.name);
            const board = this.readJsonSafe<BoardData>(bp);
            if (board && Array.isArray(board.items)) {
              let changed = false;
              board.items = board.items.map((it) => {
                if (it.type === 'image') {
                  const nextPath = rewriteManagedPath(it.filePath);
                  if (nextPath !== it.filePath) {
                    changed = true;
                    return { ...it, filePath: nextPath };
                  }
                }
                return it;
              });
              if (changed) {
                await this.atomicWriteJsonAsync(bp, board);
              }
            }
          }
        }
      }

      this.assetsDir = resolvedTarget;
      this.settings.imagesDir = resolvedTarget;
      this.persistSettingsInternal();
    }

    const library = this.loadLibrary();
    return {
      settings: this.loadSettings(),
      library,
      migratedCount,
    };
  }

  private ensureDirs(): void {
    for (const dir of [this.baseDir, this.boardsDir, this.assetsDir, this.thumbsDir]) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  private atomicWriteJson(filePath: string, data: unknown): void {
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  }

  private async atomicWriteJsonAsync(filePath: string, data: unknown): Promise<void> {
    const tmpPath = `${filePath}.${crypto.randomBytes(4).toString('hex')}.tmp`;
    await fs.promises.writeFile(tmpPath, JSON.stringify(data), 'utf-8');
    await fs.promises.rename(tmpPath, filePath);
  }

  private readJsonSafe<T>(filePath: string): T | null {
    try {
      if (!fs.existsSync(filePath)) return null;
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  public getThumbPath(assetId: string): string {
    const safe = assetId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.thumbsDir, `${safe}.jpg`);
  }

  public getBoardPath(boardId: string): string {
    const safe = boardId.replace(/[^a-zA-Z0-9_-]/g, '_');
    return path.join(this.boardsDir, `${safe}.json`);
  }

  public loadLibrary(): LibraryMetaPayload {
    const existing = this.readJsonSafe<LibraryMetaPayload>(this.libraryFile);
    if (existing && Array.isArray(existing.assets)) {
      let dirty = false;
      if (!existing.tagColors || typeof existing.tagColors !== 'object') {
        existing.tagColors = {};
        dirty = true;
      }
      for (const asset of existing.assets) {
        if (typeof asset.favorite !== 'boolean') {
          asset.favorite = Boolean(asset.favorite || (asset.rating && asset.rating >= 4));
          dirty = true;
        }
      }
      if (!existing.boardsMeta || existing.boardsMeta.length === 0) {
        const starter = this.createStarterBoard();
        existing.boardsMeta = [
          {
            id: starter.id,
            name: starter.name,
            updatedAt: starter.updatedAt,
            itemCount: 0,
          },
        ];
        dirty = true;
      }
      if (dirty) {
        this.saveLibrary(existing);
      }
      return existing;
    }

    const starter = this.createStarterBoard();
    const initial: LibraryMetaPayload = {
      version: 1,
      assets: [],
      folders: [],
      indexedDirs: [],
      tagColors: {},
      boardsMeta: [
        {
          id: starter.id,
          name: starter.name,
          updatedAt: starter.updatedAt,
          itemCount: 0,
        },
      ],
    };
    this.saveLibrary(initial);
    return initial;
  }

  public saveLibrary(payload: LibraryMetaPayload): void {
    this.ensureDirs();
    this.atomicWriteJson(this.libraryFile, payload);
  }

  public saveLibraryAsync(payload: LibraryMetaPayload): Promise<void> {
    this.ensureDirs();
    this.saveChain = this.saveChain
      .then(() => this.atomicWriteJsonAsync(this.libraryFile, payload))
      .catch(() => {
        // swallow previous write errors so chain keeps moving
      });
    return this.saveChain;
  }

  public createStarterBoard(): BoardData {
    const id = createId('board');
    const board: BoardData = {
      id,
      name: '灵感画布 1',
      viewport: { x: 0, y: 0, zoom: 1 },
      items: [],
      updatedAt: Date.now(),
    };
    this.saveBoard(board);
    return board;
  }

  public loadBoard(boardId: string): BoardData | null {
    return this.readJsonSafe<BoardData>(this.getBoardPath(boardId));
  }

  public saveBoard(board: BoardData): void {
    this.ensureDirs();
    const next: BoardData = {
      ...board,
      updatedAt: Date.now(),
    };
    this.atomicWriteJson(this.getBoardPath(board.id), next);

    // Sync boardsMeta summary in library.json if it exists
    const lib = this.readJsonSafe<LibraryMetaPayload>(this.libraryFile);
    if (lib) {
      const idx = lib.boardsMeta.findIndex((b) => b.id === board.id);
      const meta: BoardMeta = {
        id: board.id,
        name: board.name,
        updatedAt: next.updatedAt,
        itemCount: board.items.length,
      };
      if (idx >= 0) {
        lib.boardsMeta[idx] = meta;
      } else {
        lib.boardsMeta.push(meta);
      }
      this.atomicWriteJson(this.libraryFile, lib);
    }
  }

  public deleteBoard(boardId: string): void {
    const bp = this.getBoardPath(boardId);
    if (fs.existsSync(bp)) {
      fs.unlinkSync(bp);
    }
    const lib = this.readJsonSafe<LibraryMetaPayload>(this.libraryFile);
    if (lib) {
      lib.boardsMeta = lib.boardsMeta.filter((b) => b.id !== boardId);
      this.atomicWriteJson(this.libraryFile, lib);
    }
  }

  public generateThumbnail(assetId: string, filePath: string): boolean {
    try {
      if (!fs.existsSync(filePath)) return false;
      const ext = path.extname(filePath).toLowerCase();
      if (!THUMB_SUPPORTED_EXTS.has(ext)) return false;
      const stat = fs.statSync(filePath);
      if (stat.size < THUMB_SIZE_THRESHOLD) return false;

      const thumbPath = this.getThumbPath(assetId);
      if (fs.existsSync(thumbPath)) return true;

      const img = nativeImage.createFromPath(filePath);
      if (img.isEmpty()) return false;
      const { width, height } = img.getSize();
      if (width <= THUMB_MAX_WIDTH) return false;

      const resized = img.resize({
        width: THUMB_MAX_WIDTH,
        height: Math.max(1, Math.round((height / width) * THUMB_MAX_WIDTH)),
        quality: 'good',
      });
      const jpg = resized.toJPEG(82);
      fs.writeFileSync(thumbPath, jpg);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Fast, non-blocking asset builder: reads file stat + header-only image dimensions.
   * Never calls nativeImage pixel decoding on import so large folders index smoothly.
   */
  public async buildAssetFromPathAsync(
    filePath: string,
    opts: {
      sourceType: 'indexed' | 'managed';
      indexedDirId?: string;
      folderIds?: string[];
    }
  ): Promise<LibraryAsset | null> {
    try {
      const resolved = path.resolve(filePath);
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) return null;
      const ext = path.extname(resolved).toLowerCase();
      if (!SUPPORTED_IMAGE_EXTS.has(ext)) return null;

      const id = createId('asset');
      const { width, height } = await readImageDimensionsFast(resolved);

      return {
        id,
        name: path.basename(resolved, ext),
        filePath: resolved,
        sourceType: opts.sourceType,
        indexedDirId: opts.indexedDirId,
        width,
        height,
        sizeBytes: stat.size,
        ext: ext.replace('.', '').toUpperCase(),
        mediaType: detectMediaType(ext),
        folderIds: opts.folderIds ? [...opts.folderIds] : [],
        tags: [],
        favorite: false,
        colors: [],
        note: '',
        addedAt: Date.now(),
        modifiedAt: stat.mtimeMs,
        hasThumb: false,
      };
    } catch {
      return null;
    }
  }

  public async scanDirectoryRecursiveAsync(
    rootDir: string,
    existingFolderMap: Map<string, Folder>,
    rootFolderId: string,
    onFound?: (count: number) => void
  ): Promise<{
    files: { filePath: string; folderId: string }[];
    foldersAdded: Folder[];
  }> {
    const files: { filePath: string; folderId: string }[] = [];
    const foldersAdded: Folder[] = [];
    let counter = 0;

    const stack: { dir: string; parentFolderId: string }[] = [
      { dir: rootDir, parentFolderId: rootFolderId },
    ];

    while (stack.length > 0) {
      const { dir: currentDir, parentFolderId } = stack.pop()!;
      let entries: fs.Dirent[];
      try {
        entries = await fs.promises.readdir(currentDir, { withFileTypes: true });
      } catch {
        continue;
      }

      for (const entry of entries) {
        counter++;
        if (counter % 40 === 0) {
          await yieldEventLoop();
        }

        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          const lower = entry.name.toLowerCase();
          if (entry.name.startsWith('.') || SKIP_DIRS.has(lower)) continue;

          const key = `${parentFolderId}::${lower}`;
          let folder = existingFolderMap.get(key);
          if (!folder) {
            folder = {
              id: createId('folder'),
              name: entry.name,
              parentId: parentFolderId,
              createdAt: Date.now(),
            };
            existingFolderMap.set(key, folder);
            foldersAdded.push(folder);
          }
          stack.push({ dir: fullPath, parentFolderId: folder.id });
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          if (SUPPORTED_IMAGE_EXTS.has(ext)) {
            files.push({ filePath: fullPath, folderId: parentFolderId });
            if (onFound && files.length % 50 === 0) {
              onFound(files.length);
            }
          }
        }
      }
    }

    return { files, foldersAdded };
  }

  public saveManagedBuffer(buffer: Buffer, ext = 'png'): string {
    this.ensureDirs();
    const filename = `clip_${Date.now()}_${crypto.randomBytes(3).toString('hex')}.${ext}`;
    const fullPath = path.join(this.assetsDir, filename);
    fs.writeFileSync(fullPath, buffer);
    return fullPath;
  }

  public saveWatermarkImage(srcPath: string): string {
    this.ensureDirs();
    const resolved = path.resolve(srcPath);
    const ext = path.extname(resolved).toLowerCase() || '.png';
    // Clean up previous managed watermark images so folder stays clean
    try {
      for (const entry of fs.readdirSync(this.baseDir)) {
        if (entry.startsWith('watermark_')) {
          try {
            fs.unlinkSync(path.join(this.baseDir, entry));
          } catch {
            // ignore
          }
        }
      }
    } catch {
      // ignore
    }
    const dest = path.join(this.baseDir, `watermark_${Date.now()}${ext}`);
    fs.copyFileSync(resolved, dest);
    return dest;
  }

  public buildFolderLookup(folders: Folder[]): Map<string, Folder> {
    const map = new Map<string, Folder>();
    for (const f of folders) {
      map.set(`${f.parentId ?? 'ROOT'}::${f.name.toLowerCase()}`, f);
    }
    return map;
  }

  public createIndexedDirRecord(
    dirPath: string,
    folderId: string,
    fileCount: number
  ): IndexedDir {
    return {
      id: createId('idx'),
      path: path.resolve(dirPath),
      name: path.basename(path.resolve(dirPath)) || path.resolve(dirPath),
      folderId,
      lastScannedAt: Date.now(),
      fileCount,
      autoWatch: true,
    };
  }

  public async findDuplicatesAsync(): Promise<DuplicateGroup[]> {
    const lib = this.loadLibrary();
    // Stage 1: group by exact file size
    const bySize = new Map<number, LibraryAsset[]>();
    for (const asset of lib.assets) {
      if (!asset.sizeBytes || asset.sizeBytes <= 0) continue;
      const list = bySize.get(asset.sizeBytes) ?? [];
      list.push(asset);
      bySize.set(asset.sizeBytes, list);
    }

    const groups: DuplicateGroup[] = [];
    for (const [sizeBytes, candidates] of bySize.entries()) {
      if (candidates.length < 2) continue;
      const byHash = new Map<string, string[]>();
      for (const asset of candidates) {
        await yieldEventLoop();
        try {
          if (!fs.existsSync(asset.filePath)) continue;
          const hash = await new Promise<string>((resolve, reject) => {
            const h = crypto.createHash('sha256');
            const stream = fs.createReadStream(asset.filePath);
            stream.on('data', (chunk) => h.update(chunk));
            stream.on('end', () => resolve(h.digest('hex')));
            stream.on('error', reject);
          });
          const ids = byHash.get(hash) ?? [];
          ids.push(asset.id);
          byHash.set(hash, ids);
        } catch {
          // ignore unreadable file
        }
      }
      for (const [hash, assetIds] of byHash.entries()) {
        if (assetIds.length >= 2) {
          groups.push({ hash, sizeBytes, assetIds });
        }
      }
    }

    groups.sort((a, b) => b.sizeBytes * (b.assetIds.length - 1) - a.sizeBytes * (a.assetIds.length - 1));
    return groups;
  }
}
