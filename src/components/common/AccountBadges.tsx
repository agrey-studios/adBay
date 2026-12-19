import { Award, Building2, CheckCircle2, Clock, ShieldCheck, Store as StoreIcon, Tag, Truck } from 'lucide-react';
import { DocumentReviewStatus, SellerAccountType, VerificationStatus } from '../../types/marketplace';

interface AccountBadgesProps {
  roleKind?: 'seller' | 'courier' | 'logistics';
  accountType?: SellerAccountType;
  status: string;
  verified?: boolean;
  isOfficial?: boolean;
  documentReviewStatus?: DocumentReviewStatus;
  verificationStatus?: VerificationStatus;
}

export function formatApprovalStatusLabel(status: string): string {
  if (status === 'pending' || status === 'under_review') return 'Awaiting Approval';
  if (status === 'approved') return 'Approved';
  if (status === 'rejected') return 'Rejected';
  if (status === 'suspended') return 'Suspended';
  return status;
}

export function formatAccountTypeLabel(accountType?: SellerAccountType): string {
  if (accountType === 'company') return 'Company';
  if (accountType === 'brand') return 'Brand';
  return 'Seller';
}

export function AccountBadges({
  roleKind = 'seller',
  accountType = 'seller',
  status,
  verified = false,
  isOfficial = false,
  documentReviewStatus,
  verificationStatus,
}: AccountBadgesProps) {
  const isApproved = status === 'approved';
  const typeLabel =
    roleKind === 'courier'
      ? 'Courier'
      : roleKind === 'logistics'
        ? 'Logistics'
        : formatAccountTypeLabel(accountType);
  const TypeIcon =
    roleKind === 'courier'
      ? Truck
      : roleKind === 'logistics' || accountType === 'company'
        ? Building2
        : accountType === 'brand'
          ? Tag
          : StoreIcon;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {/* Status Badge */}
      <span
        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
          isApproved
            ? 'bg-emerald-50 dark:bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] border-emerald-300 dark:border-[#1DB954]/30'
            : status === 'pending' || status === 'under_review'
            ? 'bg-amber-50 dark:bg-[#F59E0B]/15 text-amber-800 dark:text-[#FBBF24] border-amber-300 dark:border-[#F59E0B]/30'
            : 'bg-red-50 dark:bg-red-500/15 text-red-700 dark:text-red-400 border-red-300 dark:border-red-500/30'
        }`}
      >
        {!isApproved && <Clock className="w-3 h-3" />}
        {isApproved && <CheckCircle2 className="w-3 h-3" />}
        <span>{formatApprovalStatusLabel(status)}</span>
      </span>

      {/* Approved Account Type Badge ('Seller' / 'Company' / 'Brand' / 'Courier') */}
      {isApproved && (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-[#242424] text-slate-800 dark:text-white border border-slate-300 dark:border-white/15">
          <TypeIcon className="w-3 h-3 text-[#15803D] dark:text-[#1DB954]" />
          <span>{typeLabel}</span>
        </span>
      )}

      {/* Verified Badge */}
      {verified && (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-300 dark:border-sky-500/30">
          <ShieldCheck className="w-3 h-3" />
          <span>Verified</span>
        </span>
      )}

      {/* Official Badge */}
      {isOfficial && (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-300 dark:border-purple-500/30">
          <Award className="w-3 h-3" />
          <span>Official</span>
        </span>
      )}

      {/* Document Review Badge */}
      {documentReviewStatus && documentReviewStatus !== 'none' && (
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold border ${
            documentReviewStatus === 'approved'
              ? 'bg-emerald-50/70 dark:bg-[#1DB954]/10 text-emerald-700 dark:text-[#1DB954] border-emerald-200 dark:border-[#1DB954]/20'
              : documentReviewStatus === 'awaiting_review'
              ? 'bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-500/30'
              : 'bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 border-red-200 dark:border-red-500/30'
          }`}
        >
          {documentReviewStatus === 'awaiting_review'
            ? 'Docs: Awaiting Review'
            : documentReviewStatus === 'approved'
            ? 'Docs: Approved'
            : 'Docs: Rejected'}
        </span>
      )}

      {/* Verification Review Badge (only when awaiting or rejected) */}
      {!verified && verificationStatus === 'awaiting_verification' && (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
          Awaiting Verification
        </span>
      )}
    </div>
  );
}
