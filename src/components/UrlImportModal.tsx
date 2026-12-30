import { useEffect, useState } from 'react';
import { Download, Link2, Loader2, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

const COUNT_CHOICES = [20, 50, 100, 200];

export function UrlImportModal() {
  const open = useAppStore((s) => s.urlImportOpen);
  const setOpen = useAppStore((s) => s.setUrlImportOpen);
  const applyUrlImportResult = useAppStore((s) => s.applyUrlImportResult);
  const pushToast = useAppStore((s) => s.pushToast);

  const [input, setInput] = useState('');
  const [folderName, setFolderName] = useState('');
  const [maxCount, setMaxCount] = useState(60);
  const [createFolder, setCreateFolder] = useState(true);
  const [createBoard, setCreateBoard] = useState(false);
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !importing) {
        e.preventDefault();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, importing, setOpen]);

  if (!open) return null;

  const handleImport = async () => {
    const trimmed = input.trim();
    if (!trimmed || !/https?:\/\//i.test(trimmed)) {
      pushToast('请输入至少一条有效的 http:// 或 https:// 链接', 'error');
      return;
    }
    setImporting(true);
    try {
      const res = await window.meowbox.importFromWebUrls(trimmed, {
        maxCount,
        createFolder,
        createBoard,
        ...(folderName.trim() ? { folderName: folderName.trim() } : {}),
      });
      await applyUrlImportResult(res);
      if (res.addedCount > 0) {
        setInput('');
        setFolderName('');
        setOpen(false);
      }
    } catch (err) {
      pushToast(`链接导入失败：${String(err)}`, 'error');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 no-drag"
      onClick={() => {
        if (!importing) setOpen(false);
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[520px] bg-[#18181f] border border-[#2f2f3d] rounded-2xl shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Header */}
        <div className="h-12 px-5 border-b border-[#262632] bg-[#14141a] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-[#8c97ff]" />
            <span className="text-[14px] font-semibold text-[#f0f0f5]">
              通过画板 / 网页链接导入
            </span>
          </div>
          <button
            disabled={importing}
            onClick={() => setOpen(false)}
            className="w-7 h-7 rounded-md flex items-center justify-center text-[#8e8e9c] hover:text-white hover:bg-[#272733] disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-[#d8d8e4] block">
              画板 / 网页 / RSS 链接或批量图片直链
            </label>
            <textarea
              rows={4}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={importing}
              placeholder="粘贴公开画板链接、网页 / RSS 链接，或每行一条图片直链（http:// 或 https://）…"
              className="w-full rounded-lg bg-[#121217] border border-[#2b2b38] focus:border-[#6e7bf2] px-3 py-2 text-[12px] text-[#f0f0f5] placeholder-[#686878] outline-none resize-none leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9a9aaa] block">目标文件夹名称（可选）</label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                disabled={importing}
                placeholder="留空则自动使用页面标题"
                className="w-full h-8 rounded-lg bg-[#121217] border border-[#2b2b38] focus:border-[#6e7bf2] px-2.5 text-[12px] text-[#f0f0f5] placeholder-[#686878] outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] text-[#9a9aaa] block">最多导入张数</label>
              <div className="flex items-center gap-1.5 h-8">
                {COUNT_CHOICES.map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={importing}
                    onClick={() => setMaxCount(n)}
                    className={`flex-1 h-8 rounded-lg text-[11px] font-medium border transition-colors ${
                      maxCount === n
                        ? 'bg-[#6e7bf2]/20 border-[#6e7bf2] text-[#c8ceff]'
                        : 'bg-[#121217] border-[#2b2b38] text-[#9a9aaa] hover:text-white hover:border-[#3c3c4f]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-[12px] text-[#c4c4d2]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={createFolder}
                disabled={importing}
                onChange={(e) => setCreateFolder(e.target.checked)}
                className="accent-[#6e7bf2]"
              />
              <span>自动新建文件夹归类</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={createBoard}
                disabled={importing}
                onChange={(e) => setCreateBoard(e.target.checked)}
                className="accent-[#6e7bf2]"
              />
              <span>同时排版到新画布</span>
            </label>
          </div>

          <div className="text-[11px] text-[#88889a] bg-[#131318] border border-[#242430] rounded-lg px-3 py-2 leading-relaxed">
            仅通过标准网页 / RSS 协议解析公开页面中的图片，无需登录、不内置采集窗口；需登录或动态加载的页面建议直接从浏览器拖图入库。
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#262632] bg-[#14141a] flex items-center justify-end gap-2">
          <button
            disabled={importing}
            onClick={() => setOpen(false)}
            className="px-3.5 py-1.5 rounded-lg text-[12px] text-[#9a9aaa] hover:text-white hover:bg-[#23232e] disabled:opacity-40"
          >
            取消
          </button>
          <button
            disabled={importing}
            onClick={handleImport}
            className="px-4 py-1.5 rounded-lg text-[12px] font-medium bg-[#6e7bf2] hover:bg-[#7d89f4] disabled:opacity-60 text-white inline-flex items-center gap-1.5 transition-colors"
          >
            {importing ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>正在解析并导入…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>开始导入</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
