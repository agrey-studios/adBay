import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, ShieldCheck, Upload } from 'lucide-react';
import { collection, doc, getDoc, getDocs, limit, query, where } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, uploadMarketplaceFile } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';
import { DocumentsGallery } from '../components/common/DocumentsGallery';
import { SellStatusPanel } from '../components/sell/SellStatusPanel';
import { submitPartnerApplication } from '../services/logisticsService';
import { KENYA_COUNTIES, KENYA_COUNTY_TOWNS } from '../data/kenyaLocations';
import {
  isShopHandleTaken,
  isValidKenyaPhone,
  normalizeKenyaPhone,
  resolveSellPageStatus,
  type SellPageStatusResult,
} from '../lib/sellApplicationStatus';
import type { PartnerApplication } from '../types/logistics';
import type { Seller, Store, UserProfile } from '../types/marketplace';

export function SellOnboardingPage() {
  const {
    authReady,
    user,
    userProfile,
    categories,
    stores,
    isAdmin,
    hasLogisticsPortalAccess,
    courierProfile,
    myCourierProfile,
    settings,
    showToast,
  } = useMarketplace();

  const [checkingStatus, setCheckingStatus] = useState(true);
  const [statusResult, setStatusResult] = useState<SellPageStatusResult>({
    state: 'guest',
    sellerStatus: 'none',
    appliedDate: '',
  });
  const [showReapplyForm, setShowReapplyForm] = useState(false);

  // Application form fields (only rendered for new_user or rejected -> Edit and Re-apply)
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [phone, setPhone] = useState('+254');
  const [whatsapp, setWhatsapp] = useState('+254');
  const [county, setCounty] = useState('Nairobi');
  const [town, setTown] = useState(KENYA_COUNTY_TOWNS.Nairobi?.[0] || 'CBD / City Centre');
  const [locationDetail, setLocationDetail] = useState('');
  const [idDocumentRef, setIdDocumentRef] = useState('');
  const [description, setDescription] = useState('');
  const [documentUrls, setDocumentUrls] = useState<string[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [acceptedSellerTerms, setAcceptedSellerTerms] = useState(false);
  const [acceptedSellerFees, setAcceptedSellerFees] = useState(false);
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);
  const SELLER_POLICY_VERSION = '2026-12-26-v1';
  const allPoliciesAccepted = acceptedSellerTerms && acceptedSellerFees && acceptedPolicies;
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const loadBackendStatus = useCallback(async () => {
    if (!authReady) return;
    if (!user) {
      setStatusResult({ state: 'guest', sellerStatus: 'none', appliedDate: '' });
      setCheckingStatus(false);
      return;
    }

    setCheckingStatus(true);
    try {
      const [sellerSnap, userSnap, appsSnap] = await Promise.all([
        getDoc(doc(db, 'sellers', user.uid)).catch(() => null),
        getDoc(doc(db, 'users', user.uid)).catch(() => null),
        getDocs(
          query(
            collection(db, 'partner_applications'),
            where('applicantUid', '==', user.uid),
            limit(10)
          )
        ).catch(() => null),
      ]);

      const sellerDoc = sellerSnap?.exists()
        ? ({ id: sellerSnap.id, ...(sellerSnap.data() as Omit<Seller, 'id'>) } as Seller)
        : null;
      const freshUserProfile = userSnap?.exists()
        ? ({ uid: userSnap.id, ...(userSnap.data() as Omit<UserProfile, 'uid'>) } as UserProfile)
        : userProfile;
      const applications = appsSnap
        ? appsSnap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<PartnerApplication, 'id'>),
          }))
        : [];

      const storeDoc: Store | null =
        stores.find(
          (s) =>
            s.ownerId === user.uid ||
            s.id === user.uid ||
            (sellerDoc?.id && (s.id === sellerDoc.id || s.ownerId === sellerDoc.id))
        ) || null;

      const resolved = resolveSellPageStatus({
        isAuthenticated: true,
        userProfile: freshUserProfile,
        sellerDoc,
        storeDoc,
        applications,
        isAdmin,
        hasLogisticsPortalAccess,
        hasCourierAccess: Boolean(courierProfile || myCourierProfile),
      });
      setStatusResult(resolved);

      if (resolved.state === 'rejected' && resolved.prefill) {
        const pf = resolved.prefill;
        setFullName(pf.fullName || user.displayName || '');
        setShopName(pf.storeName || '');
        setCategoryId(pf.category || '');
        setPhone(pf.phone ? normalizeKenyaPhone(pf.phone) : '+254');
        setWhatsapp(pf.whatsapp ? normalizeKenyaPhone(pf.whatsapp) : pf.phone ? normalizeKenyaPhone(pf.phone) : '+254');
        const nextCounty = KENYA_COUNTIES.includes(pf.county) ? pf.county : 'Nairobi';
        setCounty(nextCounty);
        const towns = KENYA_COUNTY_TOWNS[nextCounty] || [nextCounty];
        setTown(towns.includes(pf.town) ? pf.town : towns[0] || nextCounty);
        setLocationDetail(pf.location || '');
        setIdDocumentRef(pf.idDocumentRef || '');
        setDescription(pf.description || '');
        setDocumentUrls(pf.documentUrls || []);
      } else if (resolved.state === 'new_user') {
        setFullName((prev) => prev || freshUserProfile?.displayName || user.displayName || '');
        const defaultPhone = freshUserProfile?.phone ? normalizeKenyaPhone(freshUserProfile.phone) : '+254';
        setPhone((prev) => (prev === '+254' || !prev ? defaultPhone : prev));
        setWhatsapp((prev) => (prev === '+254' || !prev ? defaultPhone : prev));
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `sellers/${user.uid}`);
    } finally {
      setCheckingStatus(false);
    }
  }, [authReady, user, userProfile, stores, isAdmin, hasLogisticsPortalAccess, courierProfile, myCourierProfile]);

  useEffect(() => {
    void loadBackendStatus();
  }, [loadBackendStatus]);

  const handleCountyChange = (nextCounty: string) => {
    setCounty(nextCounty);
    const nextTowns = KENYA_COUNTY_TOWNS[nextCounty] || [nextCounty];
    setTown(nextTowns[0] || nextCounty);
  };

  const handleUploadDocs = async (files: FileList | null) => {
    if (!files || files.length === 0 || !user) return;
    setUploadingDoc(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files).slice(0, 6)) {
        const url = await uploadMarketplaceFile(`partner-applications/${user.uid}`, file);
        uploaded.push(url);
      }
      setDocumentUrls((prev) => Array.from(new Set([...prev, ...uploaded])).slice(0, 10));
      showToast(`Uploaded ${uploaded.length} document(s)`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Document upload failed', 'error');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || submittingRef.current || submitting) return;
    setFormError('');

    const cleanShopName = shopName.trim();
    const cleanFullName = fullName.trim() || userProfile?.displayName || user.displayName || 'Applicant';
    const cleanPhone = normalizeKenyaPhone(phone);
    const cleanWhatsapp = normalizeKenyaPhone(whatsapp || phone);
    const cleanLocation = locationDetail.trim() || `${town}, ${county}`;
    const cleanIdRef = idDocumentRef.trim();
    const cleanDesc = description.trim();

    if (cleanShopName.length < 2) {
      setFormError('Please enter your shop name.');
      return;
    }
    if (isShopHandleTaken(cleanShopName, stores, user.uid)) {
      setFormError('A shop with this name or @handle already exists on Bonlee. Please choose a unique shop name.');
      return;
    }
    if (!isValidKenyaPhone(cleanPhone)) {
      setFormError('Enter a valid Kenyan phone number in +254 format (e.g. +254712345678).');
      return;
    }
    if (!isValidKenyaPhone(cleanWhatsapp)) {
      setFormError('Enter a valid WhatsApp number in +254 format (e.g. +254712345678).');
      return;
    }
    if (cleanIdRef.length < 4) {
      setFormError('Please enter your National ID, CR12, or Business Permit number.');
      return;
    }
    if (!allPoliciesAccepted) {
      setFormError('Please read and accept Seller Terms, Seller Fees, and all Bonlee marketplace policies before submitting.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      // Backend duplicate guard right before writing (prevents double-tab / refresh duplicates)
      const existingApps = await getDocs(
        query(
          collection(db, 'partner_applications'),
          where('applicantUid', '==', user.uid),
          limit(10)
        )
      );
      const hasPending = existingApps.docs.some((d) => {
        const st = (d.data() as { status?: string }).status;
        return st === 'pending' || st === 'under_review';
      });
      if (hasPending) {
        setShowReapplyForm(false);
        await loadBackendStatus();
        showToast('You already have an application under review.', 'info');
        return;
      }

      const selectedCategoryName =
        categories.find((c) => c.id === categoryId)?.name || categoryId || 'General Retail';

      const res = await submitPartnerApplication({
        applicantUid: user.uid,
        applicantEmail: user.email || '',
        applicantName: cleanFullName,
        category: 'seller',
        orgType: 'seller_individual',
        businessName: cleanShopName,
        phone: cleanPhone,
        county,
        town,
        address: cleanLocation,
        description:
          `${cleanDesc || `Category: ${selectedCategoryName}. WhatsApp: ${cleanWhatsapp}. ID/Business Ref: ${cleanIdRef}.`}\n[Policy Acceptance: version=${SELLER_POLICY_VERSION} | uid=${user.uid} | acceptedAt=${new Date().toISOString()} | SellerTerms+SellerFees(6%+6%)+ProhibitedItems=ACCEPTED]`,
        registrationNumber: cleanIdRef,
        nationalIdLast4: cleanIdRef.replace(/\D/g, '').slice(-4) || undefined,
        documentUrls,
      });

      setShowReapplyForm(false);
      setStatusResult({
        state: 'pending_approval',
        sellerStatus: 'pending',
        appliedDate: new Date().toLocaleDateString('en-KE', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }),
        applicationId: res.applicationId,
        shopName: cleanShopName,
      });
      showToast('Application submitted — awaiting admin approval');
    } catch {
      setFormError('Could not submit your application right now. Please try again.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const inputClass =
    'w-full h-10 px-3 border border-slate-200 dark:border-white/10 rounded-[8px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#00C853]';

  const shouldShowForm =
    !checkingStatus &&
    (statusResult.state === 'new_user' || (statusResult.state === 'rejected' && showReapplyForm));

  return (
    <div className="w-full max-w-[1200px] mx-auto px-2 sm:px-4 py-4 sm:py-8">
      <SeoHead
        title="Sell on Bonlee | Bonlee"
        description="Apply to sell on Bonlee and reach shoppers across Kenya with M-Pesa protected checkout."
      />

      {!authReady || checkingStatus ? (
        <div className="max-w-xl mx-auto bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[12px] p-10 text-center space-y-2">
          <Loader2 className="w-7 h-7 animate-spin text-[#00C853] mx-auto" />
          <p className="text-[13px] font-medium text-slate-600 dark:text-[#B3B3B3]">
            Checking your account status...
          </p>
        </div>
      ) : !shouldShowForm ? (
        <SellStatusPanel
          status={statusResult}
          onEditReapply={() => setShowReapplyForm(true)}
        />
      ) : (
        <div className="max-w-2xl mx-auto bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[12px] p-5 sm:p-7 space-y-5 shadow-xs dark:shadow-none">
          <div className="border-b border-slate-200 dark:border-white/10 pb-3">
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white">
              Sell on Bonlee
            </h1>
            <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3] mt-1">
              {statusResult.state === 'rejected'
                ? 'Update your details below and re-submit your application for approval.'
                : 'Submit your shop details below. Once approved, you can list products and start selling across Kenya.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[13px]">
            <div>
              <label htmlFor="sell-shop-name" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Shop Name *
              </label>
              <input
                id="sell-shop-name"
                type="text"
                required
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g. RiftTech Electronics"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="sell-category" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Category *
              </label>
              <select
                id="sell-category"
                required
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className={inputClass}
              >
                <option value="">Select primary category...</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
                <option value="other">Other</option>
              </select>
            </div>

            <div>
              <label htmlFor="sell-full-name" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Owner / Contact Name *
              </label>
              <input
                id="sell-full-name"
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full legal name"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="sell-id-ref" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                ID / Business Permit / CR12 *
              </label>
              <input
                id="sell-id-ref"
                type="text"
                required
                value={idDocumentRef}
                onChange={(e) => setIdDocumentRef(e.target.value)}
                placeholder="e.g. National ID or Business Permit No."
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="sell-phone" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Phone (+254) *
              </label>
              <input
                id="sell-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                onBlur={() => {
                  if (phone.trim()) setPhone(normalizeKenyaPhone(phone));
                }}
                placeholder="+254712345678"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="sell-whatsapp" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                WhatsApp (+254) *
              </label>
              <input
                id="sell-whatsapp"
                type="tel"
                required
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                onBlur={() => {
                  if (whatsapp.trim()) setWhatsapp(normalizeKenyaPhone(whatsapp));
                }}
                placeholder="+254712345678"
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="sell-county" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                County *
              </label>
              <select
                id="sell-county"
                value={county}
                onChange={(e) => handleCountyChange(e.target.value)}
                className={inputClass}
              >
                {KENYA_COUNTIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sell-town" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Town *
              </label>
              <select
                id="sell-town"
                value={town}
                onChange={(e) => setTown(e.target.value)}
                className={inputClass}
              >
                {(KENYA_COUNTY_TOWNS[county] || [county]).map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sell-location" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Shop / Street Location *
              </label>
              <input
                id="sell-location"
                type="text"
                required
                value={locationDetail}
                onChange={(e) => setLocationDetail(e.target.value)}
                placeholder="e.g. Luthuli Avenue, Building Name, Shop 4B"
                className={inputClass}
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="sell-description" className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Business Details (Optional)
              </label>
              <textarea
                id="sell-description"
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell buyers what products you sell..."
                className="w-full p-3 border border-slate-200 dark:border-white/10 rounded-[8px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#00C853]"
              />
            </div>

            <div className="sm:col-span-2 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2.5">
              <p className="text-[12px] font-semibold text-slate-900 dark:text-white">
                Supporting Documents (Optional — ID, Business Permit, or CR12)
              </p>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-200 dark:border-white/15 bg-white hover:bg-slate-100 dark:bg-[#181818] rounded-[6px] cursor-pointer text-[12px] font-semibold text-slate-900 dark:text-white">
                <Upload className="w-3.5 h-3.5 text-[#15803D] dark:text-[#4ADE80]" />
                <span>{uploadingDoc ? 'Uploading...' : 'Attach Documents'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,application/pdf"
                  disabled={uploadingDoc}
                  className="hidden"
                  onChange={(e) => void handleUploadDocs(e.target.files)}
                />
              </label>
              {documentUrls.length > 0 && (
                <DocumentsGallery
                  documentUrls={documentUrls}
                  photoUrls={[]}
                  compact
                  onRemoveDoc={(u) => setDocumentUrls((p) => p.filter((x) => x !== u))}
                />
              )}
            </div>

            <div className="sm:col-span-2 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2.5 text-[12px]">
              <p className="font-bold text-slate-900 dark:text-white">
                Step 3: Review &amp; Accept Seller Terms and Policies (Version {SELLER_POLICY_VERSION})
              </p>
              <div className="max-h-36 overflow-y-auto rounded-[6px] border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] p-3 space-y-2 text-[11.5px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed">
                <p>
                  <strong className="text-slate-900 dark:text-white">Seller Terms &amp; Fees:</strong>{' '}
                  Bonlee charges <strong>6% product commission + 6% shipping/delivery commission</strong> on completed orders only. Bonlee calculates delivery zone fees at checkout; sellers do not set delivery prices. There is no auto-complete order period — payouts release only after the buyer marks the order Complete (or Bonlee Support manually resolves a dispute).
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">Prohibited Items &amp; Compliance:</strong>{' '}
                  Counterfeit, stolen, illegal, or prohibited listings are strictly banned. You must fulfil orders honestly, honour warranties, handle returns/disputes fairly, and respect buyer privacy under the Kenya Data Protection Act, 2019.
                </p>
                <p>
                  <strong className="text-slate-900 dark:text-white">Changes to Terms and Policies:</strong>{' '}
                  Bonlee may revise Terms and Policies at any time without prior warning or notice. Please review them regularly; sellers may be asked to re-accept materially updated seller policies.
                </p>
                <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 font-semibold text-[#15803D] dark:text-[#4ADE80]">
                  <a href="/seller-terms" target="_blank" rel="noopener noreferrer" className="underline">Seller Terms</a>
                  <a href="/seller-fees" target="_blank" rel="noopener noreferrer" className="underline">Seller Fees (6% + 6%)</a>
                  <a href="/prohibited-items" target="_blank" rel="noopener noreferrer" className="underline">Prohibited Items</a>
                  <a href="/delivery" target="_blank" rel="noopener noreferrer" className="underline">Delivery</a>
                  <a href="/returns" target="_blank" rel="noopener noreferrer" className="underline">Returns</a>
                  <a href="/dispute-resolution" target="_blank" rel="noopener noreferrer" className="underline">Disputes</a>
                  <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">Privacy</a>
                  <a href="/warranty" target="_blank" rel="noopener noreferrer" className="underline">Warranty</a>
                  <a href="/complaints" target="_blank" rel="noopener noreferrer" className="underline">Complaints</a>
                </div>
              </div>

              <div className="space-y-1.5 pt-1">
                <label className="flex items-start gap-2 text-slate-700 dark:text-[#D4D4D4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedSellerTerms}
                    onChange={(e) => setAcceptedSellerTerms(e.target.checked)}
                    className="mt-0.5 accent-[#00C853]"
                  />
                  <span>I have read and accept Seller Terms</span>
                </label>
                <label className="flex items-start gap-2 text-slate-700 dark:text-[#D4D4D4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedSellerFees}
                    onChange={(e) => setAcceptedSellerFees(e.target.checked)}
                    className="mt-0.5 accent-[#00C853]"
                  />
                  <span>I accept Seller Fees ({settings.defaultCommissionRate}% product + 6% shipping commission on completed orders)</span>
                </label>
                <label className="flex items-start gap-2 text-slate-700 dark:text-[#D4D4D4] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedPolicies}
                    onChange={(e) => setAcceptedPolicies(e.target.checked)}
                    className="mt-0.5 accent-[#00C853]"
                  />
                  <span>I accept Prohibited Items and marketplace policies</span>
                </label>
              </div>
            </div>

            {formError && (
              <p className="sm:col-span-2 text-[12px] font-semibold text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-[8px] px-3 py-2">
                {formError}
              </p>
            )}

            <div className="sm:col-span-2 flex flex-wrap gap-2">
              {statusResult.state === 'rejected' && showReapplyForm && (
                <button
                  type="button"
                  onClick={() => setShowReapplyForm(false)}
                  className="px-4 h-11 rounded-full border border-slate-300 dark:border-white/20 text-slate-800 dark:text-white text-[13px] font-bold cursor-pointer"
                >
                  Back
                </button>
              )}
              <button
                type="submit"
                disabled={submitting || uploadingDoc || !allPoliciesAccepted}
                className="flex-1 h-11 bg-[#00C853] hover:bg-[#00B248] disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-full flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Submitting...' : 'Submit for Approval'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
