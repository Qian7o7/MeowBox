import { useEffect, useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CopyCheck,
  FileUp,
  Folder as FolderIcon,
  FolderOpen,
  FolderPlus,
  HardDrive,
  Heart,
  ImagePlus,
  Inbox,
  Layers,
  Link2,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { getDefaultTagColor, TAG_COLOR_PALETTE } from '../utils/color';
import {
  extractDroppedImageUrls,
  extractVirtualImageFiles,
  hasDroppableExternalPayload,
} from '../utils/dropParser';
import type { Folder, SmartView } from '../types';

export function Sidebar() {
  const assets = useAppStore((s) => s.assets);
  const folders = useAppStore((s) => s.folders);
  const indexedDirs = useAppStore((s) => s.indexedDirs);
  const boardsMeta = useAppStore((s) => s.boardsMeta);
  const activeBoard = useAppStore((s) => s.activeBoard);
  const viewMode = useAppStore((s) => s.viewMode);

  const smartView = useAppStore((s) => s.smartView);
  const setSmartView = useAppStore((s) => s.setSmartView);
  const activeFolderId = useAppStore((s) => s.activeFolderId);
  const setActiveFolderId = useAppStore((s) => s.setActiveFolderId);
  const tagFilters = useAppStore((s) => s.tagFilters);
  const toggleTagFilter = useAppStore((s) => s.toggleTagFilter);
  const clearTagFilters = useAppStore((s) => s.clearTagFilters);
  const tagColors = useAppStore((s) => s.tagColors);
  const setTagColor = useAppStore((s) => s.setTagColor);
  const tagStampMode = useAppStore((s) => s.tagStampMode);
  const setTagStampMode = useAppStore((s) => s.setTagStampMode);
  const activeStampTag = useAppStore((s) => s.activeStampTag);
  const setActiveStampTag = useAppStore((s) => s.setActiveStampTag);
  const createTag = useAppStore((s) => s.createTag);
  const renameTag = useAppStore((s) => s.renameTag);
  const deleteTag = useAppStore((s) => s.deleteTag);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);

  const importFiles = useAppStore((s) => s.importFiles);
  const importPaths = useAppStore((s) => s.importPaths);
  const importUrls = useAppStore((s) => s.importUrls);
  const importBuffers = useAppStore((s) => s.importBuffers);
  const setDraggingLibraryAssetIds = useAppStore((s) => s.setDraggingLibraryAssetIds);
  const indexFolder = useAppStore((s) => s.indexFolder);
  const rescanDir = useAppStore((s) => s.rescanDir);
  const toggleDirAutoWatch = useAppStore((s) => s.toggleDirAutoWatch);
  const setDuplicatesOpen = useAppStore((s) => s.setDuplicatesOpen);
  const setUrlImportOpen = useAppStore((s) => s.setUrlImportOpen);
  const importPurFile = useAppStore((s) => s.importPurFile);
  const createFolder = useAppStore((s) => s.createFolder);
  const renameFolder = useAppStore((s) => s.renameFolder);
  const deleteFolder = useAppStore((s) => s.deleteFolder);
  const removeIndexedDir = useAppStore((s) => s.removeIndexedDir);
  const assignAssetsToFolder = useAppStore((s) => s.assignAssetsToFolder);
  const pushToast = useAppStore((s) => s.pushToast);

  const openBoard = useAppStore((s) => s.openBoard);
  const createBoard = useAppStore((s) => s.createBoard);
  const renameBoard = useAppStore((s) => s.renameBoard);
  const duplicateBoard = useAppStore((s) => s.duplicateBoard);
  const deleteBoard = useAppStore((s) => s.deleteBoard);
  const setViewMode = useAppStore((s) => s.setViewMode);

  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [editingBoardId, setEditingBoardId] = useState<string | null>(null);
  const [editingBoardName, setEditingBoardName] = useState('');
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [editingTag, setEditingTag] = useState<string | null>(null);
  const [editingTagName, setEditingTagName] = useState('');
  const [newTagOpen, setNewTagOpen] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>(TAG_COLOR_PALETTE[6]);
  const [confirmDelete, setConfirmDelete] = useState<
    | {
        kind: 'folder';
        folderId: string;
        name: string;
        subFolderCount: number;
        assetCount: number;
        exclusiveAssetCount: number;
        hasIndexedDir: boolean;
      }
    | {
        kind: 'indexedDir';
        dirId: string;
        name: string;
        path: string;
        assetCount: number;
      }
    | null
  >(null);

  useEffect(() => {
    if (!confirmDelete) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setConfirmDelete(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDelete]);

  // Counts
  const counts = useMemo(() => {
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let uncategorized = 0;
    let favorites = 0;
    let recent = 0;
    const folderCounts = new Map<string, number>();
    const indexedDirCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();
    // Seed with all defined tags in tagColors so 0-count new tags stay visible in Sidebar
    for (const definedTag of Object.keys(tagColors)) {
      tagCounts.set(definedTag, 0);
    }

    for (const a of assets) {
      if (a.folderIds.length === 0) uncategorized++;
      if (a.favorite) favorites++;
      if (a.addedAt >= sevenDaysAgo) recent++;
      if (a.indexedDirId) {
        indexedDirCounts.set(a.indexedDirId, (indexedDirCounts.get(a.indexedDirId) ?? 0) + 1);
      }
      for (const fid of a.folderIds) {
        folderCounts.set(fid, (folderCounts.get(fid) ?? 0) + 1);
      }
      for (const t of a.tags) {
        tagCounts.set(t, (tagCounts.get(t) ?? 0) + 1);
      }
    }

    const sortedTags = Array.from(tagCounts.entries()).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0], 'zh-CN');
    });
    return {
      all: assets.length,
      uncategorized,
      favorites,
      recent,
      folderCounts,
      indexedDirCounts,
      sortedTags,
    };
  }, [assets, tagColors]);

  const requestDeleteFolder = (folder: Folder) => {
    const subIds = new Set<string>([folder.id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const f of folders) {
        if (f.parentId && subIds.has(f.parentId) && !subIds.has(f.id)) {
          subIds.add(f.id);
          changed = true;
        }
      }
    }
    const linkedIndexedDirIds = new Set(
      indexedDirs.filter((d) => subIds.has(d.folderId)).map((d) => d.id)
    );
    let assetCount = 0;
    let exclusiveAssetCount = 0;
    for (const a of assets) {
      const fromLinkedIndex = Boolean(a.indexedDirId && linkedIndexedDirIds.has(a.indexedDirId));
      const inSubFolder = a.folderIds.some((fid) => subIds.has(fid));
      if (fromLinkedIndex || inSubFolder) {
        assetCount++;
        const onlyInSub = inSubFolder && a.folderIds.every((fid) => subIds.has(fid));
        if (fromLinkedIndex || onlyInSub) {
          exclusiveAssetCount++;
        }
      }
    }
    if (assetCount === 0 && linkedIndexedDirIds.size === 0) {
      deleteFolder(folder.id, false);
      return;
    }
    setConfirmDelete({
      kind: 'folder',
      folderId: folder.id,
      name: folder.name,
      subFolderCount: Math.max(0, subIds.size - 1),
      assetCount,
      exclusiveAssetCount,
      hasIndexedDir: linkedIndexedDirIds.size > 0,
    });
  };

  const childrenMap = useMemo(() => {
    const map = new Map<string | null, Folder[]>();
    for (const f of folders) {
      const list = map.get(f.parentId) ?? [];
      list.push(f);
      map.set(f.parentId, list);
    }
    return map;
  }, [folders]);

  const toggleExpand = (id: string) => {
    setExpandedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleFolderDrop = async (e: React.DragEvent, folderId: string) => {
    e.preventDefault();
    setDragOverFolderId(null);

    const draggingIds = useAppStore.getState().draggingLibraryAssetIds;
    if (draggingIds.length > 0) {
      setDraggingLibraryAssetIds([]);
      assignAssetsToFolder(draggingIds, folderId, true);
      pushToast(`已将 ${draggingIds.length} 张图片添加到文件夹`, 'success');
      return;
    }

    const raw = e.dataTransfer.getData('application/x-meowbox-assets');
    if (raw) {
      try {
        const ids = JSON.parse(raw) as string[];
        if (ids.length > 0) {
          assignAssetsToFolder(ids, folderId, true);
          pushToast(`已将 ${ids.length} 张图片添加到文件夹`, 'success');
        }
      } catch {
        // ignore
      }
      return;
    }

    const files = Array.from(e.dataTransfer.files);
    const diskPaths = files.map((f) => window.meowbox.getPathForFile(f)).filter(Boolean);
    if (diskPaths.length > 0) {
      await importPaths(diskPaths, folderId);
      return;
    }

    const { urls, referer } = extractDroppedImageUrls(e.dataTransfer);
    const virtualFiles = files.length > 0 ? await extractVirtualImageFiles(files) : [];
    if (urls.length > 0) {
      const added = await importUrls(urls, folderId, referer, virtualFiles.length > 0);
      if (added.length > 0) return;
    }
    if (virtualFiles.length > 0) {
      await importBuffers(virtualFiles, folderId);
    }
  };

  const renderFolderTree = (parentId: string | null, depth = 0) => {
    const list = childrenMap.get(parentId) ?? [];
    if (list.length === 0) return null;
    return list.map((folder) => {
      const kids = childrenMap.get(folder.id) ?? [];
      const hasKids = kids.length > 0;
      const expanded = expandedFolders.has(folder.id);
      const isActive = activeFolderId === folder.id;
      const isDragOver = dragOverFolderId === folder.id;
      const directCount = counts.folderCounts.get(folder.id) ?? 0;

      return (
        <div key={folder.id}>
          <div
            onDragOver={(e) => {
              if (
                useAppStore.getState().draggingLibraryAssetIds.length > 0 ||
                hasDroppableExternalPayload(e.dataTransfer)
              ) {
                e.preventDefault();
                setDragOverFolderId(folder.id);
              }
            }}
            onDragLeave={() => {
              if (dragOverFolderId === folder.id) setDragOverFolderId(null);
            }}
            onDrop={(e) => handleFolderDrop(e, folder.id)}
            onClick={() => setActiveFolderId(folder.id)}
            style={{ paddingLeft: `${8 + depth * 12}px` }}
            className={`group flex items-center gap-1 pr-2 py-1 rounded-md cursor-pointer text-[12px] transition-colors ${
              isDragOver
                ? 'bg-[#6e7bf2]/25 ring-1 ring-[#6e7bf2] text-white'
                : isActive
                ? 'bg-[#26262e] text-[#f0f0f2] font-medium'
                : 'text-[#a2a2ad] hover:bg-[#1f1f25] hover:text-[#e4e4e8]'
            }`}
          >
            <button
              onClick={(e) => {
                e.stopPropagation();
                toggleExpand(folder.id);
              }}
              className={`w-4 h-4 flex items-center justify-center shrink-0 rounded hover:bg-white/10 ${
                hasKids ? 'opacity-70' : 'opacity-0 pointer-events-none'
              }`}
            >
              {expanded ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>

            {isActive || expanded ? (
              <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#828ef5]" />
            ) : (
              <FolderIcon className="w-3.5 h-3.5 shrink-0 opacity-70" />
            )}

            {editingFolderId === folder.id ? (
              <input
                autoFocus
                value={editingFolderName}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setEditingFolderName(e.target.value)}
                onBlur={() => {
                  renameFolder(folder.id, editingFolderName);
                  setEditingFolderId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    renameFolder(folder.id, editingFolderName);
                    setEditingFolderId(null);
                  } else if (e.key === 'Escape') {
                    setEditingFolderId(null);
                  }
                }}
                className="flex-1 min-w-0 bg-[#121216] border border-[#6e7bf2] rounded px-1 py-0.5 text-[12px] text-white outline-none"
              />
            ) : (
              <span className="flex-1 truncate">{folder.name}</span>
            )}

            <div className="hidden group-hover:flex items-center gap-0.5">
              <button
                title="新建子文件夹"
                onClick={(e) => {
                  e.stopPropagation();
                  const created = createFolder('新建文件夹', folder.id);
                  setExpandedFolders((prev) => new Set(prev).add(folder.id));
                  setEditingFolderId(created.id);
                  setEditingFolderName(created.name);
                }}
                className="p-0.5 rounded hover:bg-white/10 text-[#9898a3] hover:text-white"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                title="重命名"
                onClick={(e) => {
                  e.stopPropagation();
                  setEditingFolderId(folder.id);
                  setEditingFolderName(folder.name);
                }}
                className="p-0.5 rounded hover:bg-white/10 text-[#9898a3] hover:text-white"
              >
                <Pencil className="w-3 h-3" />
              </button>
              <button
                title="移除文件夹"
                onClick={(e) => {
                  e.stopPropagation();
                  requestDeleteFolder(folder);
                }}
                className="p-0.5 rounded hover:bg-red-500/20 text-[#9898a3] hover:text-red-400"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>

            {directCount > 0 && (
              <span className="group-hover:hidden text-[11px] text-[#666672] tabular-nums">
                {directCount}
              </span>
            )}
          </div>
          {hasKids && expanded && renderFolderTree(folder.id, depth + 1)}
        </div>
      );
    });
  };

  const smartItems: { id: SmartView; label: string; icon: React.ReactNode; count: number }[] = [
    { id: 'all', label: '全部素材', icon: <Layers className="w-3.5 h-3.5" />, count: counts.all },
    {
      id: 'uncategorized',
      label: '未分类',
      icon: <Inbox className="w-3.5 h-3.5" />,
      count: counts.uncategorized,
    },
    {
      id: 'favorites',
      label: '最爱',
      icon: <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-500/80" />,
      count: counts.favorites,
    },
    {
      id: 'recent',
      label: '最近 7 天',
      icon: <Clock className="w-3.5 h-3.5" />,
      count: counts.recent,
    },
  ];

  return (
    <aside className="w-[232px] shrink-0 bg-[#16161a] border-r border-[#25252b] flex flex-col overflow-hidden">
      {/* Quick Import Actions */}
      <div className="p-2.5 space-y-1.5 border-b border-[#232329]">
        <div className="grid grid-cols-2 gap-1.5">
          <button
            onClick={() => importFiles()}
            className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>导入图片</span>
          </button>
          <button
            onClick={() => indexFolder()}
            className="flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#232329] hover:bg-[#2d2d35] text-[#d8d8e0] text-[12px] transition-colors"
          >
            <HardDrive className="w-3.5 h-3.5" />
            <span>索引目录</span>
          </button>
        </div>
        <button
          onClick={() => setUrlImportOpen(true)}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md bg-[#1e1e28] hover:bg-[#282836] border border-[#2d2d3c] text-[#c8ccff] text-[11px] transition-colors"
        >
          <Link2 className="w-3.5 h-3.5 text-[#8c97ff]" />
          <span>使用画板 / 链接导入</span>
        </button>
      </div>

      {/* Filename Search Bar */}
      <div className="px-2.5 py-2 border-b border-[#232329]">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#6f6f7b] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索文件名…"
            className="w-full h-7 pl-8 pr-6 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-[#f0f0f2] placeholder-[#686874] outline-none transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              title="清空搜索"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#72727e] hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Sections */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-4">
        {/* Boards Section */}
        <section>
          <div className="flex items-center justify-between px-1.5 mb-1">
            <span className="text-[11px] font-medium tracking-wide text-[#72727e]">画布</span>
            <div className="flex items-center gap-0.5">
              <button
                onClick={() => importPurFile()}
                title="导入 PureRef (.pur) 参考板"
                className="w-5 h-5 rounded flex items-center justify-center text-[#72727e] hover:text-[#9ba5ff] hover:bg-[#26262d]"
              >
                <FileUp className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => createBoard()}
                title="新建画布"
                className="w-5 h-5 rounded flex items-center justify-center text-[#72727e] hover:text-[#f0f0f2] hover:bg-[#26262d]"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <div className="space-y-0.5">
            {boardsMeta.map((board) => {
              const isCurrent = activeBoard?.id === board.id;
              return (
                <div
                  key={board.id}
                  onClick={() => {
                    openBoard(board.id);
                    if (viewMode === 'library') setViewMode('split');
                  }}
                  className={`group flex items-center gap-2 px-2 py-1.5 rounded-md cursor-pointer text-[12px] transition-colors ${
                    isCurrent
                      ? 'bg-[#26262e] text-[#f0f0f2] font-medium'
                      : 'text-[#a2a2ad] hover:bg-[#1f1f25] hover:text-[#e4e4e8]'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      isCurrent ? 'bg-[#6e7bf2]' : 'bg-[#464652]'
                    }`}
                  />
                  {editingBoardId === board.id ? (
                    <input
                      autoFocus
                      value={editingBoardName}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => setEditingBoardName(e.target.value)}
                      onBlur={() => {
                        renameBoard(board.id, editingBoardName);
                        setEditingBoardId(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          renameBoard(board.id, editingBoardName);
                          setEditingBoardId(null);
                        } else if (e.key === 'Escape') {
                          setEditingBoardId(null);
                        }
                      }}
                      className="flex-1 min-w-0 bg-[#121216] border border-[#6e7bf2] rounded px-1 py-0.5 text-[12px] text-white outline-none"
                    />
                  ) : (
                    <span className="flex-1 truncate">{board.name}</span>
                  )}

                  <div className="hidden group-hover:flex items-center gap-0.5">
                    <button
                      title="重命名"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingBoardId(board.id);
                        setEditingBoardName(board.name);
                      }}
                      className="p-0.5 rounded hover:bg-white/10 text-[#9898a3] hover:text-white"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      title="复制画布"
                      onClick={(e) => {
                        e.stopPropagation();
                        duplicateBoard(board.id);
                      }}
                      className="p-0.5 rounded hover:bg-white/10 text-[#9898a3] hover:text-white"
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {boardsMeta.length > 1 && (
                      <button
                        title="删除画布"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteBoard(board.id);
                        }}
                        className="p-0.5 rounded hover:bg-red-500/20 text-[#9898a3] hover:text-red-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <span className="group-hover:hidden text-[11px] text-[#666672] tabular-nums">
                    {board.itemCount}
                  </span>
                </div>
              );
            })}
          </div>
        </section>

        {/* Smart Library Filters */}
        <section>
          <div className="flex items-center justify-between px-1.5 mb-1">
            <span className="text-[11px] font-medium tracking-wide text-[#72727e]">图库</span>
            <button
              onClick={() => setDuplicatesOpen(true)}
              title="检测并清理重复图片"
              className="flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-[#7c7c8a] hover:text-[#f0f0f5] hover:bg-[#26262e]"
            >
              <CopyCheck className="w-3 h-3" />
              <span>查重</span>
            </button>
          </div>
          <div className="space-y-0.5">
            {smartItems.map((item) => {
              const active = !activeFolderId && smartView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setSmartView(item.id)}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[12px] transition-colors ${
                    active
                      ? 'bg-[#26262e] text-[#f0f0f2] font-medium'
                      : 'text-[#a2a2ad] hover:bg-[#1f1f25] hover:text-[#e4e4e8]'
                  }`}
                >
                  <span className={active ? 'text-[#828ef5]' : 'opacity-70'}>{item.icon}</span>
                  <span className="flex-1 text-left truncate">{item.label}</span>
                  <span className="text-[11px] text-[#666672] tabular-nums">{item.count}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Folders Tree */}
        <section>
          <div className="flex items-center justify-between px-1.5 mb-1">
            <span className="text-[11px] font-medium tracking-wide text-[#72727e]">文件夹</span>
            <button
              onClick={() => {
                const created = createFolder('新建文件夹', null);
                setEditingFolderId(created.id);
                setEditingFolderName(created.name);
              }}
              title="新建文件夹"
              className="w-5 h-5 rounded flex items-center justify-center text-[#72727e] hover:text-[#f0f0f2] hover:bg-[#26262d]"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </div>
          {folders.length === 0 ? (
            <div className="px-2 py-2 text-[11px] text-[#5e5e68]">
              拖拽图片到文件夹快速分类
            </div>
          ) : (
            <div className="space-y-0.5">{renderFolderTree(null, 0)}</div>
          )}
        </section>

        {/* Indexed Local Directories */}
        {indexedDirs.length > 0 && (
          <section>
            <div className="px-1.5 mb-1">
              <span className="text-[11px] font-medium tracking-wide text-[#72727e]">
                本地索引目录
              </span>
            </div>
            <div className="space-y-1">
              {indexedDirs.map((dir) => {
                const liveCount = counts.indexedDirCounts.get(dir.id) ?? 0;
                return (
                  <div
                    key={dir.id}
                    title={dir.path}
                    className="group flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] text-[#90909c] hover:bg-[#1f1f25]"
                  >
                    <HardDrive className="w-3 h-3 shrink-0 opacity-60" />
                    <span className="flex-1 truncate">{dir.name}</span>
                    <span className="text-[#5e5e68] tabular-nums">{liveCount}</span>
                    <button
                      title={dir.autoWatch === false ? '开启自动监听同步' : '自动监听中（点击暂停）'}
                      onClick={() => toggleDirAutoWatch(dir.id)}
                      className={`p-0.5 rounded hover:bg-white/10 ${
                        dir.autoWatch === false ? 'text-[#5c5c68]' : 'text-emerald-400'
                      }`}
                    >
                      <Radio className="w-3 h-3" />
                    </button>
                    <button
                      title="重新扫描同步新增/删除文件"
                      onClick={() => rescanDir(dir.id)}
                      className="p-0.5 rounded hover:bg-white/10 text-[#8e8e98] hover:text-[#f0f0f2]"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                    <button
                      title="移除索引目录及图库素材（不删除硬盘文件）"
                      onClick={() =>
                        setConfirmDelete({
                          kind: 'indexedDir',
                          dirId: dir.id,
                          name: dir.name,
                          path: dir.path,
                          assetCount: liveCount,
                        })
                      }
                      className="p-0.5 rounded hover:bg-red-500/20 text-[#8e8e98] hover:text-red-400"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* Tags Section: direct add/edit + Stamp vs Filter checkbox mode */}
        <section className="pb-4">
          <div className="flex items-center justify-between gap-1 px-1.5 mb-1.5">
            <span className="text-[11px] font-medium tracking-wide text-[#72727e] flex items-center gap-1 shrink-0">
              <Tag className="w-3 h-3" />
              标签
            </span>

            <div className="flex items-center gap-1.5">
              {/* Stamp Mode Checkbox Toggle */}
              <label
                title="勾选后：单击标签再单击右侧图片即可直接添加/移除标签；取消勾选则单击标签为筛选"
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer text-[10px] transition-colors ${
                  tagStampMode
                    ? 'bg-[#6e7bf2]/20 text-[#b4beff] ring-1 ring-[#6e7bf2]/50'
                    : 'text-[#80808e] hover:text-[#d8d8e4]'
                }`}
              >
                <input
                  type="checkbox"
                  checked={tagStampMode}
                  onChange={(e) => setTagStampMode(e.target.checked)}
                  className="accent-[#6e7bf2] w-3 h-3 cursor-pointer"
                />
                <span>贴标</span>
              </label>

              <button
                onClick={() => setNewTagOpen((v) => !v)}
                title="新建标签"
                className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${
                  newTagOpen
                    ? 'bg-[#6e7bf2]/25 text-[#b4beff]'
                    : 'text-[#72727e] hover:text-[#f0f0f2] hover:bg-[#26262d]'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
              </button>

              {!tagStampMode && tagFilters.length > 0 && (
                <button
                  onClick={clearTagFilters}
                  className="text-[10px] text-[#828ef5] hover:underline"
                >
                  清除
                </button>
              )}
            </div>
          </div>

          {/* Inline Add New Tag Box */}
          {newTagOpen && (
            <div className="mx-1 mb-2 p-2 rounded-lg bg-[#1d1d24] border border-[#2f2f3b] space-y-2">
              <div className="flex gap-1">
                <input
                  autoFocus
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newTagName.trim()) {
                      const created = createTag(newTagName, newTagColor);
                      if (created && tagStampMode) setActiveStampTag(created);
                      setNewTagName('');
                    } else if (e.key === 'Escape') {
                      setNewTagOpen(false);
                    }
                  }}
                  placeholder="新标签名称…"
                  className="flex-1 min-w-0 h-6 px-2 rounded bg-[#121217] border border-[#2c2c38] focus:border-[#6e7bf2] text-[11px] text-white outline-none"
                />
                <button
                  onClick={() => {
                    if (!newTagName.trim()) return;
                    const created = createTag(newTagName, newTagColor);
                    if (created && tagStampMode) setActiveStampTag(created);
                    setNewTagName('');
                  }}
                  style={{ backgroundColor: newTagColor }}
                  className="px-2 h-6 rounded text-white text-[10px] font-medium shrink-0 hover:brightness-110"
                >
                  添加
                </button>
              </div>
              <div className="flex flex-wrap gap-1">
                {TAG_COLOR_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => setNewTagColor(hex)}
                    style={{ backgroundColor: hex }}
                    className={`w-3.5 h-3.5 rounded-full border ${
                      newTagColor === hex ? 'border-white scale-115' : 'border-white/15 hover:scale-110'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {counts.sortedTags.length === 0 ? (
            <div className="px-2 py-1 text-[11px] text-[#5e5e68]">点击右上 + 创建彩色标签</div>
          ) : (
            <div className="flex flex-wrap gap-1.5 px-1">
              {counts.sortedTags.slice(0, 80).map(([tag, count]) => {
                const active = tagStampMode
                  ? activeStampTag === tag
                  : tagFilters.includes(tag);
                const color = tagColors[tag] || getDefaultTagColor(tag);
                const editorOpen = editingTag === tag;
                return (
                  <div key={tag} className="relative">
                    <button
                      onClick={() => {
                        if (tagStampMode) {
                          setActiveStampTag(activeStampTag === tag ? null : tag);
                        } else {
                          toggleTagFilter(tag);
                        }
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setEditingTag(editorOpen ? null : tag);
                        setEditingTagName(tag);
                      }}
                      title={
                        tagStampMode
                          ? `点击选中「${tag}」，再点击右侧图片直接贴标 · 右键编辑`
                          : `点击筛选「${tag}」 · 右键编辑/改色/删除`
                      }
                      style={{
                        backgroundColor: active ? color : `${color}22`,
                        borderColor: active ? color : `${color}55`,
                        color: active ? '#ffffff' : '#e4e4ec',
                      }}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] border transition-all hover:brightness-110 ${
                        tagStampMode && active ? 'ring-2 ring-white/70 ring-offset-1 ring-offset-[#16161a]' : ''
                      }`}
                    >
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTag(editorOpen ? null : tag);
                          setEditingTagName(tag);
                        }}
                        title="编辑标签名称或颜色"
                        style={{ backgroundColor: active ? '#ffffff' : color }}
                        className="w-2 h-2 rounded-full shrink-0 hover:scale-125 transition-transform"
                      />
                      <span>{tag}</span>
                      <span className={active ? 'opacity-85' : 'opacity-60'}>{count}</span>
                    </button>

                    {editorOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="absolute left-0 top-full mt-1 p-2 rounded-lg bg-[#1d1d24] border border-[#32323e] shadow-2xl z-40 w-[168px] space-y-2"
                      >
                        <div className="flex gap-1">
                          <input
                            autoFocus
                            value={editingTagName}
                            onChange={(e) => setEditingTagName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                renameTag(tag, editingTagName);
                                setEditingTag(null);
                              } else if (e.key === 'Escape') {
                                setEditingTag(null);
                              }
                            }}
                            className="flex-1 min-w-0 h-6 px-1.5 rounded bg-[#121217] border border-[#2c2c38] focus:border-[#6e7bf2] text-[11px] text-white outline-none"
                          />
                          <button
                            onClick={() => {
                              renameTag(tag, editingTagName);
                              setEditingTag(null);
                            }}
                            className="px-1.5 h-6 rounded bg-[#6e7bf2] text-white text-[10px] shrink-0"
                          >
                            保存
                          </button>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {TAG_COLOR_PALETTE.map((hex) => (
                            <button
                              key={hex}
                              onClick={() => setTagColor(tag, hex)}
                              style={{ backgroundColor: hex }}
                              className={`w-4 h-4 rounded-full border ${
                                hex === color
                                  ? 'border-white scale-110'
                                  : 'border-white/15 hover:scale-110'
                              }`}
                            />
                          ))}
                        </div>
                        <div className="flex justify-between items-center pt-1 border-t border-[#2a2a36]">
                          <button
                            onClick={() => {
                              deleteTag(tag);
                              setEditingTag(null);
                            }}
                            className="text-[10px] text-red-400 hover:underline flex items-center gap-0.5"
                          >
                            <Trash2 className="w-2.5 h-2.5" /> 删除标签
                          </button>
                          <button
                            onClick={() => setEditingTag(null)}
                            className="text-[10px] text-[#888896] hover:text-white"
                          >
                            关闭
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 no-drag"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[440px] bg-[#18181f] border border-[#2f2f3d] rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-3.5 border-b border-[#262632] bg-[#14141a] flex items-center justify-between">
              <span className="text-[14px] font-semibold text-[#f0f0f5] truncate">
                {confirmDelete.kind === 'folder'
                  ? `移除文件夹「${confirmDelete.name}」`
                  : `移除本地索引目录「${confirmDelete.name}」`}
              </span>
              <button
                onClick={() => setConfirmDelete(null)}
                className="w-7 h-7 rounded-md flex items-center justify-center text-[#8e8e9c] hover:text-white hover:bg-[#272733]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {confirmDelete.kind === 'folder' ? (
              <div className="p-5 space-y-4">
                <div className="text-[12px] text-[#b4b4c2] leading-relaxed space-y-2">
                  <p>
                    该文件夹
                    {confirmDelete.subFolderCount > 0 && (
                      <>
                        包含 <span className="text-white font-medium">{confirmDelete.subFolderCount}</span> 个子文件夹，
                      </>
                    )}
                    关联了 <span className="text-white font-medium">{confirmDelete.assetCount}</span> 张图库素材
                    {confirmDelete.hasIndexedDir ? '（并绑定了本地索引目录）' : ''}。
                  </p>
                  <p className="text-[#96d8a8] bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                    无论选择哪种方式，都<strong>不会删除电脑硬盘里的原文件</strong>。
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => {
                      deleteFolder(confirmDelete.folderId, true);
                      setConfirmDelete(null);
                    }}
                    className="w-full px-3.5 py-2 rounded-lg text-[12px] font-medium bg-rose-600 hover:bg-rose-500 text-white transition-colors"
                  >
                    连同素材从图库移除
                    {confirmDelete.exclusiveAssetCount > 0
                      ? ` (${confirmDelete.exclusiveAssetCount})`
                      : ''}
                  </button>
                  <button
                    onClick={() => {
                      deleteFolder(confirmDelete.folderId, false);
                      setConfirmDelete(null);
                    }}
                    className="w-full px-3.5 py-2 rounded-lg text-[12px] font-medium bg-[#24242f] hover:bg-[#2e2e3c] text-[#e4e4ee] border border-[#323242] transition-colors"
                  >
                    仅删除文件夹（保留图片）
                  </button>
                  <button
                    onClick={() => setConfirmDelete(null)}
                    className="w-full px-3.5 py-1.5 rounded-lg text-[12px] text-[#8e8e9c] hover:text-white hover:bg-[#22222c] transition-colors"
                  >
                    取消
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 space-y-4">
                <div className="text-[12px] text-[#b4b4c2] leading-relaxed space-y-2">
                  <div className="px-2.5 py-1.5 rounded-md bg-[#121217] border border-[#262632] text-[11px] text-[#9494a4] break-all">
                    {confirmDelete.path}
                  </div>
                  <p>
                    将从图库移除该索引记录、关联文件夹及{' '}
                    <span className="text-white font-medium">{confirmDelete.assetCount}</span>{' '}
                    张图库素材，并停止自动监听同步。
                  </p>
                  <p className="text-[#96d8a8] bg-emerald-500/10 border border-emerald-500/20 rounded-lg px-3 py-2">
                    <strong>不会删除硬盘里的任何原文件</strong>，以后可随时重新索引导入。
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    onClick={() => {
                      removeIndexedDir(confirmDelete.dirId);
                      setConfirmDelete(null);
                    }}
                    className="w-full px-3.5 py-2 rounded-lg text-[12px] font-medium bg-rose-600 hover:bg-rose-500 text-white transition-colors"
                  >
                    确认从图库移除
                  </button>
                  <button
                    onClick={() => setConfirmDelete(null)}
                    className="w-full px-3.5 py-1.5 rounded-lg text-[12px] text-[#8e8e9c] hover:text-white hover:bg-[#22222c] transition-colors"
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
