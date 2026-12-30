import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCheck,
  Eye,
  FolderOpen,
  Heart,
  Loader2,
  RefreshCw,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { formatBytes, getThumbUrl } from '../utils/media';
import type { DuplicateGroup, LibraryAsset } from '../types';

function scoreAsset(asset: LibraryAsset): number {
  return (
    (asset.favorite ? 100 : 0) +
    asset.tags.length * 10 +
    (asset.note ? 5 : 0) +
    asset.folderIds.length * 2
  );
}

function pickBestToKeep(validIds: string[], assetMap: Map<string, LibraryAsset>): string | null {
  if (validIds.length === 0) return null;
  let bestId = validIds[0];
  let bestScore = scoreAsset(assetMap.get(bestId)!);
  for (let i = 1; i < validIds.length; i++) {
    const id = validIds[i];
    const asset = assetMap.get(id);
    if (!asset) continue;
    const sc = scoreAsset(asset);
    if (sc > bestScore) {
      bestScore = sc;
      bestId = id;
    }
  }
  return bestId;
}

function formatDate(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

export function DuplicatesModal() {
  const duplicatesOpen = useAppStore((s) => s.duplicatesOpen);
  const setDuplicatesOpen = useAppStore((s) => s.setDuplicatesOpen);
  const assets = useAppStore((s) => s.assets);
  const folders = useAppStore((s) => s.folders);
  const removeAssets = useAppStore((s) => s.removeAssets);
  const openLightbox = useAppStore((s) => s.openLightbox);
  const pushToast = useAppStore((s) => s.pushToast);

  const [scanning, setScanning] = useState(false);
  const [groups, setGroups] = useState<DuplicateGroup[]>([]);
  const [activeGroupIdx, setActiveGroupIdx] = useState(0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const assetMap = useMemo(() => new Map(assets.map((a) => [a.id, a])), [assets]);
  const folderMap = useMemo(() => new Map(folders.map((f) => [f.id, f.name])), [folders]);

  const runScan = async () => {
    setScanning(true);
    setSelectedIds(new Set());
    setActiveGroupIdx(0);
    try {
      const res = await window.meowbox.findDuplicates();
      setGroups(res);
      setActiveGroupIdx(0);
    } catch {
      pushToast('扫描重复图片失败', 'error');
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (!duplicatesOpen) return;
    runScan();
  }, [duplicatesOpen]);

  // Keep activeGroupIdx valid when groups shrink
  useEffect(() => {
    if (activeGroupIdx >= groups.length && groups.length > 0) {
      setActiveGroupIdx(groups.length - 1);
    }
  }, [groups.length, activeGroupIdx]);

  if (!duplicatesOpen) return null;

  const activeGroup = groups[activeGroupIdx] ?? null;
  const activeAssets = activeGroup
    ? activeGroup.assetIds.map((id) => assetMap.get(id)).filter((a): a is LibraryAsset => Boolean(a))
    : [];
  const sampleAsset = activeAssets[0] ?? null;

  const smartSelectAll = () => {
    const next = new Set<string>();
    for (const g of groups) {
      const valid = g.assetIds.filter((id) => assetMap.has(id));
      const keepId = pickBestToKeep(valid, assetMap);
      for (const id of valid) {
        if (id !== keepId) next.add(id);
      }
    }
    setSelectedIds(next);
  };

  const smartSelectCurrentGroup = () => {
    if (!activeGroup) return;
    const valid = activeGroup.assetIds.filter((id) => assetMap.has(id));
    const keepId = pickBestToKeep(valid, assetMap);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of valid) {
        if (id === keepId) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const toggleId = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRemove = async (deleteFromDisk: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    await removeAssets(ids, deleteFromDisk);
    setGroups((prev) =>
      prev
        .map((g) => ({ ...g, assetIds: g.assetIds.filter((id) => !selectedIds.has(id)) }))
        .filter((g) => g.assetIds.length >= 2)
    );
    setSelectedIds(new Set());
  };

  const totalWasted = groups.reduce(
    (acc, g) => acc + g.sizeBytes * Math.max(0, g.assetIds.length - 1),
    0
  );

  const selectedReclaimBytes = Array.from(selectedIds).reduce((acc, id) => {
    const asset = assetMap.get(id);
    return acc + (asset?.sizeBytes ?? 0);
  }, 0);

  return (
    <div
      className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 no-drag"
      onClick={() => setDuplicatesOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[92vw] max-w-[1160px] h-[86vh] bg-[#16161b] border border-[#2d2d37] rounded-2xl shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="h-12 px-5 border-b border-[#262630] bg-[#141418] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-[14px] font-semibold text-[#f0f0f4]">重复文件查重工作台</span>
            {!scanning && groups.length > 0 && (
              <span className="text-[12px] text-[#8e8e9c] truncate">
                共 {groups.length} 组重复 · 预计总计可释放{' '}
                <span className="text-amber-300 tabular-nums">{formatBytes(totalWasted)}</span>
              </span>
            )}
          </div>
          <button
            onClick={() => setDuplicatesOpen(false)}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#8e8e9a] hover:text-white hover:bg-[#272731]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {scanning ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-[#9898a6] text-[13px]">
            <Loader2 className="w-7 h-7 animate-spin text-[#828ef5]" />
            <span>正在按文件大小与 SHA-256 哈希比对内容…</span>
          </div>
        ) : groups.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-[#9898a6] text-[14px]">
            <span>太棒了，当前图库中没有发现完全相同的重复文件</span>
            <button
              onClick={runScan}
              className="mt-1 px-3 py-1.5 rounded-lg bg-[#24242f] hover:bg-[#2f2f3d] text-[12px] text-[#e0e0ec] flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>重新扫描</span>
            </button>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex">
            {/* Left Group List Pane */}
            <div className="w-[252px] shrink-0 border-r border-[#24242e] bg-[#131317] flex flex-col overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[#202029] text-[11px] font-medium text-[#7e7e8e] flex items-center justify-between">
                <span>重复分组</span>
                <span className="tabular-nums">{groups.length} 组</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-1">
                {groups.map((g, gi) => {
                  const firstAsset = g.assetIds
                    .map((id) => assetMap.get(id))
                    .find((a): a is LibraryAsset => Boolean(a));
                  const checkedInGroup = g.assetIds.filter((id) => selectedIds.has(id)).length;
                  const isActive = gi === activeGroupIdx;
                  return (
                    <button
                      key={g.hash}
                      onClick={() => setActiveGroupIdx(gi)}
                      className={`w-full p-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                        isActive
                          ? 'bg-[#222231] border-[#6e7bf2]/60 text-white'
                          : 'bg-transparent border-transparent hover:bg-[#1a1a22] text-[#c8c8d4]'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-lg overflow-hidden bg-[#0e0e11] border border-[#2a2a35] shrink-0 flex items-center justify-center relative">
                        {firstAsset ? (
                          <img
                            src={getThumbUrl(firstAsset)}
                            alt={firstAsset.name}
                            className="w-full h-full object-cover"
                          />
                        ) : null}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-[12px] font-medium truncate">重复组 #{gi + 1}</span>
                          {checkedInGroup > 0 && (
                            <span className="px-1.5 py-0.5 rounded-full bg-red-500/20 border border-red-500/40 text-red-300 text-[10px] leading-none shrink-0 tabular-nums">
                              待删 {checkedInGroup}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7e7e8e] mt-1 tabular-nums truncate">
                          {g.assetIds.length} 份相同 · {formatBytes(g.sizeBytes)}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right Detail Comparison Pane */}
            <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[#17171d]">
              {activeGroup && (
                <>
                  {/* Group Summary Header */}
                  <div className="px-5 py-3 border-b border-[#24242e] bg-[#15151b] flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-white">
                          重复组 #{activeGroupIdx + 1}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-[#242432] text-[11px] text-[#c4c6d8] tabular-nums">
                          {activeAssets.length} 份相同内容
                        </span>
                      </div>
                      <div className="text-[11px] text-[#8a8a9a] flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                        {sampleAsset && sampleAsset.width > 0 && (
                          <span>
                            {sampleAsset.width} × {sampleAsset.height} px
                          </span>
                        )}
                        {sampleAsset && <span>{sampleAsset.ext}</span>}
                        <span>单份 {formatBytes(activeGroup.sizeBytes)}</span>
                        <span className="text-amber-300/90">
                          本组冗余 {formatBytes(activeGroup.sizeBytes * Math.max(0, activeAssets.length - 1))}
                        </span>
                      </div>
                    </div>

                    <button
                      onClick={smartSelectCurrentGroup}
                      className="px-3 py-1.5 rounded-lg bg-[#252536] hover:bg-[#313146] border border-[#3a3a50] text-[12px] text-[#e4e6ff] flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <CheckCheck className="w-3.5 h-3.5 text-[#8c97ff]" />
                      <span>本组智能保留 1 张</span>
                    </button>
                  </div>

                  {/* Large Comparison Cards */}
                  <div className="flex-1 overflow-y-auto p-5">
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {activeAssets.map((asset) => {
                        const isMarkedDelete = selectedIds.has(asset.id);
                        const folderNames = asset.folderIds
                          .map((fid) => folderMap.get(fid))
                          .filter((n): n is string => Boolean(n));
                        return (
                          <div
                            key={asset.id}
                            onClick={() => toggleId(asset.id)}
                            className={`group rounded-xl border overflow-hidden cursor-pointer flex flex-col transition-all ${
                              isMarkedDelete
                                ? 'bg-red-500/[0.06] border-red-500/55 shadow-[0_0_0_1px_rgba(239,68,68,0.2)]'
                                : 'bg-[#1b1b22] border-emerald-500/40 hover:border-emerald-400/70'
                            }`}
                          >
                            {/* Large Preview */}
                            <div className="relative aspect-[4/3] bg-[#101013] overflow-hidden flex items-center justify-center">
                              <img
                                src={getThumbUrl(asset)}
                                alt={asset.name}
                                className="w-full h-full object-contain"
                              />
                              {(asset.mediaType === 'video' || asset.mediaType === 'psd') && (
                                <div className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded bg-black/70 border border-white/15 text-[9px] font-semibold tracking-wider text-white pointer-events-none">
                                  {asset.mediaType === 'video' ? 'VIDEO' : 'PSD'}
                                </div>
                              )}

                              {/* Status Badge */}
                              <div
                                className={`absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium shadow-md backdrop-blur-sm ${
                                  isMarkedDelete
                                    ? 'bg-red-500/90 text-white'
                                    : 'bg-emerald-500/90 text-white'
                                }`}
                              >
                                {isMarkedDelete ? (
                                  <>
                                    <Trash2 className="w-3 h-3" />
                                    <span>将删除</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="w-3 h-3" />
                                    <span>保留</span>
                                  </>
                                )}
                              </div>

                              {/* Hover Preview in Lightbox */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openLightbox(asset.id, true);
                                }}
                                title="在大图中查看并对比属性"
                                className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/75 hover:bg-[#6e7bf2] border border-white/15 text-[11px] text-white transition-all"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>看大图</span>
                              </button>
                            </div>

                            {/* Metadata Body */}
                            <div className="p-3.5 flex-1 flex flex-col gap-2">
                              <div className="text-[13px] font-medium text-[#f2f2f7] line-clamp-2 leading-snug break-all">
                                {asset.name}
                              </div>

                              {/* Annotation Badges */}
                              {(asset.favorite || asset.tags.length > 0 || folderNames.length > 0 || asset.note) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {asset.favorite && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px]">
                                      <Heart className="w-2.5 h-2.5 fill-rose-500 text-rose-500" />
                                      <span>最爱</span>
                                    </span>
                                  )}
                                  {asset.tags.length > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#6e7bf2]/15 border border-[#6e7bf2]/35 text-[#bfc6ff] text-[10px] tabular-nums">
                                      <Tag className="w-2.5 h-2.5" />
                                      <span>{asset.tags.length} 个标签</span>
                                    </span>
                                  )}
                                  {folderNames.length > 0 && (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#262632] border border-[#363645] text-[#c8c8d8] text-[10px] max-w-full truncate">
                                      <span>{folderNames[0]}</span>
                                      {folderNames.length > 1 && <span>+{folderNames.length - 1}</span>}
                                    </span>
                                  )}
                                  {asset.note && (
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-200 text-[10px]">
                                      有备注
                                    </span>
                                  )}
                                </div>
                              )}

                              {/* Full Path */}
                              <div className="text-[11px] font-mono text-[#8e8e9e] bg-[#121217] border border-[#23232e] rounded-md px-2 py-1.5 break-all leading-relaxed">
                                {asset.filePath}
                              </div>

                              {/* Date & Reveal */}
                              <div className="mt-auto pt-1 flex items-center justify-between gap-2 text-[11px] text-[#757586]">
                                <span className="tabular-nums truncate">
                                  添加于 {formatDate(asset.addedAt)}
                                </span>
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    window.meowbox.revealInExplorer(asset.filePath);
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#23232e] hover:bg-[#2f2f3e] text-[#c8c8d8] hover:text-white shrink-0 transition-colors"
                                >
                                  <FolderOpen className="w-3 h-3" />
                                  <span>打开位置</span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        {!scanning && groups.length > 0 && (
          <div className="px-5 py-3 border-t border-[#262630] bg-[#141418] flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={smartSelectAll}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#252536] hover:bg-[#313146] border border-[#3a3a50] text-[12px] text-[#e4e6ff] transition-colors"
              >
                <CheckCheck className="w-3.5 h-3.5 text-[#8c97ff]" />
                <span>全部智能勾选（优先保留已标最爱/标签）</span>
              </button>
              <button
                disabled={selectedIds.size === 0}
                onClick={() => setSelectedIds(new Set())}
                className="px-3 py-1.5 rounded-lg bg-[#202029] hover:bg-[#2a2a36] disabled:opacity-40 text-[12px] text-[#c8c8d6]"
              >
                清空勾选
              </button>
              <button
                onClick={runScan}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#202029] hover:bg-[#2a2a36] text-[12px] text-[#c8c8d6]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>重新扫描</span>
              </button>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="text-[12px] text-[#9898a8] tabular-nums">
                已选 <span className="text-white font-medium">{selectedIds.size}</span> 项 · 预计释放{' '}
                <span className="text-amber-300 font-medium">{formatBytes(selectedReclaimBytes)}</span>
              </span>
              <button
                disabled={selectedIds.size === 0}
                onClick={() => handleRemove(false)}
                className="px-3 py-1.5 rounded-lg bg-[#262630] hover:bg-[#323240] disabled:opacity-40 text-[12px] text-[#e4e4ec]"
              >
                仅从图库移除
              </button>
              <button
                disabled={selectedIds.size === 0}
                onClick={() => handleRemove(true)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 disabled:opacity-40 border border-red-500/45 text-[12px] text-red-300"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>移至系统回收站</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
