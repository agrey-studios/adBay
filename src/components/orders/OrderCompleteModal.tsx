import React from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';

interface OrderCompleteModalProps {
  open: boolean;
  orderNumber?: string;
  busy?: boolean;
  onClose: () => void;
  onOpenDispute: () => void;
  onConfirmComplete: () => void;
}

export const OrderCompleteModal: React.FC<OrderCompleteModalProps> = ({
  open,
  orderNumber,
  busy = false,
  onClose,
  onOpenDispute,
  onConfirmComplete,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="order-complete-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div>
              <h2
                id="order-complete-modal-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100"
              >
                Mark order Complete?
              </h2>
              {orderNumber && (
                <p className="text-xs text-slate-500 dark:text-slate-400">Order #{orderNumber}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          Confirm you received correct item in good condition. Bonlee will release payment to seller
          after completion. If problem, cancel and open dispute instead.
        </p>

        <div className="mt-5 flex flex-col-reverse sm:flex-row gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onOpenDispute}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 text-xs font-bold hover:bg-amber-100 dark:hover:bg-amber-950/70 transition cursor-pointer disabled:opacity-60"
          >
            <AlertTriangle className="w-4 h-4" />
            Open Dispute
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirmComplete}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="w-4 h-4" />
            Yes Complete Order
          </button>
        </div>
      </div>
    </div>
  );
};
