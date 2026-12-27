import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Cookie, Settings2, X } from 'lucide-react';

const STORAGE_KEY = 'bonlee_cookie_consent_v1';

export interface CookiePreferences {
  essential: true;
  analytics: boolean;
  marketing: boolean;
  decidedAt: string;
}

function readSavedPreferences(): CookiePreferences | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CookiePreferences>;
    if (typeof parsed.analytics !== 'boolean' || typeof parsed.marketing !== 'boolean') {
      return null;
    }
    return {
      essential: true,
      analytics: parsed.analytics,
      marketing: parsed.marketing,
      decidedAt: parsed.decidedAt || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function savePreferences(prefs: CookiePreferences) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export const CookieConsentBanner: React.FC = () => {
  const [visible, setVisible] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [analytics, setAnalytics] = useState(true);
  const [marketing, setMarketing] = useState(false);

  useEffect(() => {
    const existing = readSavedPreferences();
    if (!existing) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const handleAcceptAll = () => {
    savePreferences({
      essential: true,
      analytics: true,
      marketing: true,
      decidedAt: new Date().toISOString(),
    });
    setVisible(false);
  };

  const handleRejectNonEssential = () => {
    savePreferences({
      essential: true,
      analytics: false,
      marketing: false,
      decidedAt: new Date().toISOString(),
    });
    setVisible(false);
  };

  const handleSaveCustom = () => {
    savePreferences({
      essential: true,
      analytics,
      marketing,
      decidedAt: new Date().toISOString(),
    });
    setVisible(false);
    setShowSettings(false);
  };

  return (
    <div
      role="dialog"
      aria-label="Cookie preferences"
      className="fixed bottom-16 lg:bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-md z-50 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4"
    >
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
          <Cookie className="w-4.5 h-4.5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Cookie Preferences
            </h2>
            <button
              type="button"
              onClick={handleRejectNonEssential}
              aria-label="Dismiss cookie banner"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
            Bonlee uses essential cookies for your cart and secure checkout, and optional cookies
            to improve your shopping experience. Read our{' '}
            <Link to="/cookies" className="underline font-semibold text-emerald-700 dark:text-emerald-400">
              Cookie Policy
            </Link>
            .
          </p>
        </div>
      </div>

      {showSettings && (
        <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-xs">
          <label className="flex items-center justify-between gap-3">
            <div>
              <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                Essential Cookies
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Required for cart, login & checkout security.
              </span>
            </div>
            <input type="checkbox" checked disabled className="accent-emerald-600 w-4 h-4" />
          </label>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                Analytics
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Helps improve search and site reliability.
              </span>
            </div>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="accent-emerald-600 w-4 h-4"
            />
          </label>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <div>
              <span className="font-semibold text-slate-900 dark:text-slate-100 block">
                Marketing
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Optional promotional relevance.
              </span>
            </div>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              className="accent-emerald-600 w-4 h-4"
            />
          </label>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleAcceptAll}
          className="flex-1 min-w-[96px] py-2 px-3 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-95 transition cursor-pointer"
        >
          Accept All
        </button>
        <button
          type="button"
          onClick={handleRejectNonEssential}
          className="flex-1 min-w-[96px] py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition cursor-pointer"
        >
          Reject
        </button>
        {showSettings ? (
          <button
            type="button"
            onClick={handleSaveCustom}
            className="w-full py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition cursor-pointer"
          >
            Save Preferences
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setShowSettings(true)}
            className="inline-flex items-center justify-center gap-1 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" />
            Settings
          </button>
        )}
      </div>
    </div>
  );
};
