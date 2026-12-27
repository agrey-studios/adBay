import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Lock, X } from 'lucide-react';
import { useMarketplace } from '../../context/MarketplaceContext';
import { isValidReturnUrl } from '../../lib/sellerContinuity';

export function GuestSignInSheet() {
  const { guestAuthSheet, closeGuestAuthSheet, loginWithGoogle, showToast } = useMarketplace();
  const navigate = useNavigate();
  const location = useLocation();
  const [busy, setBusy] = useState(false);

  if (!guestAuthSheet?.open) return null;

  const returnUrl = isValidReturnUrl(
    guestAuthSheet.returnUrl || `${location.pathname}${location.search}${location.hash}`
  );

  const handleQuickGoogle = async () => {
    setBusy(true);
    try {
      await loginWithGoogle();
      const cb = guestAuthSheet.onAuthenticated;
      const explicitReturn = guestAuthSheet.returnUrl;
      closeGuestAuthSheet();
      if (cb) {
        cb();
      } else if (explicitReturn && explicitReturn !== `${location.pathname}${location.search}`) {
        navigate(returnUrl);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        showToast('Could not sign in right now. Please try again.', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoSignIn = () => {
    closeGuestAuthSheet();
    navigate(`/auth?returnUrl=${encodeURIComponent(returnUrl)}`);
  };

  const handleGoRegister = () => {
    closeGuestAuthSheet();
    navigate(`/auth?mode=register&returnUrl=${encodeURIComponent(returnUrl)}`);
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[1px] p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="guest-signin-title"
      onClick={closeGuestAuthSheet}
    >
      <div
        className="w-full sm:max-w-[400px] bg-white dark:bg-[#181818] border border-[#E5E7EB] dark:border-white/10 rounded-t-[18px] sm:rounded-[14px] p-5 space-y-4 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-[#00C853]/12 text-[#15803D] dark:text-[#4ADE80] flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2
                id="guest-signin-title"
                className="text-[15px] font-extrabold text-slate-900 dark:text-white leading-tight"
              >
                {guestAuthSheet.title || 'Sign in to contact seller'}
              </h2>
              <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] mt-0.5">
                {guestAuthSheet.subtitle ||
                  'Free Bonlee account — you will return straight to this listing.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeGuestAuthSheet}
            aria-label="Close"
            className="w-7 h-7 rounded-full border border-[#E5E7EB] dark:border-white/15 flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleQuickGoogle}
          className="w-full h-10 px-4 border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[13px] font-semibold rounded-[8px] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
          </svg>
          <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleGoSignIn}
            className="h-10 rounded-[8px] bg-[#00C853] hover:bg-[#00B248] text-white text-[13px] font-bold cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={handleGoRegister}
            className="h-10 rounded-[8px] border border-[#00C853] text-[#15803D] dark:text-[#4ADE80] hover:bg-[#00C853]/10 text-[13px] font-bold cursor-pointer"
          >
            Create Account
          </button>
        </div>

        <button
          type="button"
          onClick={closeGuestAuthSheet}
          className="w-full h-9 text-[12.5px] font-semibold text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white cursor-pointer"
        >
          Continue Browsing
        </button>
      </div>
    </div>
  );
}
