import { useMemo, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Check,
  Contrast,
  Copy,
  Crop,
  FileImage,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Grid,
  Heart,
  Lock,
  Palette,
  Plus,
  RotateCcw,
  Stamp,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { getDefaultTagColor, TAG_COLOR_PALETTE } from '../utils/color';
import { formatAspectRatio, formatBytes, getMediaUrl, getThumbUrl } from '../utils/media';
import {
  computeAutoThresholdsFromUrl,
  defaultThresholdsForLevels,
  renderNotanDataUrl,
  updateThresholdMonotonic,
} from '../utils/notan';
import type { GridOverlayType, NotanConfig } from '../types';

const NOTE_BG_SWATCHES = ['#1e1e24', '#3a3019', '#1b2b3d', '#1d3326', '#3b1e29', '#2b1e3d'];
const NOTE_TEXT_SWATCHES = ['#ffffff', '#d4d4dc', '#fde047', '#7dd3fc', '#86efac', '#fda4af', '#18181b'];
const FRAME_COLORS = ['#6e7bf2', '#30a46c', '#f5a623', '#e5484d', '#12a594', '#8e4ec6'];

export function InspectorPanel() {
  const viewMode = useAppStore((s) => s.viewMode);
  const activePanes = useAppStore((s) => s.activePanes);
  const assets = useAppStore((s) => s.assets);
  const selectedAssetIds = useAppStore((s) => s.selectedAssetIds);
  const activeBoard = useAppStore((s) => s.activeBoard);
  const selectedItemIds = useAppStore((s) => s.selectedItemIds);
  const tagColors = useAppStore((s) => s.tagColors);

  const updateAsset = useAppStore((s) => s.updateAsset);
  const toggleFavoriteAssets = useAppStore((s) => s.toggleFavoriteAssets);
  const addTagToAssets = useAppStore((s) => s.addTagToAssets);
  const removeTagFromAssets = useAppStore((s) => s.removeTagFromAssets);
  const setTagColor = useAppStore((s) => s.setTagColor);
  const addAssetsToCanvas = useAppStore((s) => s.addAssetsToCanvas);
  const addPaletteToCanvas = useAppStore((s) => s.addPaletteToCanvas);
  const duplicateNodeAsNotan = useAppStore((s) => s.duplicateNodeAsNotan);
  const setCroppingNodeId = useAppStore((s) => s.setCroppingNodeId);
  const setViewMode = useAppStore((s) => s.setViewMode);
  const copyOriginalFile = useAppStore((s) => s.copyOriginalFile);
  const copyWatermarkedImage = useAppStore((s) => s.copyWatermarkedImage);
  const copyWatermarkedFile = useAppStore((s) => s.copyWatermarkedFile);
  const pushToast = useAppStore((s) => s.pushToast);

  const updateCanvasItems = useAppStore((s) => s.updateCanvasItems);
  const bringToFront = useAppStore((s) => s.bringToFront);
  const sendToBack = useAppStore((s) => s.sendToBack);
  const flipSelectedItems = useAppStore((s) => s.flipSelectedItems);
  const toggleGrayscaleSelectedItems = useAppStore((s) => s.toggleGrayscaleSelectedItems);
  const toggleLockSelectedItems = useAppStore((s) => s.toggleLockSelectedItems);
  const resetSelectedTransform = useAppStore((s) => s.resetSelectedTransform);
  const deleteSelectedCanvasItems = useAppStore((s) => s.deleteSelectedCanvasItems);
  const locateAssetInLibrary = useAppStore((s) => s.locateAssetInLibrary);

  const [tagInput, setTagInput] = useState('');
  const [newTagColor, setNewTagColor] = useState<string>(TAG_COLOR_PALETTE[6]);
  const [editingColorForTag, setEditingColorForTag] = useState<string | null>(null);
  const [paletteDraftColor, setPaletteDraftColor] = useState('#6e7bf2');

  const selectedAssets = useMemo(
    () => assets.filter((a) => selectedAssetIds.includes(a.id)),
    [assets, selectedAssetIds]
  );

  const selectedCanvasItems = useMemo(() => {
    if (!activeBoard) return [];
    return activeBoard.items.filter((it) => selectedItemIds.includes(it.id));
  }, [activeBoard, selectedItemIds]);

  const allExistingTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of assets) {
      for (const t of a.tags) {
        counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return Array.from(counts.keys()).sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));
  }, [assets]);

  const hasCanvasPane = activePanes.includes('canvas');
  const hasLibraryPane = activePanes.includes('library');
  const showCanvasInspector =
    selectedCanvasItems.length > 0 &&
    hasCanvasPane &&
    (!hasLibraryPane || selectedAssets.length === 0);

  const renderColorPickerDots = (currentColor: string, onPick: (hex: string) => void) => (
    <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
      {TAG_COLOR_PALETTE.map((hex) => (
        <button
          key={hex}
          type="button"
          onClick={() => onPick(hex)}
          style={{ backgroundColor: hex }}
          className={`w-4 h-4 rounded-full border transition-transform ${
            currentColor.toLowerCase() === hex.toLowerCase()
              ? 'scale-115 ring-1 ring-white border-white'
              : 'border-white/15 hover:scale-110'
          }`}
        />
      ))}
    </div>
  );

  const renderCanvasItemInspector = () => {
    if (selectedCanvasItems.length === 0) return null;
    const item = selectedCanvasItems[0];

    if (selectedCanvasItems.length > 1) {
      return (
        <div className="p-3 space-y-4 overflow-y-auto h-full">
          <div>
            <div className="text-[13px] font-medium text-[#f0f0f2]">
              已选 {selectedCanvasItems.length} 个画布元素
            </div>
            <div className="text-[11px] text-[#787885] mt-0.5">可使用顶部浮动对齐栏快速排版</div>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              onClick={() => flipSelectedItems('x')}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" /> 水平翻转
            </button>
            <button
              onClick={() => flipSelectedItems('y')}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
            >
              <FlipVertical2 className="w-3.5 h-3.5" /> 垂直翻转
            </button>
            <button
              onClick={() => toggleGrayscaleSelectedItems()}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
            >
              <Contrast className="w-3.5 h-3.5" /> 灰度切换
            </button>
            <button
              onClick={() => toggleLockSelectedItems()}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
            >
              <Lock className="w-3.5 h-3.5" /> 锁定/解锁
            </button>
            <button
              onClick={() => bringToFront(selectedItemIds)}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
            >
              <ArrowUpToLine className="w-3.5 h-3.5" /> 置于顶层
            </button>
            <button
              onClick={() => sendToBack(selectedItemIds)}
              className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
            >
              <ArrowDownToLine className="w-3.5 h-3.5" /> 置于底层
            </button>
          </div>

          <button
            onClick={() => deleteSelectedCanvasItems()}
            className="w-full py-1.5 rounded-md bg-red-500/15 hover:bg-red-500/25 text-red-400 text-[12px] flex items-center justify-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" /> 从画布删除
          </button>
        </div>
      );
    }

    const noteBgColor = item.type === 'note' ? item.bgColor ?? '#1e1e24' : '#1e1e24';
    const noteBgOpacity =
      item.type === 'note' ? (item.bgOpacity ?? (item.color ? 0.92 : 0)) : 0;
    const noteTextColor = item.type === 'note' ? item.textColor ?? '#ffffff' : '#ffffff';

    return (
      <div className="p-3 space-y-4 overflow-y-auto h-full">
        <div className="flex items-center justify-between">
          <div className="text-[12px] font-medium text-[#e4e4e8]">
            {item.type === 'image'
              ? '画布图片'
              : item.type === 'note'
              ? '便签属性'
              : item.type === 'palette'
              ? '色卡属性'
              : '分组框属性'}
          </div>
          <button
            onClick={() => toggleLockSelectedItems()}
            title={item.locked ? '解锁 (L)' : '锁定 (L)'}
            className={`p-1 rounded-md ${
              item.locked
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-[#8e8e98] hover:bg-[#26262e] hover:text-white'
            }`}
          >
            {item.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Geometry */}
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          {[
            { label: 'X', val: Math.round(item.x), key: 'x' },
            { label: 'Y', val: Math.round(item.y), key: 'y' },
            { label: '宽', val: Math.round(item.width), key: 'width' },
            { label: '高', val: Math.round(item.height), key: 'height' },
          ].map((field) => (
            <label
              key={field.key}
              className="flex items-center gap-1.5 bg-[#1d1d22] border border-[#2a2a32] rounded px-2 py-1"
            >
              <span className="text-[#6f6f7b] w-3">{field.label}</span>
              <input
                type="number"
                value={field.val}
                onChange={(e) => {
                  const num = Number(e.target.value);
                  if (Number.isNaN(num)) return;
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id
                        ? {
                            ...it,
                            [field.key]:
                              field.key === 'width' || field.key === 'height'
                                ? Math.max(40, num)
                                : num,
                          }
                        : it
                    )
                  );
                }}
                className="w-full bg-transparent text-[#e4e4e8] outline-none tabular-nums"
              />
            </label>
          ))}
        </div>

        {item.type === 'image' && (
          <>
            <div className="space-y-2.5">
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#82828e]">旋转角度</span>
                  <span className="text-[#d4d4dc] tabular-nums">{Math.round(item.rotation)}°</span>
                </div>
                <input
                  type="range"
                  min={-180}
                  max={180}
                  value={item.rotation}
                  onChange={(e) => {
                    const rot = Number(e.target.value);
                    updateCanvasItems((items) =>
                      items.map((it) =>
                        it.id === item.id && it.type === 'image' ? { ...it, rotation: rot } : it
                      )
                    );
                  }}
                  className="meowbox-slider w-full"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#82828e]">不透明度</span>
                  <span className="text-[#d4d4dc] tabular-nums">
                    {Math.round((item.opacity ?? 1) * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1}
                  step={0.02}
                  value={item.opacity ?? 1}
                  onChange={(e) => {
                    const opacity = Number(e.target.value);
                    updateCanvasItems((items) =>
                      items.map((it) =>
                        it.id === item.id && it.type === 'image' ? { ...it, opacity } : it
                      )
                    );
                  }}
                  className="meowbox-slider w-full"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => flipSelectedItems('x')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] ${
                  item.flipX
                    ? 'bg-[#6e7bf2]/25 text-[#a2adff] ring-1 ring-[#6e7bf2]/50'
                    : 'bg-[#222228] hover:bg-[#2c2c34] text-[#d8d8e0]'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" /> 水平翻转
              </button>
              <button
                onClick={() => flipSelectedItems('y')}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] ${
                  item.flipY
                    ? 'bg-[#6e7bf2]/25 text-[#a2adff] ring-1 ring-[#6e7bf2]/50'
                    : 'bg-[#222228] hover:bg-[#2c2c34] text-[#d8d8e0]'
                }`}
              >
                <FlipVertical2 className="w-3.5 h-3.5" /> 垂直翻转
              </button>
              <button
                onClick={() => toggleGrayscaleSelectedItems()}
                className={`flex items-center justify-center gap-1.5 py-1.5 rounded-md text-[11px] ${
                  item.grayscale
                    ? 'bg-[#6e7bf2]/25 text-[#a2adff] ring-1 ring-[#6e7bf2]/50'
                    : 'bg-[#222228] hover:bg-[#2c2c34] text-[#d8d8e0]'
                }`}
              >
                <Contrast className="w-3.5 h-3.5" /> 单图灰度
              </button>
              <button
                onClick={() => resetSelectedTransform()}
                className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 重置变换
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {item.mediaType !== 'video' && (
                <button
                  onClick={() => setCroppingNodeId(item.id)}
                  className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
                >
                  <Crop className="w-3.5 h-3.5 text-[#828ef5]" /> {item.crop ? '调整裁剪' : '局部裁剪'}
                </button>
              )}
              {item.mediaType !== 'video' && (
                <button
                  onClick={() => {
                    const asset = assets.find((a) => a.id === item.assetId);
                    addPaletteToCanvas(
                      asset?.colors,
                      asset ? `${asset.name.slice(0, 12)} 主色` : '色卡',
                      { x: item.x + item.width / 2, y: item.y + item.height + 64 }
                    );
                  }}
                  className="flex items-center justify-center gap-1.5 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
                >
                  <Palette className="w-3.5 h-3.5 text-emerald-400" /> 生成色卡
                </button>
              )}
            </div>

            {/* Composition / Form Grid Overlay */}
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 text-[11px] text-[#82828e]">
                <Grid className="w-3 h-3" /> <span>构图 / 打形辅助网格</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {(
                  [
                    { id: 'none', label: '无' },
                    { id: 'thirds', label: '三分' },
                    { id: 'diagonals', label: '对角' },
                    { id: 'crosshair', label: '十字' },
                    { id: 'square', label: '方格' },
                  ] as { id: GridOverlayType; label: string }[]
                ).map((g) => {
                  const active = (item.gridOverlay?.type || 'none') === g.id;
                  return (
                    <button
                      key={g.id}
                      onClick={() => {
                        updateCanvasItems((items) =>
                          items.map((it) =>
                            it.id === item.id && it.type === 'image'
                              ? {
                                  ...it,
                                  gridOverlay: {
                                    type: g.id,
                                    divisions: it.gridOverlay?.divisions || 6,
                                  },
                                }
                              : it
                          )
                        );
                      }}
                      className={`py-1 rounded text-[10px] border transition-colors ${
                        active
                          ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                          : 'bg-[#1f1f26] border-[#2c2c36] text-[#9898a6] hover:text-white'
                      }`}
                    >
                      {g.label}
                    </button>
                  );
                })}
              </div>
              {item.gridOverlay?.type === 'square' && (
                <div className="flex items-center justify-between gap-2 text-[10px] text-[#8e8e9c]">
                  <span>格数</span>
                  <div className="flex gap-1">
                    {[4, 6, 8, 12].map((d) => (
                      <button
                        key={d}
                        onClick={() => {
                          updateCanvasItems((items) =>
                            items.map((it) =>
                              it.id === item.id && it.type === 'image'
                                ? { ...it, gridOverlay: { type: 'square', divisions: d } }
                                : it
                            )
                          );
                        }}
                        className={`px-2 py-0.5 rounded ${
                          (item.gridOverlay?.divisions || 6) === d
                            ? 'bg-[#6e7bf2] text-white'
                            : 'bg-[#23232c] text-[#a0a0ae]'
                        }`}
                      >
                        {d}×{d}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Notan Value Study / Two-Value Shape Check */}
            {item.mediaType !== 'video' && (() => {
              const notan: NotanConfig = item.notan ?? {
                enabled: false,
                levels: 2,
                thresholds: defaultThresholdsForLevels(2),
                blur: 1.5,
                invert: false,
              };
              const patchNotan = (patch: Partial<NotanConfig>) => {
                updateCanvasItems((items) =>
                  items.map((it) =>
                    it.id === item.id && it.type === 'image'
                      ? { ...it, notan: { ...notan, ...patch } }
                      : it
                  )
                );
              };
              return (
                <div className="space-y-2 border-t border-[#24242b] pt-3">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-[11px] font-medium text-[#b4b6c8] flex items-center gap-1">
                      <Contrast className="w-3 h-3 text-[#8c97ff]" />
                      <span>黑白二分 / 明度形状</span>
                    </span>
                    <button
                      onClick={() => patchNotan({ enabled: !notan.enabled })}
                      className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                        notan.enabled
                          ? 'bg-[#6e7bf2] border-[#6e7bf2] text-white'
                          : 'bg-[#22222a] border-[#323240] text-[#b4b4c4] hover:text-white'
                      }`}
                    >
                      {notan.enabled ? '已开启' : '开启'}
                    </button>
                  </div>

                  <button
                    onClick={() => duplicateNodeAsNotan(item.id)}
                    className="w-full py-1.5 rounded-md bg-[#20202a] hover:bg-[#2a2a38] border border-[#2f2f3f] text-[11px] text-[#c8ccff] flex items-center justify-center gap-1 transition-colors"
                  >
                    <Copy className="w-3 h-3" /> 生成并排对比副本
                  </button>

                  {notan.enabled && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center gap-1">
                        {([2, 3, 4, 5] as const).map((lv) => (
                          <button
                            key={lv}
                            onClick={() =>
                              patchNotan({
                                levels: lv,
                                thresholds: defaultThresholdsForLevels(lv),
                              })
                            }
                            className={`flex-1 py-1 rounded text-[10px] border transition-colors ${
                              notan.levels === lv
                                ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                                : 'bg-[#1f1f26] border-[#2c2c36] text-[#9898a6] hover:text-white'
                            }`}
                          >
                            {lv}分
                          </button>
                        ))}
                        <button
                          onClick={async () => {
                            const auto = await computeAutoThresholdsFromUrl(
                              getMediaUrl(item.filePath),
                              notan.levels
                            );
                            patchNotan({ thresholds: auto });
                          }}
                          title="按亮度直方图自动计算分界阈值"
                          className="px-2 py-1 rounded bg-[#252534] hover:bg-[#323246] border border-[#38384c] text-[10px] text-[#d4d6ff]"
                        >
                          自动
                        </button>
                      </div>

                      {notan.thresholds.map((t, idx) => (
                        <div key={idx}>
                          <div className="flex justify-between text-[10px] mb-0.5">
                            <span className="text-[#82828e]">
                              {notan.thresholds.length === 1
                                ? '明暗分界阈值'
                                : `阈值 ${idx + 1}`}
                            </span>
                            <span className="text-[#d4d4dc] tabular-nums">{Math.round(t)}</span>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={254}
                            value={t}
                            onChange={(e) => {
                              patchNotan({
                                thresholds: updateThresholdMonotonic(
                                  notan.thresholds,
                                  idx,
                                  Number(e.target.value)
                                ),
                              });
                            }}
                            className="meowbox-slider w-full"
                          />
                        </div>
                      ))}

                      <div>
                        <div className="flex justify-between text-[10px] mb-0.5">
                          <span className="text-[#82828e]">简化形状（模糊）</span>
                          <span className="text-[#d4d4dc] tabular-nums">
                            {notan.blur.toFixed(1)}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={10}
                          step={0.5}
                          value={notan.blur}
                          onChange={(e) => patchNotan({ blur: Number(e.target.value) })}
                          className="meowbox-slider w-full"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={() => patchNotan({ invert: !notan.invert })}
                          className={`py-1 rounded text-[10px] border transition-colors ${
                            notan.invert
                              ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                              : 'bg-[#1f1f26] border-[#2c2c36] text-[#a0a0ae] hover:text-white'
                          }`}
                        >
                          反相
                        </button>
                        <button
                          onClick={() =>
                            patchNotan({
                              compareSplit:
                                notan.compareSplit === undefined ? 0.5 : undefined,
                            })
                          }
                          className={`py-1 rounded text-[10px] border transition-colors ${
                            notan.compareSplit !== undefined
                              ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                              : 'bg-[#1f1f26] border-[#2c2c36] text-[#a0a0ae] hover:text-white'
                          }`}
                        >
                          拉帘对比
                        </button>
                      </div>

                      {notan.compareSplit !== undefined && (
                        <div>
                          <div className="flex justify-between text-[10px] mb-0.5">
                            <span className="text-[#82828e]">对比位置</span>
                            <span className="text-[#d4d4dc] tabular-nums">
                              {Math.round(notan.compareSplit * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.01}
                            value={notan.compareSplit}
                            onChange={(e) =>
                              patchNotan({ compareSplit: Number(e.target.value) })
                            }
                            className="meowbox-slider w-full"
                          />
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          onClick={async () => {
                            const url = await renderNotanDataUrl(
                              getMediaUrl(item.filePath),
                              notan,
                              1400
                            );
                            if (!url) {
                              pushToast('生成黑白二分图失败', 'error');
                              return;
                            }
                            const ok = await window.meowbox.copyDataUrlToClipboard(url);
                            pushToast(
                              ok ? '已复制黑白二分图' : '复制失败',
                              ok ? 'success' : 'error'
                            );
                          }}
                          className="py-1 rounded bg-[#222228] hover:bg-[#2c2c34] text-[10px] text-[#d4d4dc]"
                        >
                          复制二分图
                        </button>
                        <button
                          onClick={async () => {
                            const url = await renderNotanDataUrl(
                              getMediaUrl(item.filePath),
                              notan,
                              1600
                            );
                            if (!url) {
                              pushToast('生成黑白二分图失败', 'error');
                              return;
                            }
                            const saved = await window.meowbox.saveDataUrlPng(
                              url,
                              `${item.name}_二分.png`
                            );
                            if (saved) pushToast('已导出黑白二分 PNG', 'success');
                          }}
                          className="py-1 rounded bg-[#222228] hover:bg-[#2c2c34] text-[10px] text-[#d4d4dc]"
                        >
                          导出 PNG
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            <button
              onClick={() => locateAssetInLibrary(item.assetId)}
              className="w-full py-1.5 rounded-md bg-[#202026] hover:bg-[#2a2a33] border border-[#2d2d36] text-[12px] text-[#d4d4dc]"
            >
              在图库中定位原图
            </button>
          </>
        )}

        {item.type === 'note' && (
          <div className="space-y-3.5">
            {/* Editable Note Content */}
            <div>
              <div className="text-[11px] text-[#82828e] mb-1">便签内容</div>
              <textarea
                rows={4}
                value={item.text}
                onChange={(e) => {
                  const text = e.target.value;
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'note' ? { ...it, text } : it
                    )
                  );
                }}
                placeholder="输入便签文字…"
                className="w-full px-2.5 py-1.5 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-[#f0f0f2] outline-none resize-y leading-relaxed"
              />
            </div>

            {/* Background Color */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] text-[#82828e]">背景颜色</span>
                <button
                  onClick={() => {
                    updateCanvasItems((items) =>
                      items.map((it) =>
                        it.id === item.id && it.type === 'note'
                          ? { ...it, bgOpacity: 0 }
                          : it
                      )
                    );
                  }}
                  className={`px-1.5 py-0.5 rounded text-[10px] border transition-colors ${
                    noteBgOpacity <= 0.01
                      ? 'bg-[#6e7bf2]/25 border-[#6e7bf2]/60 text-[#a5b0ff]'
                      : 'bg-[#222228] border-[#30303a] text-[#a0a0ac] hover:text-white'
                  }`}
                >
                  透明背景
                </button>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {NOTE_BG_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    title={hex}
                    onClick={() => {
                      updateCanvasItems((items) =>
                        items.map((it) =>
                          it.id === item.id && it.type === 'note'
                            ? {
                                ...it,
                                bgColor: hex,
                                bgOpacity: noteBgOpacity <= 0.01 ? 0.85 : noteBgOpacity,
                              }
                            : it
                        )
                      );
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-6 h-6 rounded-full border transition-transform ${
                      noteBgOpacity > 0.01 &&
                      noteBgColor.toLowerCase() === hex.toLowerCase()
                        ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-[#16161a] border-white'
                        : 'border-white/20 hover:scale-105'
                    }`}
                  />
                ))}
                <label
                  title="自定义背景色"
                  className="w-6 h-6 rounded-full border border-dashed border-[#555562] overflow-hidden cursor-pointer flex items-center justify-center relative"
                >
                  <input
                    type="color"
                    value={noteBgColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      updateCanvasItems((items) =>
                        items.map((it) =>
                          it.id === item.id && it.type === 'note'
                            ? {
                                ...it,
                                bgColor: hex,
                                bgOpacity: noteBgOpacity <= 0.01 ? 0.85 : noteBgOpacity,
                              }
                            : it
                        )
                      );
                    }}
                    className="w-8 h-8 -m-1 cursor-pointer bg-transparent border-0"
                  />
                </label>
              </div>
            </div>

            {/* Background Opacity */}
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#82828e]">背景透明度</span>
                <span className="text-[#d4d4dc] tabular-nums">
                  {Math.round(noteBgOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={noteBgOpacity}
                onChange={(e) => {
                  const bgOpacity = Number(e.target.value);
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'note'
                        ? { ...it, bgOpacity, bgColor: it.bgColor || '#1e1e24' }
                        : it
                    )
                  );
                }}
                className="meowbox-slider w-full"
              />
            </div>

            {/* Text Color */}
            <div>
              <div className="text-[11px] text-[#82828e] mb-1.5">字体颜色</div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {NOTE_TEXT_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    title={hex}
                    onClick={() => {
                      updateCanvasItems((items) =>
                        items.map((it) =>
                          it.id === item.id && it.type === 'note'
                            ? { ...it, textColor: hex }
                            : it
                        )
                      );
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-5 h-5 rounded-full border transition-transform ${
                      noteTextColor.toLowerCase() === hex.toLowerCase()
                        ? 'scale-115 ring-2 ring-white ring-offset-1 ring-offset-[#16161a] border-white'
                        : 'border-white/25 hover:scale-110'
                    }`}
                  />
                ))}
                <label
                  title="自定义字体颜色"
                  className="w-5 h-5 rounded-full border border-dashed border-[#555562] overflow-hidden cursor-pointer flex items-center justify-center relative"
                >
                  <input
                    type="color"
                    value={noteTextColor}
                    onChange={(e) => {
                      const hex = e.target.value;
                      updateCanvasItems((items) =>
                        items.map((it) =>
                          it.id === item.id && it.type === 'note'
                            ? { ...it, textColor: hex }
                            : it
                        )
                      );
                    }}
                    className="w-7 h-7 -m-1 cursor-pointer bg-transparent border-0"
                  />
                </label>
              </div>
            </div>

            {/* Font Size */}
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#82828e]">字体大小</span>
                <span className="text-[#d4d4dc] tabular-nums">{item.fontSize || 16}px</span>
              </div>
              <input
                type="range"
                min={12}
                max={72}
                value={item.fontSize || 16}
                onChange={(e) => {
                  const fs = Number(e.target.value);
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'note' ? { ...it, fontSize: fs } : it
                    )
                  );
                }}
                className="meowbox-slider w-full"
              />
            </div>
          </div>
        )}

        {item.type === 'palette' && (
          <div className="space-y-3.5">
            <div>
              <div className="text-[11px] text-[#82828e] mb-1">色卡标题</div>
              <input
                type="text"
                value={item.title}
                onChange={(e) => {
                  const title = e.target.value;
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'palette' ? { ...it, title } : it
                    )
                  );
                }}
                className="w-full h-7 px-2 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-white outline-none"
              />
            </div>

            <div className="flex gap-1.5">
              <button
                onClick={() => {
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'palette'
                        ? { ...it, layout: 'horizontal', width: Math.max(180, it.colors.length * 46 + 16), height: 92 }
                        : it
                    )
                  );
                }}
                className={`flex-1 py-1 rounded text-[11px] border ${
                  item.layout !== 'vertical'
                    ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                    : 'bg-[#222228] border-[#2e2e38] text-[#9898a6]'
                }`}
              >
                横向排列
              </button>
              <button
                onClick={() => {
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'palette'
                        ? { ...it, layout: 'vertical', width: 112, height: Math.max(140, it.colors.length * 36 + 40) }
                        : it
                    )
                  );
                }}
                className={`flex-1 py-1 rounded text-[11px] border ${
                  item.layout === 'vertical'
                    ? 'bg-[#6e7bf2]/25 border-[#6e7bf2] text-white'
                    : 'bg-[#222228] border-[#2e2e38] text-[#9898a6]'
                }`}
              >
                纵向排列
              </button>
            </div>

            <div className="space-y-1.5">
              <div className="text-[11px] text-[#82828e]">色块（点击复制）</div>
              <div className="space-y-1">
                {item.colors.map((hex, i) => (
                  <div
                    key={`${hex}-${i}`}
                    className="flex items-center gap-2 px-2 py-1 rounded bg-[#1d1d22] border border-[#2a2a32]"
                  >
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(hex);
                        pushToast(`已复制 ${hex}`, 'success');
                      }}
                      style={{ backgroundColor: hex }}
                      className="w-5 h-5 rounded border border-white/20 shrink-0"
                    />
                    <span className="flex-1 text-[11px] font-mono text-[#e4e4ec] uppercase">
                      {hex}
                    </span>
                    <button
                      onClick={() => {
                        updateCanvasItems((items) =>
                          items.map((it) =>
                            it.id === item.id && it.type === 'palette'
                              ? { ...it, colors: it.colors.filter((_, idx) => idx !== i) }
                              : it
                          )
                        );
                      }}
                      className="text-[#6f6f7c] hover:text-red-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex items-center gap-1.5 pt-1">
                <input
                  type="color"
                  value={paletteDraftColor}
                  onChange={(e) => setPaletteDraftColor(e.target.value)}
                  className="w-7 h-7 rounded bg-transparent border-0 cursor-pointer"
                />
                <button
                  onClick={() => {
                    updateCanvasItems((items) =>
                      items.map((it) =>
                        it.id === item.id && it.type === 'palette'
                          ? { ...it, colors: [...it.colors, paletteDraftColor] }
                          : it
                      )
                    );
                  }}
                  className="flex-1 h-7 rounded bg-[#262632] hover:bg-[#323242] text-[11px] text-[#e4e4ec] flex items-center justify-center gap-1"
                >
                  <Plus className="w-3 h-3" /> 添加颜色
                </button>
              </div>
            </div>
          </div>
        )}

        {item.type === 'frame' && (
          <div className="space-y-3">
            <div>
              <div className="text-[11px] text-[#82828e] mb-1">分组标题</div>
              <input
                type="text"
                value={item.title}
                onChange={(e) => {
                  const title = e.target.value;
                  updateCanvasItems((items) =>
                    items.map((it) =>
                      it.id === item.id && it.type === 'frame' ? { ...it, title } : it
                    )
                  );
                }}
                className="w-full h-7 px-2 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-white outline-none"
              />
            </div>
            <div>
              <div className="text-[11px] text-[#82828e] mb-1.5">边框色</div>
              <div className="flex items-center gap-2">
                {FRAME_COLORS.map((hex) => (
                  <button
                    key={hex}
                    onClick={() => {
                      updateCanvasItems((items) =>
                        items.map((it) =>
                          it.id === item.id && it.type === 'frame' ? { ...it, color: hex } : it
                        )
                      );
                    }}
                    style={{ backgroundColor: hex }}
                    className={`w-5 h-5 rounded-full border ${
                      item.color === hex
                        ? 'ring-2 ring-white ring-offset-1 ring-offset-[#16161a] border-white'
                        : 'border-white/20'
                    }`}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-1.5 pt-1">
          <button
            onClick={() => bringToFront([item.id])}
            className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
          >
            <ArrowUpToLine className="w-3 h-3" /> 置顶
          </button>
          <button
            onClick={() => sendToBack([item.id])}
            className="flex items-center justify-center gap-1 py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[11px] text-[#d8d8e0]"
          >
            <ArrowDownToLine className="w-3 h-3" /> 置底
          </button>
        </div>

        <button
          onClick={() => deleteSelectedCanvasItems()}
          className="w-full py-1.5 rounded-md bg-red-500/15 hover:bg-red-500/25 text-red-400 text-[12px] flex items-center justify-center gap-1.5"
        >
          <Trash2 className="w-3.5 h-3.5" /> 从画布删除
        </button>
      </div>
    );
  };

  const renderAssetInspector = () => {
    if (selectedAssets.length === 0) {
      return (
        <div className="h-full flex flex-col items-center justify-center text-center px-5 text-[12px] text-[#6d6d79]">
          选择图库中的参考图，或画布中的元素以查看和编辑属性
        </div>
      );
    }

    // Batch Multi-Select Mode
    if (selectedAssets.length > 1) {
      const totalSel = selectedAssets.length;
      const allFav = selectedAssets.every((a) => a.favorite);

      return (
        <div className="p-3 space-y-4 overflow-y-auto h-full">
          <div>
            <div className="text-[13px] font-medium text-[#f0f0f2]">
              已选中 {totalSel} 张参考图
            </div>
            <div className="text-[11px] text-[#787885] mt-0.5">支持批量最爱与彩色标签标注</div>
          </div>

          <div className="space-y-2">
            <button
              onClick={() => {
                addAssetsToCanvas(selectedAssets);
                pushToast(`已将 ${totalSel} 张参考图加入画布`, 'success');
                if (viewMode === 'library') setViewMode('split');
              }}
              className="w-full py-2 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium flex items-center justify-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>全部添加到画布</span>
            </button>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={() => {
                  toggleFavoriteAssets(selectedAssetIds, true);
                  pushToast(`已将 ${totalSel} 张标为最爱`, 'success');
                }}
                className={`py-1.5 rounded-md text-[11px] flex items-center justify-center gap-1 border transition-colors ${
                  allFav
                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300'
                    : 'bg-[#222228] border-[#2e2e37] text-[#d4d4dc] hover:bg-rose-500/15 hover:text-rose-300'
                }`}
              >
                <Heart className="w-3 h-3 fill-rose-500 text-rose-500" />
                <span>全部最爱</span>
              </button>
              <button
                onClick={() => {
                  toggleFavoriteAssets(selectedAssetIds, false);
                  pushToast(`已取消 ${totalSel} 张的最爱`);
                }}
                className="py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] border border-[#2e2e37] text-[#b4b4c0] text-[11px]"
              >
                取消最爱
              </button>
            </div>
          </div>

          {/* Batch Add Colored Tag */}
          <div>
            <div className="text-[11px] text-[#82828e] mb-1.5">批量标注新标签</div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && tagInput.trim()) {
                    addTagToAssets(selectedAssetIds, tagInput, newTagColor);
                    pushToast(`已为 ${totalSel} 张图添加标签「${tagInput.trim()}」`, 'success');
                    setTagInput('');
                  }
                }}
                placeholder="输入标签名…"
                className="flex-1 min-w-0 h-7 px-2.5 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-white outline-none"
              />
              <button
                onClick={() => {
                  if (!tagInput.trim()) return;
                  addTagToAssets(selectedAssetIds, tagInput, newTagColor);
                  pushToast(`已为 ${totalSel} 张图添加标签「${tagInput.trim()}」`, 'success');
                  setTagInput('');
                }}
                style={{ backgroundColor: newTagColor }}
                className="px-2.5 h-7 rounded-md text-white text-[11px] font-medium shrink-0 hover:brightness-110"
              >
                添加
              </button>
            </div>
            {renderColorPickerDots(newTagColor, setNewTagColor)}
          </div>

          {/* Existing Tags Batch Toggle */}
          {allExistingTags.length > 0 && (
            <div>
              <div className="text-[11px] text-[#82828e] mb-1.5">
                一键切换已有标签 <span className="text-[#5e5e68]">（点击批量增删）</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {allExistingTags.map((tag) => {
                  const color = tagColors[tag] || getDefaultTagColor(tag);
                  const countWithTag = selectedAssets.filter((a) => a.tags.includes(tag)).length;
                  const allHave = countWithTag === totalSel;
                  const someHave = countWithTag > 0 && countWithTag < totalSel;

                  return (
                    <button
                      key={tag}
                      onClick={() => {
                        if (allHave) {
                          removeTagFromAssets(selectedAssetIds, tag);
                        } else {
                          addTagToAssets(selectedAssetIds, tag);
                        }
                      }}
                      style={{
                        backgroundColor: allHave ? color : someHave ? `${color}28` : 'transparent',
                        borderColor: allHave || someHave ? color : '#343440',
                        borderStyle: someHave ? 'dashed' : 'solid',
                        color: allHave ? '#ffffff' : '#d8d8e4',
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-all hover:brightness-115"
                    >
                      {allHave ? (
                        <Check className="w-2.5 h-2.5" />
                      ) : (
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: color }} />
                      )}
                      <span>{tag}</span>
                      {someHave && (
                        <span className="text-[10px] opacity-80 tabular-nums">
                          {countWithTag}/{totalSel}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      );
    }

    // Single Asset Inspector
    const asset = selectedAssets[0];
    const availableTags = allExistingTags.filter((t) => !asset.tags.includes(t));

    return (
      <div className="p-3 space-y-4 overflow-y-auto h-full">
        {/* Preview Thumbnail (native drag-out to QQ / WeChat / Explorer) */}
        <div
          draggable
          onDragStart={(e) => {
            e.preventDefault();
            window.meowbox.startNativeDrag([asset.filePath], asset.filePath);
          }}
          title="可拖拽发送到 QQ / 微信 / 其他软件"
          className="w-full aspect-[4/3] rounded-lg overflow-hidden bg-[#111113] border border-[#27272f] flex items-center justify-center cursor-grab active:cursor-grabbing"
        >
          <img
            src={getThumbUrl(asset)}
            alt={asset.name}
            draggable={false}
            className="w-full h-full object-contain pointer-events-none"
          />
        </div>

        {/* Name */}
        <input
          type="text"
          value={asset.name}
          onChange={(e) => updateAsset(asset.id, { name: e.target.value })}
          className="w-full bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] rounded-md px-2.5 py-1.5 text-[12px] font-medium text-[#f0f0f2] outline-none"
        />

        {/* Primary actions: Add to Canvas + Favorite Heart */}
        <div className="flex gap-1.5">
          <button
            onClick={() => {
              addAssetsToCanvas([asset]);
              pushToast(`已将「${asset.name}」加入画布`, 'success');
              if (viewMode === 'library') setViewMode('split');
            }}
            className="flex-1 py-2 rounded-lg bg-[#6e7bf2] hover:bg-[#7d89f4] text-white text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>添加到画布</span>
          </button>

          <button
            onClick={() => toggleFavoriteAssets([asset.id])}
            title={asset.favorite ? '取消最爱' : '加入最爱'}
            className={`px-3 py-2 rounded-lg border flex items-center justify-center gap-1 text-[12px] transition-colors ${
              asset.favorite
                ? 'bg-rose-500/20 border-rose-500/50 text-rose-400'
                : 'bg-[#202026] border-[#2e2e38] text-[#9898a3] hover:text-rose-400 hover:border-rose-500/40'
            }`}
          >
            <Heart
              className={`w-4 h-4 ${asset.favorite ? 'fill-rose-500 text-rose-500' : ''}`}
            />
          </button>
        </div>

        {/* Dominant Color Palette (Copy + Send to Canvas Palette) */}
        {asset.colors.length > 0 && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-[#82828e]">
                主色调 <span className="text-[#5e5e68]">（点击复制）</span>
              </span>
              <button
                onClick={() => {
                  addPaletteToCanvas(asset.colors, `${asset.name.slice(0, 12)} 主色`);
                  if (viewMode === 'library') setViewMode('split');
                }}
                className="flex items-center gap-1 text-[10px] text-emerald-400 hover:underline"
              >
                <Palette className="w-3 h-3" /> 生成画布色卡
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              {asset.colors.map((hex, i) => (
                <button
                  key={`${hex}-${i}`}
                  title={`点击复制 ${hex}`}
                  onClick={() => {
                    navigator.clipboard.writeText(hex);
                    pushToast(`已复制色值 ${hex}`, 'success');
                  }}
                  style={{ backgroundColor: hex }}
                  className="flex-1 h-7 rounded-md border border-white/15 hover:scale-105 transition-transform"
                />
              ))}
            </div>
          </div>
        )}

        {/* Colored Tags */}
        <div>
          <div className="text-[11px] text-[#82828e] mb-1.5">标签</div>
          {asset.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2">
              {asset.tags.map((tag) => {
                const color = tagColors[tag] || getDefaultTagColor(tag);
                const pickerOpen = editingColorForTag === tag;
                return (
                  <div key={tag} className="relative">
                    <span
                      style={{
                        backgroundColor: `${color}28`,
                        borderColor: `${color}66`,
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[#f0f0f5] text-[11px]"
                    >
                      <button
                        title="修改标签颜色"
                        onClick={() => setEditingColorForTag(pickerOpen ? null : tag)}
                        style={{ backgroundColor: color }}
                        className="w-2 h-2 rounded-full shrink-0 hover:scale-125 transition-transform"
                      />
                      <span>{tag}</span>
                      <button
                        onClick={() => removeTagFromAssets([asset.id], tag)}
                        className="opacity-70 hover:opacity-100"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>

                    {pickerOpen && (
                      <div className="absolute left-0 top-full mt-1 p-1.5 rounded-lg bg-[#1d1d24] border border-[#32323e] shadow-2xl z-30 grid grid-cols-5 gap-1 w-[112px]">
                        {TAG_COLOR_PALETTE.map((hex) => (
                          <button
                            key={hex}
                            onClick={() => {
                              setTagColor(tag, hex);
                              setEditingColorForTag(null);
                            }}
                            style={{ backgroundColor: hex }}
                            className={`w-4 h-4 rounded-full border ${
                              hex === color
                                ? 'border-white scale-110'
                                : 'border-white/15 hover:scale-110'
                            }`}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex gap-1.5">
            <input
              type="text"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tagInput.trim()) {
                  addTagToAssets([asset.id], tagInput, newTagColor);
                  setTagInput('');
                }
              }}
              placeholder="输入新标签（Enter 添加）"
              className="flex-1 min-w-0 h-7 px-2.5 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-white outline-none"
            />
            <button
              onClick={() => {
                if (!tagInput.trim()) return;
                addTagToAssets([asset.id], tagInput, newTagColor);
                setTagInput('');
              }}
              style={{ backgroundColor: newTagColor }}
              className="px-2 h-7 rounded-md text-white text-[11px] font-medium shrink-0 hover:brightness-110"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          {renderColorPickerDots(newTagColor, setNewTagColor)}

          {availableTags.length > 0 && (
            <div className="mt-2.5">
              <div className="text-[10px] text-[#666672] mb-1">点击快速添加已有标签</div>
              <div className="flex flex-wrap gap-1">
                {availableTags.slice(0, 20).map((tag) => {
                  const color = tagColors[tag] || getDefaultTagColor(tag);
                  return (
                    <button
                      key={tag}
                      onClick={() => addTagToAssets([asset.id], tag)}
                      style={{ borderColor: `${color}55` }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#1d1d23] hover:bg-[#272730] border text-[11px] text-[#c8c8d4]"
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                      <span>{tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Notes */}
        <div>
          <div className="text-[11px] text-[#82828e] mb-1">备注</div>
          <textarea
            rows={3}
            value={asset.note}
            onChange={(e) => updateAsset(asset.id, { note: e.target.value })}
            placeholder="记录光影、构图或灵感来源…"
            className="w-full px-2.5 py-1.5 rounded-md bg-[#1d1d22] border border-[#2a2a32] focus:border-[#6e7bf2] text-[12px] text-[#e4e4e8] outline-none resize-none"
          />
        </div>

        {/* File info */}
        <div className="border-t border-[#24242b] pt-3 space-y-1.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-[#72727e]">尺寸</span>
            <span className="text-[#c8c8d2] tabular-nums">
              {asset.width > 0 ? `${asset.width} × ${asset.height}` : '读取中…'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#72727e]">比例</span>
            <span className="text-[#c8c8d2] tabular-nums">
              {formatAspectRatio(asset.width, asset.height)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#72727e]">格式 / 大小</span>
            <span className="text-[#c8c8d2] tabular-nums">
              {asset.ext} · {formatBytes(asset.sizeBytes)}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#72727e]">来源</span>
            <span className="text-[#c8c8d2]">
              {asset.sourceType === 'indexed' ? '本地原地索引' : '应用托管副本'}
            </span>
          </div>

          <div className="pt-2 space-y-1.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                onClick={async () => {
                  const ok = await window.meowbox.copyImageToClipboard(asset.filePath);
                  pushToast(ok ? '已复制原图（位图）' : '复制失败', ok ? 'success' : 'error');
                }}
                className="py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc] flex items-center justify-center gap-1"
              >
                <Copy className="w-3 h-3" /> 复制原图
              </button>
              <button
                onClick={() => copyOriginalFile(asset.filePath)}
                title="以文件形式复制原图（发微信/QQ 防压缩）"
                className="py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc] flex items-center justify-center gap-1"
              >
                <FileImage className="w-3 h-3" /> 复制原图文件
              </button>
              <button
                onClick={() => copyWatermarkedImage(asset.filePath)}
                title="复制带水印原分辨率图片（位图）"
                className="py-1.5 rounded-md bg-[#6e7bf2]/15 hover:bg-[#6e7bf2]/25 border border-[#6e7bf2]/40 text-[#b4beff] flex items-center justify-center gap-1"
              >
                <Stamp className="w-3 h-3" /> 复制水印图
              </button>
              <button
                onClick={() => copyWatermarkedFile(asset.filePath, asset.name)}
                title="以 PNG 文件形式复制带水印图片（防压缩）"
                className="py-1.5 rounded-md bg-[#6e7bf2]/15 hover:bg-[#6e7bf2]/25 border border-[#6e7bf2]/40 text-[#b4beff] flex items-center justify-center gap-1"
              >
                <FileImage className="w-3 h-3" /> 复制水印文件
              </button>
            </div>
            <button
              onClick={() => window.meowbox.revealInExplorer(asset.filePath)}
              className="w-full py-1.5 rounded-md bg-[#222228] hover:bg-[#2c2c34] text-[#d4d4dc] flex items-center justify-center gap-1"
            >
              <FolderOpen className="w-3 h-3" /> 打开文件位置
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <aside className="w-[268px] shrink-0 bg-[#16161a] border-l border-[#25252b] flex flex-col overflow-hidden">
      <div className="h-[38px] shrink-0 px-3 border-b border-[#232329] flex items-center justify-between">
        <span className="text-[11px] font-medium tracking-wide text-[#8e8e98]">
          {showCanvasInspector ? '画布元素属性' : '参考图属性'}
        </span>
      </div>
      <div className="flex-1 overflow-hidden">
        {showCanvasInspector ? renderCanvasItemInspector() : renderAssetInspector()}
      </div>
    </aside>
  );
}
