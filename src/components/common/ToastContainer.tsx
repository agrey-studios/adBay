import { Link } from 'react-router-dom';
import { X } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';

export function ToastContainer() {
  const { toasts, dismissToast } = useMarketplace();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 right-0 sm:right-4 z-50 flex flex-col gap-2 max-w-sm w-full px-3 sm:px-0 pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          aria-live="polite"
          className={`pointer-events-auto flex items-center justify-between gap-2.5 px-4 py-3 rounded-[8px] border shadow-2xl text-[13px] font-medium ${
            t.type === 'error'
              ? 'bg-red-600 dark:bg-red-950/95 border-red-500/40 text-white dark:text-red-100'
              : t.type === 'info'
              ? 'bg-slate-900 dark:bg-[#242424] border-slate-700 dark:border-white/15 text-white'
              : 'bg-white dark:bg-[#1E1E1E] border-[1.5px] border-[#15803D] dark:border-[#4ADE80] text-[#171717] dark:text-white'
          }`}
        >
          <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="line-clamp-2 font-semibold">{t.text}</span>
            {t.actionLabel && t.actionLink && (
              <Link
                to={t.actionLink}
                onClick={() => dismissToast(t.id)}
                className={`text-[12px] font-extrabold underline underline-offset-2 whitespace-nowrap shrink-0 ${
                  t.type === 'success'
                    ? 'text-[#15803D] dark:text-[#9DFC03]'
                    : 'text-[#9DFC03]'
                }`}
              >
                {t.actionLabel}
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="shrink-0 p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
          >
            <X className="w-4 h-4 opacity-80" />
          </button>
        </div>
      ))}
    </div>
  );
}
