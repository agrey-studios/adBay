import { useId } from 'react';

export function getStarFillPercents(rating: number): number[] {
  const safe = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;
  return [0, 1, 2, 3, 4].map((index) => {
    const raw = Math.min(1, Math.max(0, safe - index));
    return Math.round(raw * 100);
  });
}

interface StarRatingProps {
  rating: number;
  size?: 'xs' | 'sm' | 'md';
  showScore?: boolean;
  className?: string;
  scoreClassName?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-3.5 h-3.5',
  sm: 'w-4 h-4',
  md: 'w-5 h-5',
};

const STAR_PATH =
  'M12 2.25l2.92 5.92 6.53.95-4.72 4.6 1.11 6.5L12 17.15l-5.84 3.07 1.11-6.5-4.72-4.6 6.53-.95L12 2.25z';

export function StarRating({
  rating,
  size = 'xs',
  showScore = false,
  className = '',
  scoreClassName = '',
}: StarRatingProps) {
  const uid = useId().replace(/:/g, '');
  const safeRating = Number.isFinite(rating) ? Math.min(5, Math.max(0, rating)) : 0;
  const fills = getStarFillPercents(safeRating);
  const iconClass = SIZE_CLASSES[size];

  return (
    <span
      className={`inline-flex items-center gap-1 ${className}`}
      aria-label={`${safeRating.toFixed(1)} out of 5 stars`}
    >
      <span className="inline-flex items-center gap-0.5 text-amber-500 dark:text-[#F59E0B]">
        {fills.map((pct, idx) => {
          const gradId = `star-${uid}-${idx}`;
          return (
            <svg
              key={idx}
              viewBox="0 0 24 24"
              className={`${iconClass} shrink-0`}
              aria-hidden="true"
            >
              <defs>
                <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset={`${pct}%`} stopColor="currentColor" />
                  <stop offset={`${pct}%`} stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d={STAR_PATH}
                className="text-slate-300 dark:text-[#525252]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              {pct > 0 && (
                <path
                  d={STAR_PATH}
                  fill={`url(#${gradId})`}
                  stroke="currentColor"
                  strokeWidth="1.2"
                  strokeLinejoin="round"
                />
              )}
            </svg>
          );
        })}
      </span>
      {showScore && (
        <span className={`font-semibold tabular-nums text-slate-900 dark:text-white ${scoreClassName}`}>
          {safeRating.toFixed(1)}
        </span>
      )}
    </span>
  );
}
