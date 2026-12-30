import { CheckCircle2, AlertCircle, Info } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-16 right-4 z-[60] flex flex-col gap-2 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1d1d23]/95 backdrop-blur-md border border-[#30303a] shadow-2xl text-[12px] text-[#f0f0f2]"
        >
          {t.type === 'success' ? (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          ) : t.type === 'error' ? (
            <AlertCircle className="w-3.5 h-3.5 text-red-400 shrink-0" />
          ) : (
            <Info className="w-3.5 h-3.5 text-[#828ef5] shrink-0" />
          )}
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}
