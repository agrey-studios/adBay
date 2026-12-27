import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { CmsPage, SiteContentConfig } from '../../types/marketplace';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import type { AdminAuditFn } from './UsersManagementTab';

interface SeoSettingsTabProps {
  siteContent: SiteContentConfig;
  cmsPages: CmsPage[];
  actorUid: string;
  canConfigure: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function SeoSettingsTab({
  siteContent,
  cmsPages,
  actorUid,
  canConfigure,
  logAudit,
  showToast,
}: SeoSettingsTabProps) {
  const { confirmAction } = useConfirmAction();
  const [seoTitle, setSeoTitle] = useState(siteContent.seoDefaultTitle);
  const [seoDesc, setSeoDesc] = useState(siteContent.seoDefaultDescription);
  const [seoKeywords, setSeoKeywords] = useState(siteContent.seoKeywords || '');
  const [pageSearch, setPageSearch] = useState('');
  const [pageMetaEdits, setPageMetaEdits] = useState<Record<string, { metaTitle: string; metaDescription: string }>>({});

  useEffect(() => {
    setSeoTitle(siteContent.seoDefaultTitle);
    setSeoDesc(siteContent.seoDefaultDescription);
    setSeoKeywords(siteContent.seoKeywords || '');
  }, [siteContent]);

  const inputClass =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const nestedInputClass =
    'w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const handleSaveGlobalSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfigure) return;
    const ok = await confirmAction({
      title: 'Save Global SEO Settings?',
      message: 'Update default OpenGraph & meta tags across the storefront?',
      confirmLabel: 'Save SEO Settings',
    });
    if (!ok) return;
    try {
      await setDoc(
        doc(db, 'siteContent', 'global'),
        {
          seoDefaultTitle: seoTitle.trim(),
          seoDefaultDescription: seoDesc.trim(),
          seoKeywords: seoKeywords.trim(),
          updatedBy: actorUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      await logAudit('seo_settings_updated', 'siteContent', 'global', `Updated global SEO defaults`);
      showToast('Global SEO configuration saved');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'siteContent/global');
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      <form onSubmit={handleSaveGlobalSeo} className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Search className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Global SEO &amp; OpenGraph Defaults</span>
        </h2>
        <div>
          <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Default Meta Title</label>
          <input type="text" required value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} className={inputClass} />
        </div>
        <div>
          <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Default Meta Description</label>
          <textarea rows={2} required value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]" />
        </div>
        <div>
          <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Keywords (comma-separated)</label>
          <input type="text" value={seoKeywords} onChange={(e) => setSeoKeywords(e.target.value)} className={inputClass} />
        </div>
        {canConfigure && (
          <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
            Save SEO Settings
          </button>
        )}
      </form>

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">Per-Page Meta Tags (CMS Pages)</h3>
          <input
            type="text"
            value={pageSearch}
            onChange={(e) => setPageSearch(e.target.value)}
            placeholder="Filter page title or slug..."
            className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] w-48"
          />
        </div>
        <div className="space-y-3">
          {cmsPages
            .filter((pg) => !pageSearch.trim() || `${pg.title} ${pg.slug}`.toLowerCase().includes(pageSearch.trim().toLowerCase()))
            .map((pg) => {
            const draft = pageMetaEdits[pg.id] || {
              metaTitle: pg.metaTitle || `${pg.title} | Bonlee`,
              metaDescription: pg.metaDescription || '',
            };
            return (
              <div key={pg.id} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3 space-y-2">
                <p className="font-semibold text-slate-900 dark:text-white">
                  {pg.title} <span className="text-[11.5px] font-mono text-[#15803D] dark:text-[#1DB954]">/page/{pg.slug}</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={draft.metaTitle}
                    onChange={(e) =>
                      setPageMetaEdits((p) => ({
                        ...p,
                        [pg.id]: { ...draft, metaTitle: e.target.value },
                      }))
                    }
                    placeholder="Meta title"
                    className={nestedInputClass}
                  />
                  <input
                    type="text"
                    value={draft.metaDescription}
                    onChange={(e) =>
                      setPageMetaEdits((p) => ({
                        ...p,
                        [pg.id]: { ...draft, metaDescription: e.target.value },
                      }))
                    }
                    placeholder="Meta description"
                    className={nestedInputClass}
                  />
                </div>
                {canConfigure && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Save Page SEO Meta?',
                        message: `Update SEO title and description for "/page/${pg.slug}"?`,
                        confirmLabel: 'Save Meta',
                      });
                      if (!ok) return;
                      await setDoc(
                        doc(db, 'cmsPages', pg.id),
                        {
                          metaTitle: draft.metaTitle.trim(),
                          metaDescription: draft.metaDescription.trim(),
                          updatedAt: serverTimestamp(),
                        },
                        { merge: true }
                      );
                      await logAudit('cms_seo_updated', 'cmsPages', pg.id, `Updated SEO meta for /page/${pg.slug}`);
                      showToast(`Updated SEO meta for ${pg.title}`);
                    }}
                    className="px-3 py-1 bg-[#1DB954] text-black font-bold rounded-[6px] text-[12px]"
                  >
                    Save Meta
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
