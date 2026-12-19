import { useState } from 'react';
import { ExternalLink, FileText, Image as ImageIcon, Trash2, X } from 'lucide-react';
import { sanitizeImageSrc, sanitizeSafeUrl } from '../../utils/security';

interface DocumentsGalleryProps {
  documentUrl?: string;
  documentUrls?: string[];
  photoUrl?: string;
  photoUrls?: string[];
  title?: string;
  compact?: boolean;
  onRemoveDoc?: (url: string) => void;
  onRemovePhoto?: (url: string) => void;
}

function isLikelyImageUrl(url: string): boolean {
  const clean = url.split('?')[0].toLowerCase();
  return (
    /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/.test(clean) ||
    clean.includes('/images/') ||
    clean.startsWith('data:image/')
  );
}

function fileNameFromUrl(url: string, fallback: string): string {
  try {
    const pathname = decodeURIComponent(url.split('?')[0]);
    const parts = pathname.split('/');
    const last = parts[parts.length - 1] || fallback;
    return last.length > 36 ? `${last.slice(0, 33)}...` : last;
  } catch {
    return fallback;
  }
}

export function DocumentsGallery({
  documentUrl,
  documentUrls,
  photoUrl,
  photoUrls,
  title,
  compact = false,
  onRemoveDoc,
  onRemovePhoto,
}: DocumentsGalleryProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const docs = Array.from(
    new Set(
      [documentUrl, ...(documentUrls || [])]
        .map((u) => sanitizeSafeUrl(u) || sanitizeImageSrc(u))
        .filter((u): u is string => Boolean(u))
    )
  );
  const photos = Array.from(
    new Set(
      [photoUrl, ...(photoUrls || [])]
        .map((u) => sanitizeImageSrc(u))
        .filter((u): u is string => Boolean(u))
    )
  );

  if (docs.length === 0 && photos.length === 0) {
    return (
      <p className="text-[12px] text-slate-500 dark:text-[#737373] italic">
        No supporting documents or photos uploaded yet.
      </p>
    );
  }

  return (
    <div className="space-y-2.5">
      {title && <p className="text-[12.5px] font-semibold text-slate-800 dark:text-white">{title}</p>}

      {photos.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1">
            <ImageIcon className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
            <span>Uploaded Photos ({photos.length})</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {photos.map((url, idx) => (
              <div
                key={`photo-${idx}-${url}`}
                className={`relative group rounded-[6px] overflow-hidden border border-slate-200 dark:border-white/10 bg-slate-100 dark:bg-[#242424] ${
                  compact ? 'w-20 h-20' : 'w-24 h-24 sm:w-28 sm:h-28'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setPreviewUrl(url)}
                  className="w-full h-full block focus:outline-none"
                  title="Preview photo"
                >
                  <img src={url} alt={`Uploaded supporting ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
                {sanitizeSafeUrl(url) && (
                  <a
                    href={sanitizeSafeUrl(url)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="absolute bottom-1 right-1 p-1 rounded bg-black/70 text-white opacity-90 hover:opacity-100"
                    title="Open in new tab"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {onRemovePhoto && (
                  <button
                    type="button"
                    onClick={() => onRemovePhoto(url)}
                    className="absolute top-1 right-1 p-1 rounded bg-red-600/90 text-white hover:bg-red-700"
                    title="Remove photo"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {docs.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-[#B3B3B3] flex items-center gap-1">
            <FileText className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
            <span>Supporting Documents ({docs.length})</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {docs.map((url, idx) => {
              const isImg = isLikelyImageUrl(url);
              const label = fileNameFromUrl(url, `Document ${idx + 1}`);
              return (
                <div
                  key={`doc-${idx}-${url}`}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-[12px]"
                >
                  {isImg ? (
                    <button
                      type="button"
                      onClick={() => setPreviewUrl(url)}
                      className="flex items-center gap-2 text-left text-slate-800 dark:text-white hover:text-[#15803D] dark:hover:text-[#1DB954]"
                    >
                      <img src={url} alt={label} className="w-7 h-7 rounded object-cover border border-slate-200 dark:border-white/10 shrink-0" />
                      <span className="max-w-[160px] truncate font-medium">{label}</span>
                    </button>
                  ) : sanitizeSafeUrl(url) ? (
                    <a
                      href={sanitizeSafeUrl(url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-1.5 text-[#15803D] dark:text-[#1DB954] hover:underline font-medium"
                    >
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="max-w-[160px] truncate">{label}</span>
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  ) : (
                    <span className="flex items-center gap-1.5 text-slate-600 dark:text-[#B3B3B3] font-medium">
                      <FileText className="w-3.5 h-3.5 shrink-0" />
                      <span className="max-w-[160px] truncate">{label}</span>
                    </span>
                  )}
                  {sanitizeSafeUrl(url) && (
                    <a
                      href={sanitizeSafeUrl(url)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-1 text-slate-500 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
                      title="Open document"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {onRemoveDoc && (
                    <button
                      type="button"
                      onClick={() => onRemoveDoc(url)}
                      className="p-1 text-red-500 hover:text-red-700"
                      title="Remove document"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {previewUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="relative max-w-3xl max-h-[85vh] bg-white dark:bg-[#181818] rounded-[8px] p-2 border border-slate-200 dark:border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 px-2 pb-2">
              {sanitizeSafeUrl(previewUrl) ? (
                <a
                  href={sanitizeSafeUrl(previewUrl)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[12px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open original file</span>
                </a>
              ) : (
                <span className="text-[12px] font-semibold text-slate-600 dark:text-[#B3B3B3]">Preview</span>
              )}
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-[#242424] text-slate-700 dark:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewUrl}
              alt="Document preview"
              className="max-h-[75vh] w-auto object-contain rounded-[4px]"
            />
          </div>
        </div>
      )}
    </div>
  );
}
