import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText } from 'lucide-react';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';

export function CmsPageView() {
  const { slug } = useParams<{ slug: string }>();
  const { cmsPages, siteContent } = useMarketplace();
  const page = cmsPages.find((p) => p.slug === slug);

  if (!page) {
    return (
      <div className="px-4 sm:px-6 py-12 max-w-3xl mx-auto">
        <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-8 text-center space-y-3 shadow-xs dark:shadow-none">
          <h1 className="text-[20px] font-bold text-slate-900 dark:text-white">Page Not Found</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            This informational page may have been unpublished or moved.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1DB954] text-black text-[13px] font-bold rounded-full hover:bg-[#1ed760]"
          >
            Back to adBay Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 sm:px-6 py-6 max-w-4xl mx-auto space-y-5">
      <SeoHead
        title={page.metaTitle || `${page.title} | adBay`}
        description={page.metaDescription || siteContent.seoDefaultDescription}
        canonicalPath={`/page/${page.slug}`}
      />

      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Marketplace</span>
      </Link>

      <article className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[10px] p-6 sm:p-8 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex items-center gap-2.5 text-[#15803D] dark:text-[#1DB954]">
          <FileText className="w-5 h-5" />
          <span className="text-[11.5px] font-bold uppercase tracking-wider">adBay Information</span>
        </div>
        <h1 className="text-[22px] sm:text-[24px] font-extrabold text-slate-900 dark:text-white">{page.title}</h1>
        <div className="text-[13.5px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed whitespace-pre-line">
          {page.content}
        </div>
        <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-[12px] text-slate-500 dark:text-[#B3B3B3]">
          <span>Contact: {siteContent.contactEmail} · {siteContent.contactPhone}</span>
          <Link to="/account?tab=support" className="text-[#15803D] dark:text-[#1DB954] font-bold hover:underline">
            Open Live Support Ticket →
          </Link>
        </div>
      </article>
    </div>
  );
}
