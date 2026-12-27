import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, FileText, Globe, HelpCircle, Plus, Trash2 } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { CmsPage, FaqItem, SiteContentConfig } from '../../types/marketplace';
import { slugify } from '../../utils/format';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import type { AdminAuditFn } from './UsersManagementTab';

const FAQ_CATEGORIES = [
  'Orders & Delivery',
  'Payments',
  'Returns & Refunds',
  'Partners & Selling',
  'Account',
];

interface WebsiteCmsTabProps {
  cmsPages: CmsPage[];
  faqs?: FaqItem[];
  siteContent: SiteContentConfig;
  actorUid: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function WebsiteCmsTab({
  cmsPages,
  faqs = [],
  siteContent,
  actorUid,
  canCreate,
  canEdit,
  canDelete,
  logAudit,
  showToast,
}: WebsiteCmsTabProps) {
  const { confirmAction } = useConfirmAction();
  // Global siteContent state
  const [announcementEnabled, setAnnouncementEnabled] = useState(siteContent.announcementEnabled);
  const [announcementText, setAnnouncementText] = useState(siteContent.announcementText);
  const [announcementLink, setAnnouncementLink] = useState(siteContent.announcementLink || '/deals');
  const [homepageHeadline, setHomepageHeadline] = useState(siteContent.homepageHeadline);
  const [homepageSubheadline, setHomepageSubheadline] = useState(siteContent.homepageSubheadline);
  const [contactEmail, setContactEmail] = useState(siteContent.contactEmail);
  const [contactPhone, setContactPhone] = useState(siteContent.contactPhone);
  const [whatsappNumber, setWhatsappNumber] = useState(siteContent.whatsappNumber || '');
  const [socialFacebook, setSocialFacebook] = useState(siteContent.socialFacebook || '');
  const [socialInstagram, setSocialInstagram] = useState(siteContent.socialInstagram || '');
  const [socialTwitter, setSocialTwitter] = useState(siteContent.socialTwitter || '');
  const [socialTiktok, setSocialTiktok] = useState(siteContent.socialTiktok || '');
  const [socialYoutube, setSocialYoutube] = useState(siteContent.socialYoutube || '');

  // CMS page editor
  const [cmsSearch, setCmsSearch] = useState('');
  const [cmsStatusFilter, setCmsStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [editingSlug, setEditingSlug] = useState<string>('');
  const [pageTitle, setPageTitle] = useState('');
  const [pageSlug, setPageSlug] = useState('');
  const [pageContent, setPageContent] = useState('');
  const [pageVersion, setPageVersion] = useState('');
  const [pageLastUpdatedDate, setPageLastUpdatedDate] = useState('');
  const [pageChangeSummary, setPageChangeSummary] = useState('');
  const [pagePublished, setPagePublished] = useState(true);

  // FAQs manager state
  const [faqSearch, setFaqSearch] = useState('');
  const [editingFaqId, setEditingFaqId] = useState<string>('');
  const [faqQuestion, setFaqQuestion] = useState('');
  const [faqAnswer, setFaqAnswer] = useState('');
  const [faqCategory, setFaqCategory] = useState<string>(FAQ_CATEGORIES[0]);
  const [faqSortOrder, setFaqSortOrder] = useState<string>('1');
  const [faqActive, setFaqActive] = useState(true);

  useEffect(() => {
    setAnnouncementEnabled(siteContent.announcementEnabled);
    setAnnouncementText(siteContent.announcementText);
    setAnnouncementLink(siteContent.announcementLink || '/deals');
    setHomepageHeadline(siteContent.homepageHeadline);
    setHomepageSubheadline(siteContent.homepageSubheadline);
    setContactEmail(siteContent.contactEmail);
    setContactPhone(siteContent.contactPhone);
    setWhatsappNumber(siteContent.whatsappNumber || '');
    setSocialFacebook(siteContent.socialFacebook || '');
    setSocialInstagram(siteContent.socialInstagram || '');
    setSocialTwitter(siteContent.socialTwitter || '');
    setSocialTiktok(siteContent.socialTiktok || '');
    setSocialYoutube(siteContent.socialYoutube || '');
  }, [siteContent]);

  const inputClass =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const nestedInputClass =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const handleSaveSiteContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    const ok = await confirmAction({
      title: 'Save Site Content?',
      message: 'Update homepage messaging, support contact info, WhatsApp, and social handles live on the storefront?',
      confirmLabel: 'Save Site Content',
    });
    if (!ok) return;
    try {
      await setDoc(
        doc(db, 'siteContent', 'global'),
        {
          announcementEnabled,
          announcementText: announcementText.trim().slice(0, 240),
          announcementLink: announcementLink.trim().slice(0, 200),
          homepageHeadline: homepageHeadline.trim().slice(0, 160),
          homepageSubheadline: homepageSubheadline.trim().slice(0, 320),
          contactEmail: contactEmail.trim().slice(0, 120),
          contactPhone: contactPhone.trim().slice(0, 40),
          whatsappNumber: whatsappNumber.trim().slice(0, 40),
          socialFacebook: socialFacebook.trim().slice(0, 240),
          socialInstagram: socialInstagram.trim().slice(0, 240),
          socialTwitter: socialTwitter.trim().slice(0, 240),
          socialTiktok: socialTiktok.trim().slice(0, 240),
          socialYoutube: socialYoutube.trim().slice(0, 240),
          seoDefaultTitle: siteContent.seoDefaultTitle,
          seoDefaultDescription: siteContent.seoDefaultDescription,
          seoKeywords: siteContent.seoKeywords || '',
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit('site_content_updated', 'siteContent', 'global', 'Updated global homepage messaging, contact info & social handles');
      showToast('Site content, contact info & social handles saved');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'siteContent/global');
    }
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = editingSlug || slugify(pageSlug || pageTitle);
    if (!id) return;
    if (editingSlug && !canEdit) {
      showToast('Permission denied', 'error');
      return;
    }
    if (!editingSlug && !canCreate) {
      showToast('Permission denied', 'error');
      return;
    }
    const ok = await confirmAction({
      title: editingSlug ? 'Update CMS Page?' : 'Create CMS Page?',
      message: `Save CMS page "/page/${id}" (${pagePublished ? 'Published' : 'Draft'})?`,
      confirmLabel: editingSlug ? 'Update Page' : 'Create Page',
    });
    if (!ok) return;
    try {
      const existing = cmsPages.find((p) => p.id === id);
      const nextVersion = pageVersion.trim() || existing?.version || `${new Date().toISOString().slice(0, 10)}-v1`;
      const nextDateLabel = pageLastUpdatedDate.trim() || new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      const cleanSummary = pageChangeSummary.trim().slice(0, 400);
      const nextHistory = [
        ...(Array.isArray(existing?.versionHistory) ? existing!.versionHistory! : []),
        ...(existing?.version
          ? [
              {
                version: existing.version,
                updatedAt: existing.lastUpdatedDate || nextDateLabel,
                updatedBy: existing.updatedBy || actorUid,
                ...(existing.changeSummary ? { changeSummary: existing.changeSummary } : {}),
              },
            ]
          : []),
      ].slice(-20);

      await setDoc(
        doc(db, 'cmsPages', id),
        {
          slug: id,
          title: pageTitle.trim(),
          content: pageContent.trim(),
          version: nextVersion,
          lastUpdatedDate: nextDateLabel,
          ...(cleanSummary ? { changeSummary: cleanSummary } : {}),
          versionHistory: nextHistory,
          published: pagePublished,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit(
        editingSlug ? 'cms_page_updated' : 'cms_page_created',
        'cmsPages',
        id,
        `Saved CMS page /page/${id} (v${nextVersion})${cleanSummary ? ` — ${cleanSummary}` : ''}`
      );
      setEditingSlug('');
      setPageTitle('');
      setPageSlug('');
      setPageContent('');
      setPageVersion('');
      setPageLastUpdatedDate('');
      setPageChangeSummary('');
      showToast(`Saved page /page/${id}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `cmsPages/${id}`);
    }
  };

  const resetFaqForm = () => {
    setEditingFaqId('');
    setFaqQuestion('');
    setFaqAnswer('');
    setFaqCategory(FAQ_CATEGORIES[0]);
    setFaqSortOrder(String(faqs.length + 1));
    setFaqActive(true);
  };

  const handleSaveFaq = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanQ = faqQuestion.trim().slice(0, 300);
    const cleanA = faqAnswer.trim().slice(0, 3000);
    const cleanCat = faqCategory.trim().slice(0, 80) || FAQ_CATEGORIES[0];
    const orderNum = Math.max(0, Math.min(10000, Math.round(Number(faqSortOrder) || 0)));

    if (cleanQ.length < 4 || cleanA.length < 4) {
      showToast('Question and answer must each be at least 4 characters', 'error');
      return;
    }
    if (editingFaqId && !canEdit) {
      showToast('Permission denied', 'error');
      return;
    }
    if (!editingFaqId && !canCreate) {
      showToast('Permission denied', 'error');
      return;
    }

    const ok = await confirmAction({
      title: editingFaqId ? 'Update FAQ?' : 'Add New FAQ?',
      message: `${editingFaqId ? 'Update' : 'Publish'} FAQ "${cleanQ}" (${faqActive ? 'Visible' : 'Hidden'})?`,
      confirmLabel: editingFaqId ? 'Update FAQ' : 'Add FAQ',
    });
    if (!ok) return;

    try {
      if (editingFaqId) {
        await updateDoc(doc(db, 'faqs', editingFaqId), {
          question: cleanQ,
          answer: cleanA,
          category: cleanCat,
          sortOrder: orderNum,
          active: faqActive,
          updatedAt: serverTimestamp(),
        });
        await logAudit('faq_updated', 'faqs', editingFaqId, `Updated FAQ: ${cleanQ}`);
        showToast('FAQ updated');
      } else {
        const ref = await addDoc(collection(db, 'faqs'), {
          question: cleanQ,
          answer: cleanA,
          category: cleanCat,
          sortOrder: orderNum,
          active: faqActive,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAudit('faq_created', 'faqs', ref.id, `Added FAQ: ${cleanQ}`);
        showToast('FAQ added to Help Center');
      }
      resetFaqForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, editingFaqId ? `faqs/${editingFaqId}` : 'faqs');
    }
  };

  const filteredFaqs = faqs
    .filter((item) => {
      const q = faqSearch.trim().toLowerCase();
      if (q && !`${item.question} ${item.answer} ${item.category}`.toLowerCase().includes(q)) return false;
      return true;
    })
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));

  return (
    <div className="space-y-4 text-[13px]">
      <form onSubmit={handleSaveSiteContent} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
          <span>Homepage Messaging, Contact &amp; Social Handles</span>
        </h2>
        <label className="flex items-center gap-2 text-slate-700 dark:text-[#B3B3B3]">
          <input type="checkbox" checked={announcementEnabled} onChange={(e) => setAnnouncementEnabled(e.target.checked)} className="accent-[#1DB954]" />
          <span>Show top promotional announcement bar</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Announcement Text</label>
            <input type="text" value={announcementText} onChange={(e) => setAnnouncementText(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Announcement Link</label>
            <input type="text" value={announcementLink} onChange={(e) => setAnnouncementLink(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Homepage Headline</label>
            <input type="text" value={homepageHeadline} onChange={(e) => setHomepageHeadline(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Homepage Subheadline</label>
            <input type="text" value={homepageSubheadline} onChange={(e) => setHomepageSubheadline(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Contact Email</label>
            <input type="email" value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Contact Phone</label>
            <input type="text" value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">WhatsApp Number</label>
            <input type="text" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="+254700123456" className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Facebook URL</label>
            <input type="text" value={socialFacebook} onChange={(e) => setSocialFacebook(e.target.value)} placeholder="https://facebook.com/adbaykenya" className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Instagram URL</label>
            <input type="text" value={socialInstagram} onChange={(e) => setSocialInstagram(e.target.value)} placeholder="https://instagram.com/adbaykenya" className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">X (Twitter) URL</label>
            <input type="text" value={socialTwitter} onChange={(e) => setSocialTwitter(e.target.value)} placeholder="https://x.com/adbaykenya" className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">TikTok URL</label>
            <input type="text" value={socialTiktok} onChange={(e) => setSocialTiktok(e.target.value)} placeholder="https://tiktok.com/@bonleekenya" className={inputClass} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">YouTube URL</label>
            <input type="text" value={socialYoutube} onChange={(e) => setSocialYoutube(e.target.value)} placeholder="https://youtube.com/@bonleekenya" className={inputClass} />
          </div>
        </div>
        {canEdit && (
          <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] cursor-pointer">
            Save Site Content
          </button>
        )}
      </form>

      {/* FAQs Manager */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span>FAQs Manager ({faqs.length})</span>
          </h3>
          <input
            type="text"
            value={faqSearch}
            onChange={(e) => setFaqSearch(e.target.value)}
            placeholder="Search FAQs..."
            className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] w-48"
          />
        </div>

        {(canCreate || (editingFaqId && canEdit)) && (
          <form onSubmit={handleSaveFaq} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">Question *</label>
                <input
                  type="text"
                  required
                  value={faqQuestion}
                  onChange={(e) => setFaqQuestion(e.target.value)}
                  placeholder="e.g. How long does delivery take outside Nairobi?"
                  className={nestedInputClass}
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">Category *</label>
                <select
                  value={faqCategory}
                  onChange={(e) => setFaqCategory(e.target.value)}
                  className={nestedInputClass}
                >
                  {FAQ_CATEGORIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-[#B3B3B3] mb-1">Answer *</label>
              <textarea
                rows={3}
                required
                value={faqAnswer}
                onChange={(e) => setFaqAnswer(e.target.value)}
                placeholder="Write a clear, helpful answer..."
                className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-slate-700 dark:text-[#B3B3B3]">
                  <input type="checkbox" checked={faqActive} onChange={(e) => setFaqActive(e.target.checked)} className="accent-[#1DB954]" />
                  <span>Active (Visible on /page/faqs)</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">Order:</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={faqSortOrder}
                    onChange={(e) => setFaqSortOrder(e.target.value)}
                    className="w-16 h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] tabular-nums"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                {editingFaqId && (
                  <button
                    type="button"
                    onClick={resetFaqForm}
                    className="px-3 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="submit"
                  className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{editingFaqId ? 'Update FAQ' : 'Add FAQ'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {filteredFaqs.length === 0 ? (
            <p className="py-4 text-[12.5px] text-slate-500 dark:text-[#A3A3A3]">
              No custom FAQs saved yet. Default marketplace FAQs appear on /page/faqs until you add your own above.
            </p>
          ) : (
            filteredFaqs.map((item) => (
              <div key={item.id} className="py-2.5 flex flex-wrap justify-between items-start gap-2">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#15803D] dark:text-[#1DB954]">
                      {item.category}
                    </span>
                    <span className="text-[11px] text-slate-400 tabular-nums">#{item.sortOrder}</span>
                    <span className={`text-[11px] font-semibold ${item.active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
                      {item.active ? 'Visible' : 'Hidden'}
                    </span>
                  </div>
                  <p className="font-semibold text-slate-900 dark:text-white">{item.question}</p>
                  <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3] line-clamp-2">{item.answer}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateDoc(doc(db, 'faqs', item.id), {
                              active: !item.active,
                              updatedAt: serverTimestamp(),
                            });
                            await logAudit('faq_toggled', 'faqs', item.id, `Set FAQ ${!item.active ? 'visible' : 'hidden'}`);
                            showToast(`FAQ ${!item.active ? 'published' : 'hidden'}`);
                          } catch (err) {
                            handleFirestoreError(err, OperationType.WRITE, `faqs/${item.id}`);
                          }
                        }}
                        className="p-1.5 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-[#D4D4D4] rounded-[6px] cursor-pointer"
                        aria-label={item.active ? 'Hide FAQ' : 'Show FAQ'}
                      >
                        {item.active ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFaqId(item.id);
                          setFaqQuestion(item.question);
                          setFaqAnswer(item.answer);
                          setFaqCategory(item.category);
                          setFaqSortOrder(String(item.sortOrder ?? 0));
                          setFaqActive(item.active);
                        }}
                        className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px] cursor-pointer"
                      >
                        Edit
                      </button>
                    </>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Delete FAQ?',
                          message: `Permanently delete FAQ "${item.question}"?`,
                          confirmLabel: 'Delete FAQ',
                          destructive: true,
                        });
                        if (!ok) return;
                        try {
                          await deleteDoc(doc(db, 'faqs', item.id));
                          await logAudit('faq_deleted', 'faqs', item.id, `Deleted FAQ: ${item.question}`);
                          showToast('FAQ deleted', 'info');
                        } catch (err) {
                          handleFirestoreError(err, OperationType.DELETE, `faqs/${item.id}`);
                        }
                      }}
                      className="p-1.5 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] cursor-pointer"
                      aria-label="Delete FAQ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* CMS Policy & Info Pages */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0" />
            <span>CMS Policy &amp; Info Pages ({cmsPages.length})</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={cmsSearch}
              onChange={(e) => setCmsSearch(e.target.value)}
              placeholder="Search title or slug..."
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] w-44"
            />
            <select
              value={cmsStatusFilter}
              onChange={(e) => setCmsStatusFilter(e.target.value as typeof cmsStatusFilter)}
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
            >
              <option value="all">All Pages</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
            </select>
          </div>
        </div>

        {(canCreate || (editingSlug && canEdit)) && (
          <form onSubmit={handleSavePage} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input type="text" required value={pageTitle} onChange={(e) => setPageTitle(e.target.value)} placeholder="Page Title (e.g. About Bonlee)" className={nestedInputClass} />
              <input
                type="text"
                disabled={Boolean(editingSlug)}
                value={editingSlug || pageSlug}
                onChange={(e) => setPageSlug(e.target.value)}
                placeholder="URL Slug (e.g. about-us)"
                className={nestedInputClass}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={pageVersion}
                onChange={(e) => setPageVersion(e.target.value)}
                placeholder="Policy Version (e.g. 2026-12-26-v1)"
                className={nestedInputClass}
              />
              <input
                type="text"
                value={pageLastUpdatedDate}
                onChange={(e) => setPageLastUpdatedDate(e.target.value)}
                placeholder="Last Updated Date (e.g. 26 December 2026)"
                className={nestedInputClass}
              />
            </div>
            <input
              type="text"
              value={pageChangeSummary}
              onChange={(e) => setPageChangeSummary(e.target.value)}
              placeholder="Internal change summary (admin only — never shown publicly)"
              className={nestedInputClass}
            />
            <textarea
              rows={5}
              required
              value={pageContent}
              onChange={(e) => setPageContent(e.target.value)}
              placeholder="Write page content..."
              className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-slate-700 dark:text-[#B3B3B3]">
                <input type="checkbox" checked={pagePublished} onChange={(e) => setPagePublished(e.target.checked)} className="accent-[#1DB954]" />
                <span>Published</span>
              </label>
              <div className="flex gap-2">
                {editingSlug && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSlug('');
                      setPageTitle('');
                      setPageSlug('');
                      setPageContent('');
                      setPageVersion('');
                      setPageLastUpdatedDate('');
                      setPageChangeSummary('');
                    }}
                    className="px-3 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px] cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button type="submit" className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] inline-flex items-center gap-1.5 cursor-pointer">
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>{editingSlug ? 'Update CMS Page' : 'Create CMS Page'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {cmsPages
            .filter((pg) => {
              if (cmsStatusFilter === 'published' && !pg.published) return false;
              if (cmsStatusFilter === 'draft' && pg.published) return false;
              const q = cmsSearch.trim().toLowerCase();
              if (q && !`${pg.title} ${pg.slug}`.toLowerCase().includes(q)) return false;
              return true;
            })
            .map((pg) => (
            <div key={pg.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {pg.title}{' '}
                  <span className="font-mono text-[11.5px] text-[#15803D] dark:text-[#1DB954]">/page/{pg.slug}</span>
                </p>
                <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                  Status: {pg.published ? 'Published' : 'Draft'}
                  {pg.version ? ` · Version ${pg.version}` : ''}
                  {pg.lastUpdatedDate ? ` · Last updated: ${pg.lastUpdatedDate}` : ''}
                  {pg.updatedBy ? ` · Updated by: ${pg.updatedBy}` : ''}
                  {pg.versionHistory?.length ? ` · History: ${pg.versionHistory.length}` : ''}
                </p>
                {pg.changeSummary && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300">
                    Internal note: {pg.changeSummary}
                  </p>
                )}
              </div>
              <div className="flex gap-1.5">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSlug(pg.id);
                      setPageTitle(pg.title);
                      setPageSlug(pg.slug);
                      setPageContent(pg.content);
                      setPageVersion(pg.version || '');
                      setPageLastUpdatedDate(pg.lastUpdatedDate || '');
                      setPageChangeSummary(pg.changeSummary || '');
                      setPagePublished(pg.published);
                    }}
                    className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px] cursor-pointer"
                  >
                    Edit
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Delete CMS Page?',
                        message: `Permanently delete "/page/${pg.slug}" (${pg.title})?`,
                        confirmLabel: 'Delete Page',
                        destructive: true,
                      });
                      if (!ok) return;
                      await deleteDoc(doc(db, 'cmsPages', pg.id));
                      await logAudit('cms_page_deleted', 'cmsPages', pg.id, `Deleted /page/${pg.slug}`, pg.title, 'deleted');
                      showToast('CMS page deleted', 'info');
                    }}
                    className="p-1.5 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] cursor-pointer"
                    aria-label="Delete page"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
