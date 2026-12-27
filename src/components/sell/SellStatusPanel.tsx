import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  LifeBuoy,
  PencilLine,
  PlusCircle,
  ShieldCheck,
  Store,
} from 'lucide-react';
import type { SellPageStatusResult } from '../../lib/sellApplicationStatus';

interface SellStatusPanelProps {
  status: SellPageStatusResult;
  onEditReapply?: () => void;
  onNavigateAction?: () => void;
  compact?: boolean;
}

export function SellStatusPanel({
  status,
  onEditReapply,
  onNavigateAction,
  compact = false,
}: SellStatusPanelProps) {
  const wrapCls = compact
    ? 'text-center py-4 px-2 space-y-4'
    : 'bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[12px] p-6 sm:p-8 text-center space-y-4 shadow-xs dark:shadow-none max-w-xl mx-auto';

  if (status.state === 'guest') {
    return (
      <div className={wrapCls}>
        <div className="w-12 h-12 rounded-full bg-[#00C853]/12 text-[#15803D] dark:text-[#4ADE80] flex items-center justify-center mx-auto">
          <Store className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Sign in to sell on Bonlee
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] max-w-md mx-auto">
            Sign in or create a free Bonlee account to apply and reach shoppers across Kenya with M-Pesa protection.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
          <Link
            to="/auth?returnUrl=%2Fsell"
            onClick={onNavigateAction}
            className="w-full sm:w-auto px-6 h-10 rounded-full bg-[#00C853] hover:bg-[#00B248] text-white text-[13px] font-bold inline-flex items-center justify-center transition-colors"
          >
            Sign In
          </Link>
          <Link
            to="/auth?mode=register&returnUrl=%2Fsell"
            onClick={onNavigateAction}
            className="w-full sm:w-auto px-6 h-10 rounded-full border-[1.5px] border-[#00C853] text-[#15803D] dark:text-[#4ADE80] hover:bg-[#00C853]/10 text-[13px] font-bold inline-flex items-center justify-center transition-colors"
          >
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  if (status.state === 'pending_approval') {
    return (
      <div className={wrapCls}>
        <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
          <Clock className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Application Under Review
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] max-w-md mx-auto">
            You applied on <strong className="text-slate-900 dark:text-white">{status.appliedDate}</strong>. We will notify you when approved. You cannot sell yet.
          </p>
          {status.shopName && (
            <p className="text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4]">
              Application: {status.shopName}
            </p>
          )}
        </div>
        <div className="pt-1 flex justify-center">
          <Link
            to="/"
            onClick={onNavigateAction}
            className="px-6 h-10 rounded-full bg-[#171717] hover:bg-[#262626] dark:bg-white dark:text-[#171717] text-white text-[13px] font-bold inline-flex items-center justify-center transition-colors"
          >
            Browse Bonlee
          </Link>
        </div>
      </div>
    );
  }

  if (status.state === 'approved_seller') {
    const shopUrl = status.shopId ? `/shop/${status.shopId}` : '/seller';
    return (
      <div className={wrapCls}>
        <div className="w-12 h-12 rounded-full bg-[#00C853]/15 text-[#15803D] dark:text-[#4ADE80] flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            You&apos;re Already a Seller on Bonlee
          </h1>
          <div className="inline-flex flex-wrap items-center justify-center gap-1.5 text-[13px] font-bold text-slate-900 dark:text-white">
            <span>{status.shopName || 'My Shop'}</span>
            {status.shopHandle && (
              <span className="text-[#15803D] dark:text-[#4ADE80] font-semibold">
                {status.shopHandle}
              </span>
            )}
          </div>
          {status.hasPendingChanges && (
            <div className="flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11.5px] font-bold">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Changes pending approval - your shop remains live</span>
              </span>
            </div>
          )}
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] max-w-md mx-auto">
            Your shop is live and you can continue selling, even if recent changes are pending approval.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <Link
            to="/seller?tab=add_product"
            onClick={onNavigateAction}
            className="px-5 h-10 rounded-full bg-[#00C853] hover:bg-[#00B248] text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <PlusCircle className="w-4 h-4 shrink-0" />
            <span>Add a Product</span>
          </Link>
          <Link
            to={shopUrl}
            onClick={onNavigateAction}
            className="px-5 h-10 rounded-full border border-slate-300 dark:border-white/20 bg-white hover:bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <Store className="w-4 h-4 shrink-0" />
            <span>Go to My Shop</span>
          </Link>
          <Link
            to="/seller?tab=settings"
            onClick={onNavigateAction}
            className="px-5 h-10 rounded-full border border-[#15803D] text-[#15803D] dark:text-[#4ADE80] hover:bg-[#E6F4EA] dark:hover:bg-[#15803D]/20 text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <PencilLine className="w-4 h-4 shrink-0" />
            <span>Edit Shop</span>
          </Link>
        </div>
      </div>
    );
  }

  if (status.state === 'other_role') {
    const roleLabel = status.roleLabel || 'Partner';
    const article = status.roleArticle || (roleLabel === 'Admin' ? 'an' : 'a');
    return (
      <div className={wrapCls}>
        <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 flex items-center justify-center mx-auto">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            You&apos;re Already {article} {roleLabel} on Bonlee
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] max-w-md mx-auto">
            Your account is currently registered with the <strong className="text-slate-900 dark:text-white">{roleLabel}</strong> role. You cannot submit a duplicate application for another role without admin action.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {status.canSell ? (
            <Link
              to="/seller?tab=add_product"
              onClick={onNavigateAction}
              className="px-6 h-10 rounded-full bg-[#00C853] hover:bg-[#00B248] text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <PlusCircle className="w-4 h-4 shrink-0" />
              <span>Add a Product</span>
            </Link>
          ) : (
            <Link
              to="/account?tab=support"
              onClick={onNavigateAction}
              className="px-6 h-10 rounded-full bg-[#171717] hover:bg-[#262626] dark:bg-white dark:text-[#171717] text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
            >
              <LifeBuoy className="w-4 h-4 shrink-0" />
              <span>Contact Support</span>
            </Link>
          )}
        </div>
      </div>
    );
  }

  if (status.state === 'rejected') {
    return (
      <div className={wrapCls}>
        <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Application Not Approved
          </h1>
          <div className="rounded-[8px] bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3 text-[12.5px] text-red-800 dark:text-red-200 text-left max-w-md mx-auto">
            <p className="font-bold mb-0.5">Reason:</p>
            <p>{status.reason || 'Please review your application details and re-apply.'}</p>
          </div>
        </div>
        <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={onEditReapply}
            className="px-6 h-10 rounded-full bg-[#00C853] hover:bg-[#00B248] text-white text-[13px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <PencilLine className="w-4 h-4 shrink-0" />
            <span>Edit and Re-apply</span>
          </button>
          <Link
            to="/account?tab=support"
            onClick={onNavigateAction}
            className="px-5 h-10 rounded-full border border-slate-300 dark:border-white/20 text-slate-800 dark:text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
          >
            <LifeBuoy className="w-4 h-4 shrink-0" />
            <span>Contact Support</span>
          </Link>
        </div>
      </div>
    );
  }

  if (status.state === 'suspended') {
    return (
      <div className={wrapCls}>
        <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-500/15 text-red-700 dark:text-red-400 flex items-center justify-center mx-auto">
          <Ban className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
            Your Seller Account Is Suspended
          </h1>
          <div className="rounded-[8px] bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 p-3 text-[12.5px] text-red-800 dark:text-red-200 text-left max-w-md mx-auto">
            <p className="font-bold mb-0.5">Reason:</p>
            <p>{status.reason || 'Suspended by an administrator pending review.'}</p>
          </div>
        </div>
        <div className="pt-1 flex justify-center">
          <Link
            to="/account?tab=support"
            onClick={onNavigateAction}
            className="px-6 h-10 rounded-full bg-[#171717] hover:bg-[#262626] dark:bg-white dark:text-[#171717] text-white text-[13px] font-bold inline-flex items-center gap-1.5 transition-colors"
          >
            <LifeBuoy className="w-4 h-4 shrink-0" />
            <span>Contact Support</span>
          </Link>
        </div>
      </div>
    );
  }

  return null;
}
