import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, Lock, Mail, Phone, ShieldCheck, User } from 'lucide-react';
import { auth } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';
import { checkSimilarOrRegisteredContacts, registerContactHashes } from '../services/orderService';
import { isValidReturnUrl } from '../lib/sellerContinuity';

export function AuthPage() {
  const { user, loginWithGoogle, loginWithEmail, registerWithEmail, sendResetEmail, resendVerification, showToast } =
    useMarketplace();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returnUrl = isValidReturnUrl(searchParams.get('returnUrl'));
  const hasReturnUrl = Boolean(searchParams.get('returnUrl'));
  const initialMode = searchParams.get('mode') === 'register' ? 'register' : 'login';

  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [confirmedSimilarContact, setConfirmedSimilarContact] = useState(false);

  if (user) {
    return (
      <div className="w-full sm:max-w-md sm:mx-auto px-0 sm:px-4 py-4 sm:py-10">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-4 text-center shadow-xs dark:shadow-none">
          <ShieldCheck className="w-10 h-10 text-[#15803D] dark:text-[#1DB954] mx-auto" />
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Signed in as {user.displayName || user.email}</h1>
          {!user.emailVerified && (
            <div className="bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[6px] p-3 text-[12.5px] text-amber-900 dark:text-[#FDE68A] space-y-2">
              <p>Your email is not verified yet. You can shop and place orders right away, or verify your inbox anytime for extra account security.</p>
              <button
                type="button"
                onClick={() => resendVerification()}
                className="px-3 py-1.5 bg-[#1DB954] text-black rounded-[6px] font-bold text-[12px]"
              >
                Resend Verification Email
              </button>
            </div>
          )}
          <div className="flex gap-2 justify-center">
            <button
              type="button"
              onClick={() => navigate('/account')}
              className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]"
            >
              Go to My Account
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 border border-slate-200 dark:border-white/10 bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[13px] font-medium rounded-[6px]"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleGoogle = async () => {
    setErrorMsg('');
    setBusy(true);
    try {
      await loginWithGoogle();
      if (auth.currentUser) {
        registerContactHashes({
          userId: auth.currentUser.uid,
          email: auth.currentUser.email || undefined,
        }).catch(() => {});
      }
      navigate(hasReturnUrl ? returnUrl : '/');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setErrorMsg('Sign-in was cancelled before finishing. Please try again.');
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('Network issue detected. Please check your connection and try again.');
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg('Your browser blocked the sign-in window. Please allow pop-ups and try again.');
      } else {
        setErrorMsg('Unable to sign in with Google right now. Please try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setBusy(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        if (auth.currentUser) {
          registerContactHashes({
            userId: auth.currentUser.uid,
            email: auth.currentUser.email || email,
          }).catch(() => {});
        }
        navigate(hasReturnUrl ? returnUrl : '/');
      } else if (mode === 'register') {
        if (!confirmedSimilarContact) {
          const check = await checkSimilarOrRegisteredContacts({
            email: email.trim(),
            phone: phone.trim() || undefined,
          });
          if (check.warnings.length > 0) {
            setContactWarnings(check.warnings);
            setBusy(false);
            return;
          }
        }
        await registerWithEmail(name, email, password);
        if (auth.currentUser) {
          await registerContactHashes({
            userId: auth.currentUser.uid,
            email: email.trim(),
            phone: phone.trim() || undefined,
          });
        }
        navigate(hasReturnUrl ? returnUrl : '/account');
      } else {
        await sendResetEmail(email);
        showToast('Password reset email dispatched', 'info');
        setMode('login');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMsg('Email sign-in is currently unavailable. Please continue with Google Sign-In below.');
      } else if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
        setErrorMsg('Incorrect email or password. Please check your details and try again.');
      } else if (code === 'auth/email-already-in-use') {
        setErrorMsg('An account already exists with this email address. Please sign in instead.');
      } else if (code === 'auth/weak-password') {
        setErrorMsg('Please choose a stronger password with at least 6 characters.');
      } else if (code === 'auth/invalid-email') {
        setErrorMsg('Please enter a valid email address.');
      } else if (code === 'auth/too-many-requests') {
        setErrorMsg('Too many attempts. Please wait a few minutes and try again.');
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('Network issue detected. Please check your connection and try again.');
      } else {
        setErrorMsg('Unable to complete sign-in right now. Please check your details and try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full sm:max-w-md sm:mx-auto px-0 sm:px-4 py-4 sm:py-8">
      <SeoHead
        title="Sign In or Create Account | Bonlee"
        description="Sign in to your Bonlee account to track orders, save items, message sellers, and checkout with M-Pesa or Mastercard/Visa."
      />

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 space-y-5 shadow-xs dark:shadow-none">
        <div className="text-center">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            {mode === 'login' ? 'Sign In to Bonlee' : mode === 'register' ? 'Create Bonlee Account' : 'Reset Password'}
          </h1>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] mt-1">
            Shop verified vendors or manage your store
          </p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={handleGoogle}
          className="w-full py-2.5 px-4 border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white text-[13px] font-semibold rounded-[6px] flex items-center justify-center gap-2 transition-colors"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
          <span>Continue with Google</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
          <span className="px-3 text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">or use email</span>
          <div className="flex-grow border-t border-slate-200 dark:border-white/10" />
        </div>

        {errorMsg && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-[6px] text-[12.5px] text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {mode === 'register' && contactWarnings.length > 0 && (
          <div className="p-3 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[6px] space-y-2 text-[12px] text-amber-900 dark:text-[#FDE68A]">
            <div className="flex items-start gap-2 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p>Similar or Registered Contact Detected</p>
                <ul className="list-disc pl-4 font-normal mt-1 space-y-0.5">
                  {contactWarnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              </div>
            </div>
            <label className="flex items-center gap-2 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={confirmedSimilarContact}
                onChange={(e) => setConfirmedSimilarContact(e.target.checked)}
                className="accent-[#1DB954]"
              />
              <span>Confirm this is my own contact details and proceed to register</span>
            </label>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3 text-[13px]">
          {mode === 'register' && (
            <>
              <div>
                <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Full Name</label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 dark:text-[#B3B3B3] absolute left-3 top-2.5" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Wanjiku Kamau"
                    className="w-full h-9 pl-9 pr-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Mobile Number</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 dark:text-[#B3B3B3] absolute left-3 top-2.5" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setContactWarnings([]);
                      setConfirmedSimilarContact(false);
                    }}
                    placeholder="0712 345 678"
                    className="w-full h-9 pl-9 pr-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-400 dark:text-[#B3B3B3] absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setContactWarnings([]);
                  setConfirmedSimilarContact(false);
                }}
                placeholder="you@example.com"
                className="w-full h-9 pl-9 pr-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
              />
            </div>
          </div>

          {mode !== 'reset' && (
            <div>
              <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-400 dark:text-[#B3B3B3] absolute left-3 top-2.5" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full h-9 pl-9 pr-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={busy || (mode === 'register' && contactWarnings.length > 0 && !confirmedSimilarContact)}
            className="w-full py-2.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold rounded-[6px]"
          >
            {busy
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'register'
              ? 'Create Account'
              : 'Send Reset Link'}
          </button>
        </form>

        <div className="flex items-center justify-between text-[12px] text-slate-600 dark:text-[#B3B3B3] pt-1">
          {mode === 'login' ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setErrorMsg('');
                  setContactWarnings([]);
                }}
                className="text-[#15803D] dark:text-[#1DB954] font-medium hover:underline"
              >
                New to Bonlee? Register
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('reset');
                  setErrorMsg('');
                }}
                className="hover:underline hover:text-slate-900 dark:hover:text-white"
              >
                Forgot password?
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg('');
                setContactWarnings([]);
              }}
              className="text-[#15803D] dark:text-[#1DB954] font-medium hover:underline"
            >
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
