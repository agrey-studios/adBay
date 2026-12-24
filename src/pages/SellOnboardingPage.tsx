import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, Clock, Image as ImageIcon, ShieldCheck, Store, Upload } from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, uploadMarketplaceFile } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { useConfirmAction } from '../context/ConfirmActionContext';
import { SellerAccountType } from '../types/marketplace';
import { SeoHead } from '../components/common/SeoHead';
import { DocumentsGallery } from '../components/common/DocumentsGallery';
import { AccountBadges } from '../components/common/AccountBadges';
import { notifyAdmins } from '../services/notificationService';
import { checkSimilarOrRegisteredContacts, registerContactHashes } from '../services/orderService';
import { slugify } from '../utils/format';

export function SellOnboardingPage() {
  const { user, userProfile, sellerProfile, isAdmin, openBecomePartnerModal, settings, showToast } = useMarketplace();
  const { confirmAction } = useConfirmAction();
  const navigate = useNavigate();

  const [accountType, setAccountType] = useState<SellerAccountType>('seller');
  const [fullName, setFullName] = useState(userProfile?.displayName || user?.displayName || '');
  const [storeName, setStoreName] = useState('');
  const [email, setEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('Nairobi CBD');
  const [idDocumentRef, setIdDocumentRef] = useState('');
  const [documentUrls, setDocumentUrls] = useState<string[]>([]);
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [payoutMethod, setPayoutMethod] = useState<'mpesa' | 'bank'>('mpesa');
  const [payoutAccountMasked, setPayoutAccountMasked] = useState('');
  const [agreedPolicy, setAgreedPolicy] = useState(false);
  const [contactWarnings, setContactWarnings] = useState<string[]>([]);
  const [confirmedSimilarContact, setConfirmedSimilarContact] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const inputClass =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#1DB954]';

  if (!user) {
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-0 sm:px-4 py-6 sm:py-12">
        <SeoHead title="Sell on adBay | Vendor, Company & Brand Registration" description="Register as an independent seller, registered company, or official brand on adBay and reach shoppers nationwide." />
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 text-center space-y-3 shadow-xs dark:shadow-none">
          <Store className="w-10 h-10 text-[#15803D] dark:text-[#1DB954] mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Sell on adBay</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Reach retail shoppers nationwide with M-Pesa &amp; Mastercard/Visa card checkout, automated suborder management, and tracked pickups.
          </p>
          <Link to="/auth" className="inline-block px-5 py-2.5 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]">
            Sign In to Apply
          </Link>
        </div>
      </div>
    );
  }

  if (sellerProfile) {
    const isPending = sellerProfile.status === 'pending' || sellerProfile.status === 'under_review';
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-0 sm:px-4 py-6 sm:py-12">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-6 text-center space-y-3 shadow-xs dark:shadow-none">
          {sellerProfile.status === 'approved' ? (
            <CheckCircle2 className="w-10 h-10 text-[#15803D] dark:text-[#1DB954] mx-auto" />
          ) : (
            <Clock className="w-10 h-10 text-amber-500 dark:text-[#F59E0B] mx-auto" />
          )}
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">
            Store: {sellerProfile.storeName}
          </h1>
          <div className="flex justify-center">
            <AccountBadges
              accountType={sellerProfile.accountType}
              status={sellerProfile.status}
              verified={sellerProfile.verified}
              isOfficial={sellerProfile.isOfficial}
              documentReviewStatus={sellerProfile.documentReviewStatus}
              verificationStatus={sellerProfile.verificationStatus}
            />
          </div>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            {isPending
              ? 'Status: Awaiting Approval. An adBay administrator is reviewing your application and supporting documents. Once approved, you can publish products.'
              : sellerProfile.status === 'rejected' || sellerProfile.status === 'suspended'
              ? 'Your seller account requires review. Contact contact@adbay.co.ke for assistance.'
              : 'Access your dashboard to manage products, official documents, verification, orders, and payouts.'}
          </p>
          <Link to="/seller" className="inline-block px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[13px] font-bold rounded-[6px]">
            Open Seller Dashboard
          </Link>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="w-full sm:max-w-lg sm:mx-auto px-0 sm:px-4 py-6 sm:py-12">
        <SeoHead title="Become a Seller | adBay" description="Apply to sell on adBay through our guided partner application." />
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 text-center space-y-4 shadow-xs dark:shadow-none">
          <ShieldCheck className="w-10 h-10 text-[#15803D] dark:text-[#9dfc03] mx-auto" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Apply to Sell on adBay</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Only adBay administrators register seller accounts directly. Submit your details through the guided Become a Seller form for review.
          </p>
          <button
            type="button"
            onClick={() => openBecomePartnerModal('seller')}
            className="inline-flex items-center justify-center px-5 py-2.5 bg-[#9dfc03] hover:bg-[#8de600] text-[#171717] text-[13px] font-bold rounded-full cursor-pointer"
          >
            Become a Seller
          </button>
        </div>
      </div>
    );
  }

  const handleUploadDocs = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingDoc(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadMarketplaceFile(`sellers/${user.uid}`, file);
        uploaded.push(url);
      }
      setDocumentUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 12));
      showToast(`Uploaded ${uploaded.length} supporting document(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Document upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleUploadPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadMarketplaceFile(`sellers/${user.uid}`, file);
        uploaded.push(url);
      }
      setPhotoUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 12));
      showToast(`Uploaded ${uploaded.length} supporting photo(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Photo upload failed', 'error');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.emailVerified) {
      showToast('Please verify your email address first', 'error');
      return;
    }
    if (!agreedPolicy) {
      showToast('Please agree to adBay Seller Policies', 'error');
      return;
    }
    const ok = await confirmAction({
      title: 'Submit Seller Application?',
      message: `Submit "${storeName.trim()}" (${accountType}) application for administrator approval?`,
      confirmLabel: 'Submit Application',
    });
    if (!ok) return;
    setSubmitting(true);
    try {
      if (!confirmedSimilarContact) {
        const check = await checkSimilarOrRegisteredContacts({
          user,
          email: email.trim(),
          phone: phone.trim(),
        });
        if (check.warnings.length > 0) {
          setContactWarnings(check.warnings);
          setSubmitting(false);
          showToast('Review the registered/similar email or phone notice before submitting.', 'info');
          return;
        }
      }

      const storeSlug = slugify(storeName) || `store-${user.uid.slice(0, 6)}`;
      const hasAnyAssets = documentUrls.length > 0 || photoUrls.length > 0;
      const batch = writeBatch(db);
      batch.set(doc(db, 'sellers', user.uid), {
        ownerId: user.uid,
        accountType,
        fullName: fullName.trim(),
        storeName: storeName.trim(),
        slug: storeSlug,
        email: email.trim(),
        phone: phone.trim(),
        description: description.trim(),
        location: location.trim(),
        idDocumentRef: idDocumentRef.trim(),
        ...(documentUrls[0] ? { documentUrl: documentUrls[0] } : {}),
        ...(photoUrls[0] ? { photoUrl: photoUrls[0] } : {}),
        documentUrls,
        photoUrls,
        documentReviewStatus: hasAnyAssets ? 'awaiting_review' : 'none',
        verificationStatus: 'unsubmitted',
        payoutMethod,
        payoutAccountMasked: payoutAccountMasked.trim(),
        agreedPolicy: true,
        status: 'pending',
        verified: false,
        isOfficial: false,
        ratingAvg: 5,
        totalSalesKES: 0,
        isDemo: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'stores', user.uid), {
        ownerId: user.uid,
        accountType,
        storeName: storeName.trim(),
        slug: storeSlug,
        description: description.trim(),
        location: location.trim(),
        status: 'pending',
        verified: false,
        isOfficial: false,
        ratingAvg: 5,
        totalSalesKES: 0,
        isDemo: false,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      await registerContactHashes({ userId: user.uid, email: email.trim(), phone: phone.trim() });

      await notifyAdmins({
        actorId: user.uid,
        actorName: storeName.trim(),
        entityType: 'seller',
        entityId: user.uid,
        title: `New ${accountType} application: ${storeName.trim()}`,
        body: `${fullName.trim()} submitted ${documentUrls.length} document(s) and ${photoUrls.length} photo(s) awaiting approval.`,
        link: '/admin?tab=sellers',
      });

      showToast('Application submitted — Status: Awaiting Approval');
      navigate('/seller');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sellers/${user.uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="w-full sm:max-w-2xl sm:mx-auto px-0 sm:px-4 py-3 sm:py-6">
      <SeoHead title="Register as a Seller, Company or Brand | adBay" description="Apply to open your seller store, registered company, or official brand on adBay." />
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-5 sm:p-6 space-y-5 shadow-xs dark:shadow-none">
        <div className="border-b border-slate-200 dark:border-white/10 pb-3">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">Partner &amp; Seller Registration — adBay</h1>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] mt-1">
            All sellers, companies, and brands undergo administrator approval before publishing products. Upload supporting documents and photos below for review.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[13px]">
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Account Type</label>
            <select
              value={accountType}
              onChange={(e) => setAccountType(e.target.value as SellerAccountType)}
              className={inputClass}
            >
              <option value="seller">Independent Seller</option>
              <option value="company">Registered Company / Business</option>
              <option value="brand">Official Brand</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Full Name</label>
            <input type="text" required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Business / Brand / Store Name</label>
            <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="e.g. Kilimani Electronics" className={inputClass} />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Business Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setContactWarnings([]);
                setConfirmedSimilarContact(false);
              }}
              className={inputClass}
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Phone Number</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setContactWarnings([]);
                setConfirmedSimilarContact(false);
              }}
              placeholder="0712345678"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Physical Location</label>
            <input type="text" required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="e.g. Nairobi CBD, Luthuli Ave" className={inputClass} />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">National ID / CR12 / Business Permit Ref</label>
            <input type="text" required value={idDocumentRef} onChange={(e) => setIdDocumentRef(e.target.value)} placeholder="ID / CR12 / Business Permit No." className={inputClass} />
          </div>

          <div className="sm:col-span-2 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3">
            <div>
              <label className="block font-semibold text-slate-900 dark:text-white mb-1">
                Supporting Documents &amp; Photos (PDF / Image, max 5MB each)
              </label>
              <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                Attach ID/Business Permit/CR12/Brand authorization documents and storefront or product photos so admins can review your application.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-white hover:bg-slate-100 dark:bg-[#181818] dark:hover:bg-[#2A2A2A] rounded-[6px] cursor-pointer text-[12.5px] font-medium text-slate-900 dark:text-white">
                <Upload className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>{uploadingDoc ? 'Uploading Docs...' : 'Upload Supporting Documents'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => handleUploadDocs(e.target.files)}
                />
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-white hover:bg-slate-100 dark:bg-[#181818] dark:hover:bg-[#2A2A2A] rounded-[6px] cursor-pointer text-[12.5px] font-medium text-slate-900 dark:text-white">
                <ImageIcon className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>{uploadingPhoto ? 'Uploading Photos...' : 'Upload Supporting Photos'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleUploadPhotos(e.target.files)}
                />
              </label>
            </div>
            {(documentUrls.length > 0 || photoUrls.length > 0) && (
              <DocumentsGallery
                documentUrls={documentUrls}
                photoUrls={photoUrls}
                compact
                onRemoveDoc={(u) => setDocumentUrls((p) => p.filter((x) => x !== u))}
                onRemovePhoto={(u) => setPhotoUrls((p) => p.filter((x) => x !== u))}
              />
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Payout Method</label>
            <select value={payoutMethod} onChange={(e) => setPayoutMethod(e.target.value as 'mpesa' | 'bank')} className={inputClass}>
              <option value="mpesa">M-Pesa Till / Phone</option>
              <option value="bank">Bank Account (EFT / PesaLink)</option>
            </select>
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Payout Account (Masked/Ref)</label>
            <input type="text" required value={payoutAccountMasked} onChange={(e) => setPayoutAccountMasked(e.target.value)} placeholder="e.g. M-Pesa 0712***678" className={inputClass} />
          </div>
          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">Business Description</label>
            <textarea rows={3} required minLength={10} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe the retail products your business or brand sells..." className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]" />
          </div>
          <div className="sm:col-span-2 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-1.5 text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            <p className="font-bold text-slate-900 dark:text-white">
              adBay Commission ({settings.defaultCommissionRate}% / {(settings.defaultCommissionRate / 100).toFixed(2)}) &amp; Weekly {settings.settlementDay || 'Monday'} Settlement Policy
            </p>
            <ul className="list-disc pl-4 space-y-1 text-[12px]">
              <li>
                Default marketplace commission is <strong className="text-slate-900 dark:text-white">{settings.defaultCommissionRate}%</strong> ({(settings.defaultCommissionRate / 100).toFixed(2)}) applied to actual product selling prices after applicable discounts. Delivery charges are excluded from commission.
              </li>
              <li>
                Example: On a <strong className="text-slate-900 dark:text-white">KSh 10,000</strong> product order, adBay retains{' '}
                <strong className="text-slate-900 dark:text-white">
                  KSh {Math.round((10000 * settings.defaultCommissionRate) / 100).toLocaleString()}
                </strong>{' '}
                ({settings.defaultCommissionRate}%) and your net earnings are{' '}
                <strong className="text-[#15803D] dark:text-[#1DB954]">
                  KSh {(10000 - Math.round((10000 * settings.defaultCommissionRate) / 100)).toLocaleString()}
                </strong>.
              </li>
              <li>
                Weekly settlements run every <strong className="text-slate-900 dark:text-white">{settings.settlementDay || 'Monday'}</strong> for eligible completed orders. Disputed orders and open refund requests are withheld until resolved.
              </li>
            </ul>
          </div>
          {contactWarnings.length > 0 && (
            <div className="sm:col-span-2 p-3 bg-amber-50 dark:bg-[#F59E0B]/10 border border-amber-300 dark:border-[#F59E0B]/30 rounded-[6px] space-y-2 text-[12px] text-amber-900 dark:text-[#FDE68A]">
              <div className="flex items-start gap-2 font-semibold">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p>Similar or Registered Email / Phone Detected</p>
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
                <span>Confirm this business email and phone belong to me and continue application</span>
              </label>
            </div>
          )}
          <label className="sm:col-span-2 flex items-center gap-2 text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            <input type="checkbox" checked={agreedPolicy} onChange={(e) => setAgreedPolicy(e.target.checked)} className="accent-[#1DB954]" />
            <span>
              I agree to the adBay Marketplace Seller Terms, the {settings.defaultCommissionRate}% marketplace commission policy, weekly {settings.settlementDay || 'Monday'} settlement schedule, and B2C retail standards.
            </span>
          </label>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={submitting || (contactWarnings.length > 0 && !confirmedSimilarContact)}
              className="w-full py-2.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black font-bold rounded-[6px] flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Submitting Application...' : 'Submit Application for Approval'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
