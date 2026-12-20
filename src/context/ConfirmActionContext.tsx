import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert, X } from 'lucide-react';

export interface ConfirmActionOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

interface PendingConfirm extends ConfirmActionOptions {
  resolve: (value: boolean) => void;
}

interface ConfirmActionContextValue {
  confirmAction: (options: ConfirmActionOptions) => Promise<boolean>;
  confirmEnabled: true;
  setConfirmEnabled: (enabled: boolean) => void;
}

const ConfirmActionContext = createContext<ConfirmActionContextValue | null>(null);

export function ConfirmActionProvider({ children }: { children: React.ReactNode }) {
  // Confirmation safeguards are permanently enforced across all sensitive actions.
  const confirmEnabled: true = true;
  const setConfirmEnabled = useCallback((_enabled: boolean) => {
    // Locked ON: users cannot disable confirmation dialogs for sensitive operations.
  }, []);

  const [active, setActive] = useState<PendingConfirm | null>(null);
  const queueRef = useRef<PendingConfirm[]>([]);
  const activeRef = useRef<PendingConfirm | null>(null);

  const showNext = useCallback(() => {
    if (activeRef.current || queueRef.current.length === 0) return;
    const next = queueRef.current.shift() || null;
    activeRef.current = next;
    setActive(next);
  }, []);

  const settle = useCallback(
    (result: boolean) => {
      const current = activeRef.current;
      activeRef.current = null;
      setActive(null);
      if (current) {
        current.resolve(result);
      }
      setTimeout(showNext, 0);
    },
    [showNext]
  );

  const confirmAction = useCallback(
    (options: ConfirmActionOptions): Promise<boolean> => {
      return new Promise<boolean>((resolve) => {
        queueRef.current.push({ ...options, resolve });
        showNext();
      });
    },
    [showNext]
  );

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        settle(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, settle]);

  return (
    <ConfirmActionContext.Provider value={{ confirmAction, confirmEnabled, setConfirmEnabled }}>
      {children}
      {active && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="adbay-confirm-title"
          aria-describedby="adbay-confirm-desc"
          onClick={() => settle(false)}
        >
          <div
            className="w-full max-w-md rounded-[10px] border border-[#171717]/30 bg-white shadow-2xl overflow-hidden dark:border-white/15 dark:bg-[#1E1E1E]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E5E8E3] bg-[#171717] px-4 py-3 text-white dark:border-white/10">
              <div className="flex items-center gap-2.5">
                {active.destructive ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#9DFC03]" />
                )}
                <h3
                  id="adbay-confirm-title"
                  className="text-[13.5px] font-bold text-white"
                >
                  {active.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => settle(false)}
                aria-label="Cancel confirmation"
                className="rounded-[6px] p-1 text-white/70 transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 py-4">
              <p
                id="adbay-confirm-desc"
                className="text-[12.5px] leading-relaxed text-[#333333] dark:text-white/80"
              >
                {active.message}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E5E8E3] bg-[#F3F5F2] px-4 py-3 dark:border-white/10 dark:bg-[#161616]">
              <button
                type="button"
                onClick={() => settle(false)}
                className="rounded-[8px] border border-[#171717]/60 bg-white px-3.5 py-1.5 text-[12px] font-semibold text-[#171717] transition-colors hover:bg-[#E7EBE5] dark:border-white/20 dark:bg-[#222222] dark:text-white dark:hover:bg-[#2C2C2C] cursor-pointer"
              >
                {active.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => settle(true)}
                className={`inline-flex items-center gap-1.5 rounded-[8px] px-3.5 py-1.5 text-[12px] font-bold transition-colors cursor-pointer ${
                  active.destructive
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-[#9DFC03] text-[#171717] hover:bg-[#8de600]'
                }`}
              >
                {!active.destructive && <CheckCircle2 className="h-3.5 w-3.5" />}
                {active.confirmLabel || 'Confirm Action'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmActionContext.Provider>
  );
}

export function useConfirmAction(): ConfirmActionContextValue {
  const ctx = useContext(ConfirmActionContext);
  if (!ctx) {
    return {
      confirmAction: async () => true,
      confirmEnabled: true,
      setConfirmEnabled: () => {},
    };
  }
  return ctx;
}
