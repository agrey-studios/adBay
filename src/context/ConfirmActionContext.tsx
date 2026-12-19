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
  confirmEnabled: boolean;
  setConfirmEnabled: (enabled: boolean) => void;
}

const STORAGE_KEY = 'adbay_confirm_before_alterations';

const ConfirmActionContext = createContext<ConfirmActionContextValue | null>(null);

export function ConfirmActionProvider({ children }: { children: React.ReactNode }) {
  const [confirmEnabled, setConfirmEnabledState] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });

  const [active, setActive] = useState<PendingConfirm | null>(null);
  const queueRef = useRef<PendingConfirm[]>([]);
  const activeRef = useRef<PendingConfirm | null>(null);

  const setConfirmEnabled = useCallback((enabled: boolean) => {
    setConfirmEnabledState(enabled);
    try {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch {
      // ignore storage errors
    }
  }, []);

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
      // Show queued confirm if any
      setTimeout(showNext, 0);
    },
    [showNext]
  );

  const confirmAction = useCallback(
    (options: ConfirmActionOptions): Promise<boolean> => {
      if (!confirmEnabled) {
        return Promise.resolve(true);
      }
      return new Promise<boolean>((resolve) => {
        queueRef.current.push({ ...options, resolve });
        showNext();
      });
    },
    [confirmEnabled, showNext]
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
            className="w-full max-w-md rounded-md border border-[#C3C4C7] bg-white shadow-xl dark:border-white/15 dark:bg-[#1E2022]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#DCDCDE] bg-[#F6F7F7] px-4 py-3 dark:border-white/10 dark:bg-[#26292C]">
              <div className="flex items-center gap-2.5">
                {active.destructive ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0 text-[#1DB954]" />
                )}
                <h3
                  id="adbay-confirm-title"
                  className="text-sm font-semibold text-[#1D2327] dark:text-white"
                >
                  {active.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => settle(false)}
                aria-label="Cancel confirmation"
                className="rounded p-1 text-[#50575E] transition-colors hover:bg-black/5 hover:text-[#1D2327] dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 py-4">
              <p
                id="adbay-confirm-desc"
                className="text-xs leading-relaxed text-[#50575E] dark:text-white/75"
              >
                {active.message}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#DCDCDE] bg-[#F6F7F7] px-4 py-3 dark:border-white/10 dark:bg-[#26292C]">
              <button
                type="button"
                onClick={() => settle(false)}
                className="rounded border border-[#C3C4C7] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1D2327] transition-colors hover:bg-[#F0F0F1] dark:border-white/15 dark:bg-[#1B1D1F] dark:text-white/85 dark:hover:bg-white/10"
              >
                {active.cancelLabel || 'Cancel'}
              </button>
              <button
                type="button"
                autoFocus
                onClick={() => settle(true)}
                className={`inline-flex items-center gap-1.5 rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                  active.destructive
                    ? 'bg-red-600 text-white hover:bg-red-700'
                    : 'bg-[#1DB954] text-[#051B0C] hover:bg-[#19a64b]'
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
      confirmEnabled: false,
      setConfirmEnabled: () => {},
    };
  }
  return ctx;
}
