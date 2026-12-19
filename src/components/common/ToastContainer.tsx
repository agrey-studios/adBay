import { X } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useMarketplace();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-16 lg:bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-4 sm:px-0 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-[8px] border shadow-2xl text-[13px] font-medium ${
            t.type === 'error'
              ? 'bg-red-600 dark:bg-red-950/95 border-red-500/40 text-white dark:text-red-100'
              : t.type === 'info'
              ? 'bg-slate-900 dark:bg-[#242424] border-slate-700 dark:border-white/15 text-white'
              : 'bg-[#1DB954] border-[#1ed760] text-black font-bold'
          }`}
        >
          <span>{t.text}</span>
          <button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss notification">
            <X className="w-4 h-4 opacity-80" />
          </button>
        </div>
      ))}
    </div>
  );
}
