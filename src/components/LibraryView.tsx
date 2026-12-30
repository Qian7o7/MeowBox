import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Clipboard,
  Copy,
  Download,
  Eye,
  FileImage,
  FolderOpen,
  HardDrive,
  Heart,
  ImagePlus,
  LayoutGrid,
  List,
  Palette,
  PanelsTopLeft,
  Plus,
  Stamp,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_FILE_TYPE_KEYS,
  getAssetFileTypeKey,
  getFileTypeLabel,
  useAppStore,
  useFilteredAssets,
} from '../store/useAppStore';
import { getDefaultTagColor, TAG_COLOR_PALETTE } from '../utils/color';
import { formatBytes, getThumbUrl } from '../utils/media';
import {
  extractDroppedImageUrls,
  extractVirtualImageFiles,
  hasDroppableExternalPayload,
} from '../utils/dropParser';
import type { LibraryAsset, SortBy } from '../types';

interface ContextMenuState {
  x: number;
  y: number;
  asset: LibraryAsset;
}

export function LibraryView() {
  const filteredAssets = useFilteredAssets();
  const allAssets = useAppStore((s) => s.assets);
  const totalAssets = allAssets.length;
  const folders = useAppStore((s) => s.folders);
  const activeFolderId = useAppStore((s) => s.activeFolderId);
  const smartView = useAppStore((s) => s.smartView);
  const tagFilters = useAppStore((s) => s.tagFilters);
  const tagColors = useAppStore((s) => s.tagColors);
  const tagStampMode = useAppStore((s) => s.tagStampMode);
  const activeStampTag = useAppStore((s) => s.activeStampTag);
  const setTagStampMode = useAppStore((s) => s.setTagStampMode);
  const stampToggleTagOnAsset = useAppStore((s) => s.stampToggleTagOnAsset);
  const favoritesOnly = useAppStore((s) => s.favoritesOnly);
  const excludedFileTypes = useAppStore((s) => s.excludedFileTypes);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const sortBy = useAppStore((s) => s.sortBy);
  const sortOrder = useAppStore((s) => s.sortOrder);
  const libraryLayout = useAppStore((s) => s.libraryLayout);
  const columnWidth = useAppStore((s) => s.columnWidth);
  const globalGrayscale = useAppStore((s) => s.globalGrayscale);
  const selectedAssetIds = useAppStore((s) => s.selectedAssetIds);
  const viewMode = useAppStore((s) => s.viewMode);
  const indexProgress = useAppStore((s) => s.indexProgress);

  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const setSortBy = useAppStore((s) => s.setSortBy);
  const toggleSortOrder = useAppStore((s) => s.toggleSortOrder);
  const setLibraryLayout = useAppStore((s) => s.setLibraryLayout);
  const setColumnWidth = useAppStore((s) => s.setColumnWidth);
  const toggleFavoritesOnly = useAppStore((s) => s.toggleFavoritesOnly);
  const setFavoritesOnly = useAppStore((s) => s.setFavoritesOnly);
  const toggleFileType = useAppStore((s) => s.toggleFileType);
  const resetFileTypes = useAppStore((s) => s.resetFileTypes);
  const clearAllFilters = useAppStore((s) => s.clearAllFilters);
  const toggleTagFilter = useAppStore((s) => s.toggleTagFilter);
  const selectAsset = useAppStore((s) => s.selectAsset);
  const clearAssetSelection = useAppStore((s) => s.clearAssetSelection);
  const openLightbox = useAppStore((s) => s.openLightbox);
  const toggleFavoriteAssets = useAppStore((s) => s.toggleFavoriteAssets);
  const importFiles = useAppStore((s) => s.importFiles);
  const importPaths = useAppStore((s) => s.importPaths);
  const importUrls = useAppStore((s) => s.importUrls);
  const importBuffers = useAppStore((s) => s.importBuffers);
  const setDraggingLibraryAssetIds = useAppStore((s) => s.setDraggingLibraryAssetIds);
  const indexFolder = useAppStore((s) => s.indexFolder);
  const pasteClipboardImage = useAppStore((s) => s.pasteClipboardImage);
  const addAssetsToCanvas = useAppStore((s) => s.addAssetsToCanvas);
  const addPaletteToCanvas = useAppStore((s) => s.addPaletteToCanvas);
  const importPurFile = useAppStore((s) => s.importPurFile);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const removeAssets = useAppStore((s) => s.removeAssets);
  const addTagToAssets = useAppStore((s) => s.addTagToAssets);
  const removeTagFromAssets = useAppStore((s) => s.removeTagFromAssets);
  const copyOriginalFile = useAppStore((s) => s.copyOriginalFile);
  const copyWatermarkedImage = useAppStore((s) => s.copyWatermarkedImage);
  const copyWatermarkedFile = useAppStore((s) => s.copyWatermarkedFile);
  const exportWatermarkedImage = useAppStore((s) => s.exportWatermarkedImage);
  const pushToast = useAppStore((s) => s.pushToast);

  const scrollRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(800);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const [visibleCount, setVisibleCount] = useState(120);
  const [batchTagOpen, setBatchTagOpen] = useState(false);
  const [batchTagInput, setBatchTagInput] = useState('');
  const [batchTagColor, setBatchTagColor] = useState<string>(TAG_COLOR_PALETTE[6]);

  // Reset progressive render count when filter/sort changes
  useEffect(() => {
    setVisibleCount(120);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  }, [activeFolderId, smartView, searchQuery, tagFilters, favoritesOnly, excludedFileTypes, sortBy, sortOrder]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerWidth(Math.max(240, entry.contentRect.width - 28));
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('click', closeMenu);
    window.addEventListener('blur', closeMenu);
    return () => {
      window.removeEventListener('click', closeMenu);
      window.removeEventListener('blur', closeMenu);
    };
  }, []);

  // Close batch tag popover when selection drops below 2
  useEffect(() => {
    if (selectedAssetIds.length < 2) {
      setBatchTagOpen(false);
    }
  }, [selectedAssetIds.length]);

  // Ctrl+A selects all currently filtered library assets
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'a') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (useAppStore.getState().viewMode === 'canvas') return;
      if (filteredAssets.length === 0) return;
      e.preventDefault();
      useAppStore.setState({ selectedAssetIds: filteredAssets.map((a) => a.id) });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [filteredAssets]);

  const allExistingTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of allAssets) {
      for (const t of a.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    return Array.from(counts.keys()).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  }, [allAssets]);

  const fileTypeOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const key of DEFAULT_FILE_TYPE_KEYS) {
      counts.set(key, 0);
    }
    for (const a of allAssets) {
      const key = getAssetFileTypeKey(a);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([key, count]) => ({
      key,
      label: getFileTypeLabel(key),
      count,
    }));
  }, [allAssets]);

  const visibleAssets = useMemo(
    () => filteredAssets.slice(0, visibleCount),
    [filteredAssets, visibleCount]
  );
  const hasMore = visibleAssets.length < filteredAssets.length;
  const orderedIds = useMemo(() => visibleAssets.map((a) => a.id), [visibleAssets]);
  const selectedSet = useMemo(() => new Set(selectedAssetIds), [selectedAssetIds]);

  const gap = 12;
  const colCount = Math.max(1, Math.floor((containerWidth + gap) / (columnWidth + gap)));

  // Balanced masonry distribution using natural aspect ratios
  const masonryColumns = useMemo(() => {
    if (libraryLayout !== 'masonry') return [];
    const cols: LibraryAsset[][] = Array.from({ length: colCount }, () => []);
    const heights = new Array<number>(colCount).fill(0);

    for (const asset of visibleAssets) {
      const ratio =
        asset.width > 0 && asset.height > 0 ? Math.min(2.6, Math.max(0.4, asset.height / asset.width)) : 1;
      let minIdx = 0;
      for (let i = 1; i < colCount; i++) {
        if (heights[i] < heights[minIdx]) minIdx = i;
      }
      cols[minIdx].push(asset);
      heights[minIdx] += ratio + 0.08;
    }
    return cols;
  }, [visibleAssets, colCount, libraryLayout]);

  const activeFolderName = activeFolderId
    ? folders.find((f) => f.id === activeFolderId)?.name ?? '文件夹'
    : smartView === 'uncategorized'
    ? '未分类'
    : smartView === 'favorites'
    ? '最爱'
    : smartView === 'recent'
    ? '最近 7 天'
    : '全部素材';

  const hasFilters =
    favoritesOnly || excludedFileTypes.length > 0 || tagFilters.length > 0 || Boolean(searchQuery.trim());

  const handleDragStart = (e: React.DragEvent, asset: LibraryAsset) => {
    const ids = selectedSet.has(asset.id) ? selectedAssetIds : [asset.id];
    if (!selectedSet.has(asset.id)) {
      selectAsset(asset.id, 'single');
    }
    const dragAssets = allAssets.filter((a) => ids.includes(a.id));
    const files = dragAssets.map((a) => a.filePath).filter(Boolean);
    if (files.length === 0) return;

    setDraggingLibraryAssetIds(ids);
    e.preventDefault();
    window.meowbox.startNativeDrag(files, dragAssets[0]?.filePath);

    // Clear dragging state after window regains focus or drop completes
    const clearLater = () => {
      setTimeout(() => {
        if (useAppStore.getState().draggingLibraryAssetIds.length > 0) {
          setDraggingLibraryAssetIds([]);
        }
      }, 250);
    };
    window.addEventListener('pointerup', clearLater, { once: true });
    window.addEventListener('focus', clearLater, { once: true });
  };

  const handleExternalDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsFileDragOver(false);

    if (useAppStore.getState().draggingLibraryAssetIds.length > 0) {
      setDraggingLibraryAssetIds([]);
      return;
    }
    if (e.dataTransfer.types.includes('application/x-meowbox-assets')) return;

    const files = Array.from(e.dataTransfer.files);
    const diskPaths = files
      .map((f) => window.meowbox.getPathForFile(f))
      .filter((p) => Boolean(p));

    if (diskPaths.length > 0) {
      const purPaths = diskPaths.filter((p) => p.toLowerCase().endsWith('.pur'));
      const normalPaths = diskPaths.filter((p) => !p.toLowerCase().endsWith('.pur'));
      for (const pp of purPaths) {
        await importPurFile(pp);
      }
      if (normalPaths.length > 0) {
        await importPaths(normalPaths);
      }
      return;
    }

    const { urls, referer } = extractDroppedImageUrls(e.dataTransfer);
    const virtualFiles = files.length > 0 ? await extractVirtualImageFiles(files) : [];

    if (urls.length > 0) {
      const added = await importUrls(urls, activeFolderId, referer, virtualFiles.length > 0);
      if (added.length > 0) return;
    }
    if (virtualFiles.length > 0) {
      await importBuffers(virtualFiles, activeFolderId);
    }
  };

  const renderAssetCard = (asset: LibraryAsset, isGrid = false) => {
    const isSelected = selectedSet.has(asset.id);
    const hasStampTag = Boolean(tagStampMode && activeStampTag && asset.tags.includes(activeStampTag));
    const stampColor = activeStampTag ? tagColors[activeStampTag] || getDefaultTagColor(activeStampTag) : '#6e7bf2';
    const ratio =
      asset.width > 0 && asset.height > 0 ? Math.min(2.6, Math.max(0.4, asset.height / asset.width)) : 1;

    return (
      <div
        key={asset.id}
        draggable={!tagStampMode}
        onDragStart={(e) => handleDragStart(e, asset)}
        onClick={(e) => {
          e.stopPropagation();
          if (tagStampMode && activeStampTag) {
            stampToggleTagOnAsset(asset.id, activeStampTag);
            return;
          }
          if (e.shiftKey) selectAsset(asset.id, 'range', orderedIds);
          else if (e.ctrlKey || e.metaKey) selectAsset(asset.id, 'toggle');
          else selectAsset(asset.id, 'single');
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          if (tagStampMode && activeStampTag) return;
          openLightbox(asset.id, false);
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!selectedSet.has(asset.id)) {
            selectAsset(asset.id, 'single');
          }
          setContextMenu({ x: e.clientX, y: e.clientY, asset });
        }}
        style={
          hasStampTag
            ? { boxShadow: `0 0 0 2px ${stampColor}, 0 0 0 5px ${stampColor}30` }
            : undefined
        }
        className={`group relative rounded-lg overflow-hidden bg-[#1a1a1f] cursor-pointer transition-all ${
          hasStampTag
            ? ''
            : isSelected
            ? 'ring-2 ring-[#6e7bf2] shadow-[0_0_0_4px_rgba(110,123,242,0.18)]'
            : 'ring-1 ring-[#26262e] hover:ring-[#40404c]'
        }`}
      >
        <div
          className="relative w-full overflow-hidden bg-[#18181d]"
          style={isGrid ? { aspectRatio: '1 / 1' } : { aspectRatio: `${1 / ratio}` }}
        >
          <img
            src={getThumbUrl(asset)}
            alt={asset.name}
            loading="lazy"
            draggable={false}
            className={`w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.02] ${
              globalGrayscale ? 'grayscale' : ''
            }`}
          />
          {(asset.mediaType === 'video' || asset.mediaType === 'psd') && (
            <div className="absolute top-2 right-2 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 text-[9px] font-semibold tracking-wider text-white z-10 pointer-events-none">
              {asset.mediaType === 'video' ? 'VIDEO' : 'PSD'}
            </div>
          )}

          {/* Unified clickable Heart button: always visible when favorited so you can un-favorite directly */}
          <button
            onClick={(e) => {
              e.stopPropagation();
              toggleFavoriteAssets([asset.id]);
            }}
            title={asset.favorite ? '点击取消最爱' : '加入最爱'}
            className={`absolute top-2 left-2 z-20 w-7 h-7 rounded-full backdrop-blur-sm flex items-center justify-center transition-all ${
              asset.favorite
                ? 'opacity-100 bg-black/60 ring-1 ring-rose-500/60 text-rose-500 hover:bg-rose-500/30 hover:scale-105'
                : 'opacity-0 group-hover:opacity-100 bg-black/55 text-white/75 hover:text-rose-400 hover:bg-black/75'
            }`}
          >
            <Heart
              className={`w-3.5 h-3.5 transition-transform active:scale-125 ${
                asset.favorite ? 'fill-rose-500 text-rose-500' : ''
              }`}
            />
          </button>

          {/* Persistent stamped check badge when quick-stamp mode is active */}
          {hasStampTag && activeStampTag && (
            <div
              style={{ backgroundColor: stampColor }}
              className="absolute bottom-2 right-2 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-white shadow-lg"
            >
              <Check className="w-2.5 h-2.5" />
              <span>{activeStampTag}</span>
            </div>
          )}

          {/* Quick hover actions */}
          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-between p-2 pointer-events-none">
            <div className="flex items-start justify-end gap-1 pointer-events-auto">
              {/* Add to canvas quick button */}
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  addAssetsToCanvas([asset]);
                  pushToast(`已将「${asset.name}」加入画布`, 'success');
                  if (viewMode === 'library') setViewMode('split');
                }}
                title="添加到当前画布"
                className="flex items-center gap-0.5 px-2 py-1 rounded-full bg-[#6e7bf2] hover:bg-[#828ef5] text-white text-[10px] font-medium shadow-md"
              >
                <Plus className="w-3 h-3" />
                <span>画布</span>
              </button>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-medium text-white truncate drop-shadow">
                {asset.name}
              </div>
              {asset.tags.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1">
                  {asset.tags.slice(0, 3).map((tag) => {
                    const c = tagColors[tag] || getDefaultTagColor(tag);
                    return (
                      <span
                        key={tag}
                        style={{ backgroundColor: `${c}cc` }}
                        className="px-1.5 py-0.5 rounded-full text-[9px] text-white leading-none shadow-sm"
                      >
                        {tag}
                      </span>
                    );
                  })}
                  {asset.tags.length > 3 && (
                    <span className="px-1 py-0.5 rounded-full text-[9px] bg-black/60 text-white/80 leading-none">
                      +{asset.tags.length - 3}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className="flex-1 min-w-0 h-full flex flex-col bg-[#111113] relative"
      onDragOver={(e) => {
        if (
          useAppStore.getState().draggingLibraryAssetIds.length === 0 &&
          hasDroppableExternalPayload(e.dataTransfer)
        ) {
          e.preventDefault();
          setIsFileDragOver(true);
        } else if (useAppStore.getState().draggingLibraryAssetIds.length > 0) {
          e.preventDefault();
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsFileDragOver(false);
      }}
      onDrop={handleExternalDrop}
    >
      {/* Top Toolbar */}
      <div className="h-[44px] shrink-0 border-b border-[#222228] bg-[#141418] px-3 flex items-center gap-2">
        <div className="text-[12px] font-medium text-[#d8d8e0] truncate max-w-[140px] shrink-0">
          {activeFolderName}
          <span className="ml-1.5 text-[11px] font-normal text-[#6f6f7b] tabular-nums">
            {filteredAssets.length}
          </span>
        </div>

        {/* Quick favorite filter */}
        <button
          onClick={toggleFavoritesOnly}
          title="只看红心最爱素材"
          className={`h-7 px-2 rounded-md border text-[11px] flex items-center gap-1 transition-colors shrink-0 ${
            favoritesOnly
              ? 'bg-rose-500/15 border-rose-500/40 text-rose-300'
              : 'bg-[#1d1d22] border-[#2a2a32] text-[#9898a3] hover:text-[#e4e4e8]'
          }`}
        >
          <Heart className={`w-3 h-3 ${favoritesOnly ? 'fill-rose-500 text-rose-500' : ''}`} />
          <span>最爱</span>
        </button>

        {/* File type multi-select checkboxes bar */}
        <div className="flex items-center gap-0.5 h-7 px-1.5 rounded-md bg-[#1a1a20] border border-[#282832] overflow-x-auto min-w-0 max-w-full">
          {fileTypeOptions.map(({ key, label, count }) => {
            const checked = !excludedFileTypes.includes(key);
            return (
              <label
                key={key}
                title={`${label} (${count} 张) · 取消勾选将隐藏该类型`}
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] cursor-pointer select-none shrink-0 transition-colors ${
                  checked
                    ? 'text-[#d8d8e4] hover:text-white hover:bg-white/5'
                    : 'text-[#666674] line-through opacity-75 hover:opacity-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleFileType(key)}
                  className="accent-[#6e7bf2] w-3 h-3 cursor-pointer"
                />
                <span>{label}</span>
              </label>
            );
          })}
          {excludedFileTypes.length > 0 && (
            <button
              onClick={resetFileTypes}
              title="勾选全部文件类型"
              className="ml-1 px-1.5 py-0.5 rounded text-[10px] text-[#9ba5ff] hover:text-white hover:bg-[#6e7bf2]/20 shrink-0"
            >
              全选
            </button>
          )}
        </div>

        <div className="flex-1" />

        {/* Sort */}
        <div className="flex items-center gap-1 shrink-0">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortBy)}
            className="h-7 px-2 rounded-md bg-[#1d1d22] border border-[#2a2a32] text-[11px] text-[#c8c8d2] outline-none cursor-pointer"
          >
            <option value="addedAt">最新添加</option>
            <option value="name">名称</option>
            <option value="dimensions">分辨率</option>
            <option value="size">文件大小</option>
          </select>
          <button
            onClick={toggleSortOrder}
            title={sortOrder === 'desc' ? '降序' : '升序'}
            className="w-7 h-7 rounded-md bg-[#1d1d22] border border-[#2a2a32] flex items-center justify-center text-[#9898a3] hover:text-white"
          >
            {sortOrder === 'desc' ? (
              <ArrowDownWideNarrow className="w-3.5 h-3.5" />
            ) : (
              <ArrowUpNarrowWide className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {/* Layout switch */}
        <div className="flex items-center bg-[#1d1d22] border border-[#2a2a32] rounded-md p-0.5 shrink-0">
          <button
            onClick={() => setLibraryLayout('masonry')}
            title="瀑布流视图"
            className={`w-6 h-6 rounded flex items-center justify-center ${
              libraryLayout === 'masonry'
                ? 'bg-[#2e2e37] text-white'
                : 'text-[#80808c] hover:text-[#d0d0da]'
            }`}
          >
            <PanelsTopLeft className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setLibraryLayout('grid')}
            title="方格视图"
            className={`w-6 h-6 rounded flex items-center justify-center ${
              libraryLayout === 'grid'
                ? 'bg-[#2e2e37] text-white'
                : 'text-[#80808c] hover:text-[#d0d0da]'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => setLibraryLayout('list')}
            title="列表视图"
            className={`w-6 h-6 rounded flex items-center justify-center ${
              libraryLayout === 'list'
                ? 'bg-[#2e2e37] text-white'
                : 'text-[#80808c] hover:text-[#d0d0da]'
            }`}
          >
            <List className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Thumbnail size slider (hidden in list mode) */}
        {libraryLayout !== 'list' && (
          <input
            type="range"
            min={140}
            max={340}
            step={10}
            value={columnWidth}
            onChange={(e) => setColumnWidth(Number(e.target.value))}
            title={`缩略图尺寸: ${columnWidth}px`}
            className="meowbox-slider w-20 hidden sm:block shrink-0"
          />
        )}
      </div>

      {/* Active filter pills */}
      {hasFilters && (
        <div className="px-3 py-1.5 bg-[#141418] border-b border-[#222228] flex flex-wrap items-center gap-1.5">
          {searchQuery.trim() && (
            <button
              onClick={() => setSearchQuery('')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#242432] border border-[#3a3a4c] text-[#e0e0ec] text-[11px]"
            >
              <span>文件名: {searchQuery.trim()}</span>
              <X className="w-3 h-3 opacity-70" />
            </button>
          )}
          {favoritesOnly && (
            <button
              onClick={() => setFavoritesOnly(false)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-300 text-[11px]"
            >
              <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
              <span>仅看最爱</span>
              <X className="w-3 h-3 opacity-70" />
            </button>
          )}
          {excludedFileTypes.map((key) => (
            <button
              key={key}
              onClick={() => toggleFileType(key)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#6e7bf2]/15 border border-[#6e7bf2]/40 text-[#c8ceff] text-[11px]"
            >
              <span>已隐藏: {getFileTypeLabel(key)}</span>
              <X className="w-3 h-3 opacity-70" />
            </button>
          ))}
          {tagFilters.map((t) => {
            const c = tagColors[t] || getDefaultTagColor(t);
            return (
              <button
                key={t}
                onClick={() => toggleTagFilter(t)}
                style={{ backgroundColor: `${c}28`, borderColor: `${c}66` }}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[#f0f0f5] text-[11px]"
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c }} />
                <span>{t}</span>
                <X className="w-3 h-3 opacity-70" />
              </button>
            );
          })}
          <button
            onClick={clearAllFilters}
            className="text-[11px] text-[#8e8e98] hover:text-white ml-1"
          >
            重置筛选
          </button>
        </div>
      )}

      {/* Quick-Stamp Tagging Mode Banner */}
      {tagStampMode && (
        <div className="px-3 py-1.5 bg-[#1b1b28] border-b border-[#6e7bf2]/40 flex items-center gap-2 text-[11px] shrink-0">
          <Tag className="w-3.5 h-3.5 text-[#9ba5ff] shrink-0" />
          {activeStampTag ? (
            <>
              <span
                style={{
                  backgroundColor: tagColors[activeStampTag] || getDefaultTagColor(activeStampTag),
                }}
                className="px-2 py-0.5 rounded-full text-white font-medium shrink-0"
              >
                {activeStampTag}
              </span>
              <span className="text-[#c8c8dc] truncate">
                贴标模式已开启：单击下方图片直接添加或移除该标签
              </span>
            </>
          ) : (
            <span className="text-[#c8c8dc] truncate">
              贴标模式已开启：请先在左侧「标签」栏单击一个要标注的标签
            </span>
          )}
          <button
            onClick={() => setTagStampMode(false)}
            className="ml-auto px-2 py-0.5 rounded bg-[#272738] hover:bg-[#333348] text-[#dcdce8] shrink-0"
          >
            退出贴标
          </button>
        </div>
      )}

      {/* Non-blocking Indexing Progress Bar */}
      {indexProgress?.active && (
        <div className="px-3 py-1.5 bg-[#191922] border-b border-[#2a2a38] flex items-center gap-3 text-[11px] shrink-0">
          <div className="w-2 h-2 rounded-full bg-[#6e7bf2] animate-pulse shrink-0" />
          <span className="text-[#d4d4e0] truncate">{indexProgress.label || '正在索引本地图片…'}</span>
          <span className="text-[#8e8e9e] tabular-nums shrink-0">
            {indexProgress.total > 0
              ? `${indexProgress.processed} / ${indexProgress.total}`
              : `${indexProgress.processed}`}
          </span>
          <div className="flex-1 max-w-[180px] h-1.5 bg-[#262632] rounded-full overflow-hidden ml-auto">
            <div
              className="h-full bg-[#6e7bf2] transition-all duration-150"
              style={{
                width:
                  indexProgress.total > 0
                    ? `${Math.min(100, Math.round((indexProgress.processed / indexProgress.total) * 100))}%`
                    : '35%',
              }}
            />
          </div>
        </div>
      )}

      {/* Main Content */}
      <div
        ref={scrollRef}
        onClick={() => clearAssetSelection()}
        onScroll={(e) => {
          if (!hasMore) return;
          const el = e.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 700) {
            setVisibleCount((prev) => Math.min(filteredAssets.length, prev + 120));
          }
        }}
        className="flex-1 overflow-y-auto p-3.5"
      >
        {filteredAssets.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-6 py-16">
            {totalAssets === 0 ? (
              <>
                <div className="w-14 h-14 rounded-2xl bg-[#1c1c22] border border-[#2a2a33] flex items-center justify-center mb-4">
                  <ImagePlus className="w-6 h-6 text-[#6e7bf2]" />
                </div>
                <h2 className="text-[15px] font-semibold text-[#f0f0f2] mb-1.5">
                  开始建立你的参考图库
                </h2>
                <p className="text-[12px] text-[#82828e] max-w-sm leading-relaxed mb-5">
                  支持直接从资源管理器拖入图片或文件夹，也支持原地索引电脑中已有的素材目录（不重复复制文件），或直接 <kbd className="px-1.5 py-0.5 rounded bg-[#222228] border border-[#32323c] text-[#d0d0da]">Ctrl+V</kbd> 粘贴剪贴板截图。
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    onClick={() => importFiles()}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium transition-colors"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>导入本地图片</span>
                  </button>
                  <button
                    onClick={() => indexFolder()}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#202026] hover:bg-[#2a2a32] border border-[#2f2f38] text-[#e4e4e8] text-[12px] transition-colors"
                  >
                    <HardDrive className="w-4 h-4" />
                    <span>索引素材文件夹</span>
                  </button>
                  <button
                    onClick={() => pasteClipboardImage()}
                    className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#202026] hover:bg-[#2a2a32] border border-[#2f2f38] text-[#c8c8d2] text-[12px] transition-colors"
                  >
                    <Clipboard className="w-4 h-4" />
                    <span>粘贴剪贴板</span>
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-[13px] text-[#9898a3] mb-3">没有符合当前筛选条件的参考图</p>
                <button
                  onClick={clearAllFilters}
                  className="px-3 py-1.5 rounded-md bg-[#23232a] hover:bg-[#2e2e37] text-[12px] text-[#e4e4e8]"
                >
                  清除全部筛选条件
                </button>
              </>
            )}
          </div>
        ) : libraryLayout === 'masonry' ? (
          <>
            <div className="flex items-start" style={{ gap: `${gap}px` }}>
              {masonryColumns.map((col, ci) => (
                <div key={ci} className="flex-1 min-w-0 flex flex-col" style={{ gap: `${gap}px` }}>
                  {col.map((asset) => renderAssetCard(asset, false))}
                </div>
              ))}
            </div>
            {hasMore && (
              <div className="flex justify-center py-6">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setVisibleCount((prev) => Math.min(filteredAssets.length, prev + 120));
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#1d1d24] hover:bg-[#272731] border border-[#2d2d37] text-[12px] text-[#c8c8d4]"
                >
                  加载更多（已显示 {visibleAssets.length} / {filteredAssets.length} 张）
                </button>
              </div>
            )}
          </>
        ) : libraryLayout === 'list' ? (
          <>
            <div className="w-full rounded-lg border border-[#24242c] overflow-hidden bg-[#151519]">
              <div className="grid grid-cols-[minmax(0,2.2fr)_minmax(110px,1.5fr)_90px_76px_64px] items-center gap-3 px-3 py-2 border-b border-[#24242c] bg-[#18181d] text-[11px] text-[#787885] font-medium">
                <div>名称</div>
                <div className="hidden sm:block">标签</div>
                <div className="hidden md:block text-right">分辨率</div>
                <div className="hidden md:block text-right">大小</div>
                <div className="text-right">操作</div>
              </div>
              <div className="divide-y divide-[#202027]">
                {visibleAssets.map((asset) => {
                  const isSelected = selectedSet.has(asset.id);
                  const hasStampTag = Boolean(
                    tagStampMode && activeStampTag && asset.tags.includes(activeStampTag)
                  );
                  const stampColor = activeStampTag
                    ? tagColors[activeStampTag] || getDefaultTagColor(activeStampTag)
                    : '#6e7bf2';
                  return (
                    <div
                      key={asset.id}
                      draggable={!tagStampMode}
                      onDragStart={(e) => handleDragStart(e, asset)}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (tagStampMode && activeStampTag) {
                          stampToggleTagOnAsset(asset.id, activeStampTag);
                          return;
                        }
                        if (e.shiftKey) selectAsset(asset.id, 'range', orderedIds);
                        else if (e.ctrlKey || e.metaKey) selectAsset(asset.id, 'toggle');
                        else selectAsset(asset.id, 'single');
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (tagStampMode && activeStampTag) return;
                        openLightbox(asset.id, false);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (!selectedSet.has(asset.id)) selectAsset(asset.id, 'single');
                        setContextMenu({ x: e.clientX, y: e.clientY, asset });
                      }}
                      style={
                        hasStampTag ? { boxShadow: `inset 3px 0 0 ${stampColor}` } : undefined
                      }
                      className={`group grid grid-cols-[minmax(0,2.2fr)_minmax(110px,1.5fr)_90px_76px_64px] items-center gap-3 px-3 py-1.5 cursor-pointer transition-colors ${
                        hasStampTag
                          ? 'bg-[#212130] text-white'
                          : isSelected
                          ? 'bg-[#6e7bf2]/15 text-white'
                          : 'hover:bg-[#1c1c22] text-[#dcdce4]'
                      }`}
                    >
                      {/* Name + Heart + Thumb */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavoriteAssets([asset.id]);
                          }}
                          title={asset.favorite ? '点击取消最爱' : '加入最爱'}
                          className={`p-1 rounded-full shrink-0 transition-colors ${
                            asset.favorite
                              ? 'text-rose-500 hover:bg-rose-500/15'
                              : 'text-[#5c5c68] hover:text-rose-400 hover:bg-white/5'
                          }`}
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              asset.favorite ? 'fill-rose-500 text-rose-500' : ''
                            }`}
                          />
                        </button>
                        <img
                          src={getThumbUrl(asset)}
                          alt={asset.name}
                          loading="lazy"
                          draggable={false}
                          className={`w-10 h-10 rounded-md object-cover bg-[#111113] border border-[#2a2a32] shrink-0 ${
                            globalGrayscale ? 'grayscale' : ''
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="truncate text-[12px] font-medium">{asset.name}</span>
                            <span className="px-1 py-0.5 rounded bg-[#23232b] text-[10px] text-[#8e8e9c] shrink-0">
                              {asset.ext}
                            </span>
                          </div>
                          {asset.note && (
                            <div className="text-[11px] text-[#787886] truncate mt-0.5">
                              {asset.note}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Tags */}
                      <div className="hidden sm:flex flex-wrap gap-1 min-w-0 overflow-hidden max-h-[26px]">
                        {asset.tags.slice(0, 4).map((tag) => {
                          const c = tagColors[tag] || getDefaultTagColor(tag);
                          return (
                            <span
                              key={tag}
                              style={{
                                backgroundColor: `${c}28`,
                                borderColor: `${c}66`,
                              }}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] text-[#ececf2] leading-none"
                            >
                              <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: c }} />
                              {tag}
                            </span>
                          );
                        })}
                        {asset.tags.length > 4 && (
                          <span className="text-[10px] text-[#787886] self-center">
                            +{asset.tags.length - 4}
                          </span>
                        )}
                      </div>

                      {/* Dimensions */}
                      <div className="hidden md:block text-right text-[11px] text-[#9898a6] tabular-nums">
                        {asset.width > 0 ? `${asset.width}×${asset.height}` : '—'}
                      </div>

                      {/* File Size */}
                      <div className="hidden md:block text-right text-[11px] text-[#828290] tabular-nums">
                        {formatBytes(asset.sizeBytes)}
                      </div>

                      {/* Quick Action */}
                      <div className="flex justify-end">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            addAssetsToCanvas([asset]);
                            pushToast(`已将「${asset.name}」加入画布`, 'success');
                            if (viewMode === 'library') setViewMode('split');
                          }}
                          title="添加到当前画布"
                          className="opacity-70 group-hover:opacity-100 flex items-center gap-0.5 px-2 py-1 rounded-md bg-[#262630] hover:bg-[#6e7bf2] text-[#d8d8e2] hover:text-white text-[11px] transition-colors"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            {hasMore && (
              <div className="flex justify-center py-6">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setVisibleCount((prev) => Math.min(filteredAssets.length, prev + 120));
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#1d1d24] hover:bg-[#272731] border border-[#2d2d37] text-[12px] text-[#c8c8d4]"
                >
                  加载更多（已显示 {visibleAssets.length} / {filteredAssets.length} 张）
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <div
              className="grid"
              style={{
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
                gap: `${gap}px`,
              }}
            >
              {visibleAssets.map((asset) => renderAssetCard(asset, true))}
            </div>
            {hasMore && (
              <div className="flex justify-center py-6">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setVisibleCount((prev) => Math.min(filteredAssets.length, prev + 120));
                  }}
                  className="px-4 py-1.5 rounded-lg bg-[#1d1d24] hover:bg-[#272731] border border-[#2d2d37] text-[12px] text-[#c8c8d4]"
                >
                  加载更多（已显示 {visibleAssets.length} / {filteredAssets.length} 张）
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating Batch Action Bar (appears when 2+ images selected) */}
      {selectedAssetIds.length >= 2 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2"
        >
          {batchTagOpen && (
            <div className="w-[320px] max-w-[90vw] p-3 rounded-xl bg-[#1a1a22]/98 backdrop-blur-md border border-[#323240] shadow-2xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-medium text-[#f0f0f2]">
                  批量标注标签（{selectedAssetIds.length} 张）
                </span>
                <button
                  onClick={() => setBatchTagOpen(false)}
                  className="text-[#80808c] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex gap-1.5">
                <input
                  autoFocus
                  type="text"
                  value={batchTagInput}
                  onChange={(e) => setBatchTagInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && batchTagInput.trim()) {
                      addTagToAssets(selectedAssetIds, batchTagInput, batchTagColor);
                      pushToast(
                        `已为 ${selectedAssetIds.length} 张图添加标签「${batchTagInput.trim()}」`,
                        'success'
                      );
                      setBatchTagInput('');
                    }
                  }}
                  placeholder="输入新标签名…"
                  className="flex-1 min-w-0 h-7 px-2.5 rounded-md bg-[#121217] border border-[#2c2c38] focus:border-[#6e7bf2] text-[12px] text-white outline-none"
                />
                <button
                  onClick={() => {
                    if (!batchTagInput.trim()) return;
                    addTagToAssets(selectedAssetIds, batchTagInput, batchTagColor);
                    pushToast(
                      `已为 ${selectedAssetIds.length} 张图添加标签「${batchTagInput.trim()}」`,
                      'success'
                    );
                    setBatchTagInput('');
                  }}
                  style={{ backgroundColor: batchTagColor }}
                  className="px-2.5 h-7 rounded-md text-white text-[11px] font-medium shrink-0 hover:brightness-110"
                >
                  添加
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {TAG_COLOR_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setBatchTagColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-4 h-4 rounded-full border transition-transform ${
                      batchTagColor === hex
                        ? 'scale-115 ring-1 ring-white border-white'
                        : 'border-white/15 hover:scale-110'
                    }`}
                  />
                ))}
              </div>
              {allExistingTags.length > 0 && (
                <div className="pt-1 border-t border-[#262632]">
                  <div className="text-[10px] text-[#787886] mb-1.5">点击已有标签批量增删</div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {allExistingTags.map((tag) => {
                      const color = tagColors[tag] || getDefaultTagColor(tag);
                      const countWith = allAssets.filter(
                        (a) => selectedSet.has(a.id) && a.tags.includes(tag)
                      ).length;
                      const allHave = countWith === selectedAssetIds.length;
                      const someHave = countWith > 0 && countWith < selectedAssetIds.length;
                      return (
                        <button
                          key={tag}
                          onClick={() => {
                            if (allHave) removeTagFromAssets(selectedAssetIds, tag);
                            else addTagToAssets(selectedAssetIds, tag);
                          }}
                          style={{
                            backgroundColor: allHave ? color : someHave ? `${color}28` : 'transparent',
                            borderColor: allHave || someHave ? color : '#343442',
                            borderStyle: someHave ? 'dashed' : 'solid',
                            color: allHave ? '#ffffff' : '#d8d8e4',
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border"
                        >
                          {allHave ? (
                            <Check className="w-2.5 h-2.5" />
                          ) : (
                            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                          )}
                          <span>{tag}</span>
                          {someHave && (
                            <span className="text-[10px] opacity-80 tabular-nums">
                              {countWith}/{selectedAssetIds.length}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#1a1a22]/95 backdrop-blur-md border border-[#323240] shadow-2xl">
            <span className="text-[12px] font-medium text-[#e8e8f0] px-1.5 tabular-nums">
              已选 {selectedAssetIds.length} 张
            </span>
            <div className="w-px h-4 bg-[#2e2e3a]" />
            <button
              onClick={() => setBatchTagOpen((v) => !v)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[12px] font-medium transition-colors ${
                batchTagOpen
                  ? 'bg-[#6e7bf2] text-white'
                  : 'bg-[#262632] hover:bg-[#323242] text-[#f0f0f5]'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              <span>批量加标签</span>
            </button>
            <button
              onClick={() => {
                toggleFavoriteAssets(selectedAssetIds, true);
                pushToast(`已将 ${selectedAssetIds.length} 张标为最爱`, 'success');
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#262632] hover:bg-rose-500/20 text-[#dcdce6] hover:text-rose-300 text-[12px]"
            >
              <Heart className="w-3.5 h-3.5 text-rose-400" />
              <span>最爱</span>
            </button>
            <button
              onClick={() => {
                const chosen = allAssets.filter((a) => selectedSet.has(a.id));
                addAssetsToCanvas(chosen);
                pushToast(`已将 ${chosen.length} 张加入画布`, 'success');
                if (viewMode === 'library') setViewMode('split');
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-lg bg-[#262632] hover:bg-[#323242] text-[#dcdce6] text-[12px]"
            >
              <Plus className="w-3.5 h-3.5 text-[#828ef5]" />
              <span>画布</span>
            </button>
            <button
              onClick={() => clearAssetSelection()}
              title="取消选择"
              className="w-7 h-7 rounded-lg flex items-center justify-center text-[#8e8e9c] hover:text-white hover:bg-[#2a2a36]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* External File Drag Overlay */}
      {isFileDragOver && (
        <div
          onDragLeave={() => setIsFileDragOver(false)}
          className="absolute inset-0 bg-[#111113]/85 backdrop-blur-sm border-2 border-dashed border-[#6e7bf2] m-2 rounded-xl flex flex-col items-center justify-center z-30 pointer-events-none"
        >
          <ImagePlus className="w-10 h-10 text-[#828ef5] mb-2" />
          <div className="text-[15px] font-medium text-white">松开即可导入图片、网页图片或索引文件夹</div>
          <div className="text-[12px] text-[#9898a3] mt-1">支持本地文件、浏览器图片直接拖入、PSD 与视频</div>
        </div>
      )}

      {/* Right-click Context Menu */}
      {contextMenu && (
        <div
          style={{
            left: Math.min(contextMenu.x, window.innerWidth - 200),
            top: Math.min(contextMenu.y, window.innerHeight - 240),
          }}
          onClick={(e) => e.stopPropagation()}
          className="fixed w-48 bg-[#1d1d22] border border-[#2f2f38] rounded-lg shadow-2xl py-1 z-50 text-[12px]"
        >
          <button
            onClick={() => {
              const targetAssets = selectedSet.has(contextMenu.asset.id)
                ? filteredAssets.filter((a) => selectedSet.has(a.id))
                : [contextMenu.asset];
              addAssetsToCanvas(targetAssets);
              pushToast(`已添加 ${targetAssets.length} 张参考图到画布`, 'success');
              if (viewMode === 'library') setViewMode('split');
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#e4e4e8] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Plus className="w-3.5 h-3.5 text-[#828ef5]" />
            <span>
              添加到画布
              {selectedSet.has(contextMenu.asset.id) && selectedAssetIds.length > 1
                ? ` (${selectedAssetIds.length})`
                : ''}
            </span>
          </button>
          <button
            onClick={() => {
              const ids = selectedSet.has(contextMenu.asset.id)
                ? selectedAssetIds
                : [contextMenu.asset.id];
              toggleFavoriteAssets(ids, !contextMenu.asset.favorite);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Heart
              className={`w-3.5 h-3.5 ${
                contextMenu.asset.favorite ? 'fill-rose-500 text-rose-500' : 'text-rose-400'
              }`}
            />
            <span>{contextMenu.asset.favorite ? '取消最爱' : '加入最爱'}</span>
          </button>
          <button
            onClick={() => {
              openLightbox(contextMenu.asset.id, false);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Eye className="w-3.5 h-3.5 opacity-75" />
            <span>大图预览与吸管取色</span>
          </button>
          <button
            onClick={async () => {
              const ok = await window.meowbox.copyImageToClipboard(contextMenu.asset.filePath);
              pushToast(ok ? '已复制原图（位图）到剪贴板' : '复制失败', ok ? 'success' : 'error');
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Copy className="w-3.5 h-3.5 opacity-75" />
            <span>复制原图（位图）</span>
          </button>
          <button
            onClick={async () => {
              const fp = contextMenu.asset.filePath;
              setContextMenu(null);
              await copyOriginalFile(fp);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <FileImage className="w-3.5 h-3.5 opacity-75" />
            <span>复制原图为文件（无压缩）</span>
          </button>
          <button
            onClick={async () => {
              const fp = contextMenu.asset.filePath;
              setContextMenu(null);
              await copyWatermarkedImage(fp);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Stamp className="w-3.5 h-3.5 text-[#828ef5]" />
            <span>复制带水印图（位图）</span>
          </button>
          <button
            onClick={async () => {
              const { filePath, name } = contextMenu.asset;
              setContextMenu(null);
              await copyWatermarkedFile(filePath, name);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <FileImage className="w-3.5 h-3.5 text-[#828ef5]" />
            <span>复制带水印图为文件（无压缩）</span>
          </button>
          <button
            onClick={async () => {
              setContextMenu(null);
              await exportWatermarkedImage(contextMenu.asset.filePath, contextMenu.asset.name);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <Download className="w-3.5 h-3.5 opacity-75" />
            <span>导出带水印 PNG</span>
          </button>
          {contextMenu.asset.colors.length > 0 && (
            <button
              onClick={() => {
                addPaletteToCanvas(
                  contextMenu.asset.colors,
                  `${contextMenu.asset.name.slice(0, 12)} 主色`
                );
                if (viewMode === 'library') setViewMode('split');
                setContextMenu(null);
              }}
              className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
            >
              <Palette className="w-3.5 h-3.5 text-emerald-400" />
              <span>提取主色调色卡</span>
            </button>
          )}
          <button
            onClick={() => {
              window.meowbox.revealInExplorer(contextMenu.asset.filePath);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <FolderOpen className="w-3.5 h-3.5 opacity-75" />
            <span>在资源管理器中显示</span>
          </button>
          <div className="h-px bg-[#2b2b34] my-1" />
          <button
            onClick={() => {
              const ids = selectedSet.has(contextMenu.asset.id)
                ? selectedAssetIds
                : [contextMenu.asset.id];
              removeAssets(ids, false);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-[#d4d4dc] hover:bg-[#2a2a33] flex items-center gap-2"
          >
            <X className="w-3.5 h-3.5 opacity-75" />
            <span>从图库移除（保留文件）</span>
          </button>
          <button
            onClick={() => {
              const ids = selectedSet.has(contextMenu.asset.id)
                ? selectedAssetIds
                : [contextMenu.asset.id];
              removeAssets(ids, true);
              setContextMenu(null);
            }}
            className="w-full px-3 py-1.5 text-left text-red-400 hover:bg-red-500/15 flex items-center gap-2"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>移至系统回收站</span>
          </button>
        </div>
      )}
    </div>
  );
}
