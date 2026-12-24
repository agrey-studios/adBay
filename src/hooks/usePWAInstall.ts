import { useEffect, useState } from 'react';

const DISMISS_STORAGE_KEY = 'adbay_pwa_banner_dismissed_at';
const DISMISS_COOLDOWN_MS = 1000 * 60 * 60 * 24 * 3; // 3 days

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

// Capture beforeinstallprompt globally at module load so late-mounting menus/banners never miss it
let cachedDeferredPrompt: BeforeInstallPromptEvent | null = null;
let listenersBound = false;
const promptSubscribers = new Set<(prompt: BeforeInstallPromptEvent | null) => void>();

function notifyPromptSubscribers() {
  for (const cb of promptSubscribers) {
    cb(cachedDeferredPrompt);
  }
}

export function initPWAInstallListener() {
  if (typeof window === 'undefined' || listenersBound) return;
  listenersBound = true;

  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    cachedDeferredPrompt = e as BeforeInstallPromptEvent;
    notifyPromptSubscribers();
  });

  window.addEventListener('appinstalled', () => {
    cachedDeferredPrompt = null;
    notifyPromptSubscribers();
  });
}

if (typeof window !== 'undefined') {
  initPWAInstallListener();
}

export function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => cachedDeferredPrompt
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isRunningStandalone());
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    initPWAInstallListener();

    const standaloneQuery = window.matchMedia('(display-mode: standalone)');
    const updateStandalone = () => setIsInstalled(isRunningStandalone());
    updateStandalone();
    standaloneQuery.addEventListener?.('change', updateStandalone);

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));

    const handlePromptUpdate = (next: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(next);
    };
    promptSubscribers.add(handlePromptUpdate);
    // Sync immediately in case prompt fired before mount
    setDeferredPrompt(cachedDeferredPrompt);

    const handleAppInstalled = () => {
      setIsInstalled(true);
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
    };
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      standaloneQuery.removeEventListener?.('change', updateStandalone);
      promptSubscribers.delete(handlePromptUpdate);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
    const promptEvent = deferredPrompt || cachedDeferredPrompt;
    if (!promptEvent) return 'unavailable';
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      cachedDeferredPrompt = null;
      setDeferredPrompt(null);
      notifyPromptSubscribers();
      if (outcome === 'accepted') {
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    } catch {
      return 'unavailable';
    }
  };

  const isBannerDismissed = () => {
    try {
      const raw = localStorage.getItem(DISMISS_STORAGE_KEY);
      if (!raw) return false;
      const ts = Number(raw);
      return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS;
    } catch {
      return false;
    }
  };

  const dismissBanner = () => {
    try {
      localStorage.setItem(DISMISS_STORAGE_KEY, String(Date.now()));
    } catch {
      // Ignore storage quota errors
    }
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
    isBannerDismissed,
    dismissBanner,
  };
}
