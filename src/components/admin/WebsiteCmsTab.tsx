import React, { useEffect, useState } from 'react';
import { FileText, Globe, Plus, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { CmsPage, SiteContentConfig } from '../../types/marketplace';
import { slugify } from '../../utils/format';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import type { AdminAuditFn } from './UsersManagementTab';

interface WebsiteCmsTabProps {
  cmsPages: CmsPage[];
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

  // CMS page editor
  const [cmsSearch, setCmsSearch] = useState('');
  const [cmsStatusFilter, setCmsStatusFilter] = useState<'all' | 'published' | 'draft'>('all');
  const [editingSlug, setEditingSlug] = useState<string>('');
  const [pageTitle, setPageTitle] = useState('');
  const [pageSlug, setPageSlug] = useState('');
  const [pageContent, setPageContent] = useState('');
  const [pagePublished, setPagePublished] = useState(true);

  useEffect(() => {
    setAnnouncementEnabled(siteContent.announcementEnabled);
    setAnnouncementText(siteContent.announcementText);
    setAnnouncementLink(siteContent.announcementLink || '/deals');
    setHomepageHeadline(siteContent.homepageHeadline);
    setHomepageSubheadline(siteContent.homepageSubheadline);
    setContactEmail(siteContent.contactEmail);
    setContactPhone(siteContent.contactPhone);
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
      message: 'Update homepage messaging, announcement bar, and support contact info live on the storefront?',
      confirmLabel: 'Save Site Content',
    });
    if (!ok) return;
    try {
      await setDoc(
        doc(db, 'siteContent', 'global'),
        {
          announcementEnabled,
          announcementText: announcementText.trim(),
          announcementLink: announcementLink.trim(),
          homepageHeadline: homepageHeadline.trim(),
          homepageSubheadline: homepageSubheadline.trim(),
          contactEmail: contactEmail.trim(),
          contactPhone: contactPhone.trim(),
          seoDefaultTitle: siteContent.seoDefaultTitle,
          seoDefaultDescription: siteContent.seoDefaultDescription,
          seoKeywords: siteContent.seoKeywords || '',
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit('site_content_updated', 'siteContent', 'global', 'Updated global homepage headline & announcement banner');
      showToast('Site content & announcement saved');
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
      await setDoc(
        doc(db, 'cmsPages', id),
        {
          slug: id,
          title: pageTitle.trim(),
          content: pageContent.trim(),
          published: pagePublished,
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit(editingSlug ? 'cms_page_updated' : 'cms_page_created', 'cmsPages', id, `Saved CMS page /page/${id}`);
      setEditingSlug('');
      setPageTitle('');
      setPageSlug('');
      setPageContent('');
      showToast(`Saved page /page/${id}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `cmsPages/${id}`);
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      <form onSubmit={handleSaveSiteContent} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Globe className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Homepage Messaging &amp; Announcement Bar</span>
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
        </div>
        {canEdit && (
          <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
            Save Site Content
          </button>
        )}
      </form>

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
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
              <input type="text" required value={pageTitle} onChange={(e) => setPageTitle(e.target.value)} placeholder="Page Title (e.g. About adBay)" className={nestedInputClass} />
              <input
                type="text"
                disabled={Boolean(editingSlug)}
                value={editingSlug || pageSlug}
                onChange={(e) => setPageSlug(e.target.value)}
                placeholder="URL Slug (e.g. about-us)"
                className={nestedInputClass}
              />
            </div>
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
                    }}
                    className="px-3 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px]"
                  >
                    Cancel
                  </button>
                )}
                <button type="submit" className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" />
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
                </p>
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
                      setPagePublished(pg.published);
                    }}
                    className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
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
                    className="p-1.5 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px]"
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
