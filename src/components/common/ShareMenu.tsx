import React, { useEffect, useRef, useState } from 'react';
import { Check, Link2, Share2 } from 'lucide-react';
import { sanitizeSafeUrl } from '../../utils/security';

export interface ShareMenuProps {
  title: string;
  url?: string;
  label?: string;
  align?: 'left' | 'right';
  className?: string;
  buttonClassName?: string;
  iconClassName?: string;
  onCopySuccess?: (copiedUrl: string) => void;
  onCopyError?: () => void;
}

export function ShareMenu({
  title,
  url,
  label = 'Share',
  align = 'left',
  className = '',
  buttonClassName = '',
  iconClassName = '',
  onCopySuccess,
  onCopyError,
}: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const fallbackCurrentUrl = typeof window !== 'undefined' ? window.location.href : '';
  const resolvedUrl = sanitizeSafeUrl(url) || sanitizeSafeUrl(fallbackCurrentUrl) || '';
  const facebookShareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(resolvedUrl)}`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`${title} - ${resolvedUrl}`)}`;

  useEffect(() => {
    setOpen(false);
    setCopied(false);
  }, [resolvedUrl, title]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleCopyLink = async () => {
    const linkToCopy = resolvedUrl || (typeof window !== 'undefined' ? window.location.href : '');
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(linkToCopy);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = linkToCopy;
        textArea.setAttribute('readonly', '');
        textArea.style.position = 'fixed';
        textArea.style.opacity = '0';
        document.body.appendChild(textArea);
        textArea.select();
        const success = document.execCommand('copy');
        document.body.removeChild(textArea);
        if (!success) {
          throw new Error('Clipboard copy failed');
        }
      }
      setCopied(true);
      onCopySuccess?.(linkToCopy);
      setOpen(false);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onCopyError?.();
    }
  };

  return (
    <div ref={containerRef} className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={label || 'Share'}
        onClick={() => setOpen((prev) => !prev)}
        className={`inline-flex items-center justify-center gap-[8px] text-[12px] lg:text-[14px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
          open
            ? 'text-[#15803D] dark:text-[#4ADE80]'
            : 'text-slate-950 dark:text-white hover:text-[#15803D] dark:hover:text-[#4ADE80]'
        } ${buttonClassName}`}
      >
        <Share2 className={iconClassName || 'w-4 h-4 lg:w-[18px] lg:h-[18px]'} />
        {label ? <span>{label}</span> : null}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Share options"
          className={`absolute ${
            align === 'right' ? 'right-0' : 'left-0'
          } top-full mt-2 z-30 w-52 bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-white/10 rounded-[8px] shadow-lg p-1.5 space-y-0.5`}
        >
          <a
            role="menuitem"
            href={facebookShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-[6px] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#2A2A2A] transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="w-4 h-4 shrink-0 text-[#1877F2] fill-current"
            >
              <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
            </svg>
            <span>Share to Facebook</span>
          </a>

          <a
            role="menuitem"
            href={whatsappShareUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-[6px] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#2A2A2A] transition-colors"
          >
            <svg
              viewBox="0 0 24 24"
              aria-hidden="true"
              className="w-4 h-4 shrink-0 text-[#25D366] fill-current"
            >
              <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.47 0 .11 5.36.11 11.95c0 2.11.55 4.17 1.6 5.98L0 24l6.24-1.64a11.9 11.9 0 0 0 5.81 1.48h.01c6.59 0 11.95-5.36 11.95-11.95 0-3.19-1.24-6.19-3.49-8.41zM12.06 21.8h-.01a9.87 9.87 0 0 1-5.04-1.38l-.36-.22-3.7.97.99-3.61-.24-.37a9.86 9.86 0 0 1-1.52-5.24c0-5.46 4.44-9.9 9.9-9.9 2.64 0 5.12 1.03 6.99 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.85-9.91 9.85zm5.43-7.4c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.08-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.22 3.08c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35z" />
            </svg>
            <span>Share to WhatsApp</span>
          </a>

          <button
            type="button"
            role="menuitem"
            onClick={handleCopyLink}
            className="flex items-center gap-2.5 w-full px-2.5 py-2 rounded-[6px] text-[12.5px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#2A2A2A] transition-colors text-left"
          >
            {copied ? (
              <Check className="w-4 h-4 shrink-0 text-[#1DB954]" />
            ) : (
              <Link2 className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400" />
            )}
            <span>{copied ? 'Link copied' : 'Copy link'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
