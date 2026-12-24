interface KenyaFlagIconProps {
  className?: string;
  title?: string;
}

export function KenyaFlagIcon({ className = 'w-4 h-4', title = 'Kenya' }: KenyaFlagIconProps) {
  return (
    <span
      title={title}
      aria-label={title}
      className={`inline-flex items-center justify-center align-middle rounded-full overflow-hidden shrink-0 ring-1 ring-black/15 dark:ring-white/20 ${className}`}
    >
      <svg viewBox="0 0 24 24" preserveAspectRatio="xMidYMid slice" className="w-full h-full block" role="img" aria-hidden="true">
        <rect x="0" y="0" width="24" height="7" fill="#0F172A" />
        <rect x="0" y="7" width="24" height="1.5" fill="#FFFFFF" />
        <rect x="0" y="8.5" width="24" height="7" fill="#BB0000" />
        <rect x="0" y="15.5" width="24" height="1.5" fill="#FFFFFF" />
        <rect x="0" y="17" width="24" height="7" fill="#006600" />
        {/* Crossed spears */}
        <line x1="7.5" y1="18.5" x2="16.5" y2="5.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="16.5" y1="18.5" x2="7.5" y2="5.5" stroke="#FFFFFF" strokeWidth="1.2" strokeLinecap="round" />
        {/* Maasai shield center */}
        <ellipse cx="12" cy="12" rx="2.6" ry="4.6" fill="#BB0000" stroke="#FFFFFF" strokeWidth="0.7" />
        <path d="M12 7.8 C10.4 9.5 10.4 14.5 12 16.2 C13.6 14.5 13.6 9.5 12 7.8 Z" fill="#0F172A" />
        <ellipse cx="12" cy="12" rx="0.65" ry="1.8" fill="#FFFFFF" />
      </svg>
    </span>
  );
}
