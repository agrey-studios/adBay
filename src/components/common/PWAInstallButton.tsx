import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { isRunningStandalone, usePWAInstall } from '../../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  className?: string;
  compact?: boolean;
  variant?: 'pill' | 'menu-item';
  label?: string;
  onAction?: () => void;
}

export function PWAInstallButton({
  className = '',
  compact = false,
  variant = 'pill',
  label = 'Install App',
  onAction,
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  // iOS ONLY - Safari has no beforeinstallprompt
  if (isIOS) {
    return (
      <>
        {variant === 'menu-item' ? (
          <button
            type="button"
            onClick={() => setShowIOSModal(true)}
            className={`w-full flex items-center gap-[5px] h-[32px] min-h-[32px] py-0 px-[12px] text-[12px] md:h-auto md:min-h-0 md:px-4 md:py-2 md:text-[12.5px] text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] cursor-pointer text-left font-semibold transition-colors ${className}`}
          >
            <Download className="w-[18px] h-[18px] md:w-4 md:h-4 text-[#00C853] shrink-0" />
            <span>{label}</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowIOSModal(true)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-[#00C853] hover:bg-[#00b248] text-white font-bold transition-colors cursor-pointer whitespace-nowrap ${
              compact ? 'h-[30px] px-3 text-[12px]' : 'h-[34px] px-3.5 text-[12px]'
            } ${className}`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>{label === 'Install App' ? 'Install Bonlee App' : label}</span>
          </button>
        )}

        {showIOSModal && (
          <div
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Install Bonlee on iOS"
            onClick={() => {
              setShowIOSModal(false);
              onAction?.();
            }}
          >
            <div
              className="w-full max-w-xs rounded-[14px] bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-white/10 p-5 shadow-2xl space-y-3 text-slate-900 dark:text-white"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/icons/icon-192.png"
                    alt="Bonlee"
                    className="w-10 h-10 rounded-[10px] shrink-0"
                  />
                  <h3 className="text-[14px] font-bold">Install Bonlee</h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowIOSModal(false);
                    onAction?.();
                  }}
                  aria-label="Close"
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-slate-100 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-[12px] text-slate-700 dark:text-[#D4D4D8] leading-relaxed">
                Tap <Share className="inline w-3.5 h-3.5 mx-0.5 -mt-0.5 text-[#00C853]" />{' '}
                <strong>Share</strong> → <strong>Add to Home Screen</strong>
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowIOSModal(false);
                  onAction?.();
                }}
                className="w-full h-[34px] rounded-full bg-[#00C853] hover:bg-[#00b248] text-white text-[12px] font-bold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  // Android / Desktop - DIRECT INSTALL via native beforeinstallprompt
  const handleDirectInstall = async () => {
    if (!isInstallable) return;
    await install();
    onAction?.();
  };

  if (variant === 'pill' && !isInstallable) {
    return null;
  }

  return variant === 'menu-item' ? (
    <button
      type="button"
      disabled={!isInstallable}
      onClick={() => void handleDirectInstall()}
      className={`w-full flex items-center gap-[5px] h-[32px] min-h-[32px] py-0 px-[12px] text-[12px] md:h-auto md:min-h-0 md:px-4 md:py-2 md:text-[12.5px] text-[#171717] dark:text-white hover:bg-[#F3F5F2] dark:hover:bg-[#2A2A2A] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer text-left font-semibold transition-colors ${className}`}
    >
      <Download className="w-[18px] h-[18px] md:w-4 md:h-4 text-[#00C853] shrink-0" />
      <span>{label}</span>
    </button>
  ) : (
    <button
      type="button"
      disabled={!isInstallable}
      onClick={() => void handleDirectInstall()}
      className={`inline-flex items-center justify-center gap-1.5 rounded-full bg-[#00C853] hover:bg-[#00b248] disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold transition-colors cursor-pointer whitespace-nowrap ${
        compact ? 'h-[30px] px-3 text-[12px]' : 'h-[34px] px-3.5 text-[12px]'
      } ${className}`}
    >
      <Download className="w-3.5 h-3.5 shrink-0" />
      <span>{label === 'Install App' ? 'Install Bonlee App' : label}</span>
    </button>
  );
}

export function PWAInstallBanner() {
  const { isInstallable, isInstalled, isIOS, install, isBannerDismissed, dismissBanner } =
    usePWAInstall();
  const [visible, setVisible] = useState(false);
  const [showIOSModal, setShowIOSModal] = useState(false);

  useEffect(() => {
    if (isInstalled || isBannerDismissed()) {
      setVisible(false);
      return;
    }
    // Only pop the banner when native install is ready (Android/Desktop) or on iOS
    if (!isInstallable && !isIOS) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => {
      if (!isRunningStandalone()) {
        setVisible(true);
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [isInstalled, isInstallable, isIOS]);

  if (isInstalled || !visible) {
    return null;
  }

  const handleDismiss = () => {
    dismissBanner();
    setVisible(false);
    setShowIOSModal(false);
  };

  const handleInstall = async () => {
    if (isIOS) {
      setShowIOSModal(true);
      return;
    }
    if (!isInstallable) return;
    const result = await install();
    if (result === 'accepted') {
      setVisible(false);
    }
  };

  return (
    <aside
      role="dialog"
      aria-label="Install Bonlee App"
      className="fixed left-2 right-2 bottom-[80px] lg:left-auto lg:right-4 lg:bottom-4 lg:w-[360px] z-50 bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-white/15 rounded-[14px] shadow-[0_10px_30px_rgba(15,23,42,0.18)] p-3 text-slate-900 dark:text-white"
    >
      <div className="flex items-start gap-2.5">
        <img
          src="/icons/icon-192.png"
          alt="Bonlee"
          className="w-12 h-12 rounded-[11px] shrink-0 shadow-xs"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[12px] lg:text-[14px] font-bold leading-tight truncate">
                Install Bonlee App
              </p>
              <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] leading-snug mt-0.5">
                Quick access &amp; order alerts
              </p>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss install banner"
              className="w-7 h-7 rounded-full flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:text-[#A3A3A3] dark:hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {showIOSModal && (
            <p className="mt-2 rounded-[8px] bg-[#E6F4EA] dark:bg-[#00C853]/15 border border-[#00C853]/30 px-2.5 py-2 text-[12px] text-slate-800 dark:text-[#E5E5E5] leading-snug">
              Tap <Share className="inline w-3.5 h-3.5 mx-0.5 -mt-0.5 text-[#15803D]" />{' '}
              <strong>Share</strong> → <strong>Add to Home Screen</strong>
            </p>
          )}

          <div className="flex items-center gap-2 mt-2.5">
            <button
              type="button"
              disabled={!isIOS && !isInstallable}
              onClick={() => void handleInstall()}
              className="flex-1 h-[30px] px-3 rounded-full bg-[#00C853] hover:bg-[#00b248] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Install App</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="h-[30px] px-2.5 rounded-full text-[12px] font-semibold text-slate-600 hover:bg-slate-100 dark:text-[#B3B3B3] dark:hover:bg-white/10 cursor-pointer whitespace-nowrap"
            >
              Later
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function OfflineIndicator() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[82px] lg:bottom-4 left-3 z-50 flex items-center gap-2 rounded-full bg-amber-600 px-3 py-1.5 text-[12px] font-bold text-white shadow-lg"
    >
      <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
      <span>Offline — Showing cached content</span>
    </div>
  );
}
