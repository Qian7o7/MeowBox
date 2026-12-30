export type ShortcutAction =
  | 'toggleFocusMode'
  | 'toggleGrayscale'
  | 'flipHorizontal'
  | 'flipVertical'
  | 'toggleLock'
  | 'addNote'
  | 'addFrame'
  | 'undo'
  | 'redo'
  | 'pasteImage'
  | 'fitView'
  | 'resetZoom'
  | 'deleteSelected'
  | 'quickLook'
  | 'toggleAlwaysOnTop'
  | 'openSettings';

export type ShortcutMap = Record<ShortcutAction, string>;

export const DEFAULT_SHORTCUTS: ShortcutMap = {
  toggleFocusMode: 'Tab',
  toggleGrayscale: 'G',
  flipHorizontal: 'H',
  flipVertical: 'V',
  toggleLock: 'L',
  addNote: 'N',
  addFrame: 'F',
  undo: 'Ctrl+Z',
  redo: 'Ctrl+Shift+Z',
  pasteImage: 'Ctrl+V',
  fitView: 'Ctrl+0',
  resetZoom: 'Ctrl+1',
  deleteSelected: 'Delete',
  quickLook: 'Space',
  toggleAlwaysOnTop: 'Ctrl+T',
  openSettings: 'Ctrl+,',
};

export interface ShortcutMeta {
  action: ShortcutAction;
  label: string;
  category: '画布' | '图库' | '窗口';
}

export const SHORTCUT_ITEMS: ShortcutMeta[] = [
  { action: 'addNote', label: '添加便签', category: '画布' },
  { action: 'addFrame', label: '添加分组框', category: '画布' },
  { action: 'flipHorizontal', label: '水平翻转选中图片', category: '画布' },
  { action: 'flipVertical', label: '垂直翻转选中图片', category: '画布' },
  { action: 'toggleLock', label: '锁定 / 解锁元素', category: '画布' },
  { action: 'undo', label: '撤销', category: '画布' },
  { action: 'redo', label: '重做', category: '画布' },
  { action: 'deleteSelected', label: '删除选中元素', category: '画布' },
  { action: 'fitView', label: '适应画布视图', category: '画布' },
  { action: 'resetZoom', label: '重置缩放为 100%', category: '画布' },
  { action: 'pasteImage', label: '粘贴剪贴板图片', category: '图库' },
  { action: 'quickLook', label: '大图快速预览', category: '图库' },
  { action: 'toggleGrayscale', label: '灰度明度检查', category: '窗口' },
  { action: 'toggleFocusMode', label: '切换纯净参考模式', category: '窗口' },
  { action: 'toggleAlwaysOnTop', label: '切换窗口置顶', category: '窗口' },
  { action: 'openSettings', label: '打开设置', category: '窗口' },
];

function normalizeKeyName(rawKey: string, code: string): string | null {
  if (rawKey === 'Control' || rawKey === 'Shift' || rawKey === 'Alt' || rawKey === 'Meta') {
    return null;
  }
  if (code === 'Space' || rawKey === ' ') return 'Space';
  if (rawKey === 'Tab') return 'Tab';
  if (rawKey === 'Delete') return 'Delete';
  if (rawKey === 'Backspace') return 'Backspace';
  if (rawKey === 'Enter') return 'Enter';
  if (rawKey === 'Escape') return 'Escape';
  if (rawKey.startsWith('Arrow')) return rawKey;
  if (/^F([1-9]|1[0-2])$/i.test(rawKey)) return rawKey.toUpperCase();
  if (rawKey.length === 1) return rawKey.toUpperCase();
  return rawKey;
}

export function eventToShortcutCombo(e: KeyboardEvent): string | null {
  const key = normalizeKeyName(e.key, e.code);
  if (!key) return null;

  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.shiftKey) parts.push('Shift');
  if (e.altKey) parts.push('Alt');
  parts.push(key);
  return parts.join('+');
}

export function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  if (!combo) return false;
  const current = eventToShortcutCombo(e);
  if (!current) return false;
  return current.toLowerCase() === combo.toLowerCase();
}
