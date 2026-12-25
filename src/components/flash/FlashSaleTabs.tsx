import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatDurationCompact, type ScheduledFlashSlot } from '../../lib/flashSaleTime';

interface FlashSaleTabsProps {
  /** Strictly current + future slots from getCurrentAndFutureSlots().visibleSlots */
  slots: ScheduledFlashSlot[];
  selectedSlotKey: string;
  onSelectSlot: (slotKey: string) => void;
}

export function FlashSaleTabs({
  slots,
  selectedSlotKey,
  onSelectSlot,
}: FlashSaleTabsProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateScrollIndicators = useCallback(() => {
    const el = stripRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    updateScrollIndicators();
    window.addEventListener('resize', updateScrollIndicators);
    return () => window.removeEventListener('resize', updateScrollIndicators);
  }, [updateScrollIndicators, slots.length]);

  // Auto-scroll selected tab cleanly into view
  useEffect(() => {
    const btn = btnRefs.current[selectedSlotKey];
    if (btn) {
      btn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [selectedSlotKey]);

  const scrollBy = (delta: number) => {
    stripRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  if (slots.length === 0) return null;

  return (
    <div className="relative" role="tablist" aria-label="Flash sale time slots">
      {canScrollLeft && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-0 bottom-0 w-7 bg-gradient-to-r from-[#45EE22] to-transparent z-10 rounded-l-[8px]"
          />
          <button
            type="button"
            onClick={() => scrollBy(-140)}
            aria-label="Scroll earlier time slots"
            className="absolute left-0.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-white/90 text-slate-900 shadow flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
        </>
      )}

      <div
        ref={stripRef}
        onScroll={updateScrollIndicators}
        className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory px-1 py-1"
      >
        {slots.map((slot) => {
          const isActive = slot.key === selectedSlotKey;
          const isLive = slot.status === 'LIVE';
          const statusPillClass = isLive
            ? isActive
              ? 'bg-[#E53935] text-white'
              : 'bg-[#FFD600] text-slate-950'
            : isActive
              ? 'bg-[#00C853]/15 text-[#007E33]'
              : 'bg-white/25 text-white';

          return (
            <button
              key={slot.key}
              ref={(el) => {
                btnRefs.current[slot.key] = el;
              }}
              role="tab"
              aria-selected={isActive}
              type="button"
              onClick={() => onSelectSlot(slot.key)}
              className={`snap-center shrink-0 min-w-[92px] px-3 py-1.5 rounded-[10px] flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                isActive
                  ? 'bg-white text-slate-950 scale-105 shadow-md font-extrabold'
                  : 'bg-black/15 hover:bg-black/25 text-white font-semibold'
              }`}
            >
              {slot.isTomorrow && (
                <span
                  className={`text-[10px] font-bold leading-none uppercase tracking-wide ${
                    isActive ? 'text-[#007E33]' : 'text-[#FFD600]'
                  }`}
                >
                  Tomorrow
                </span>
              )}
              <span className="tabular-nums font-extrabold leading-tight text-[13px] whitespace-nowrap">
                {isLive ? `Live ${slot.shortLabel}` : slot.shortLabel}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold leading-none whitespace-nowrap inline-flex items-center gap-1 ${statusPillClass}`}
              >
                {isLive && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${isActive ? 'bg-white' : 'bg-[#E53935]'} animate-pulse`}
                    aria-hidden="true"
                  />
                )}
                <span>{isLive ? 'LIVE' : 'Coming Up'}</span>
              </span>
              {!isLive && (
                <span
                  className={`text-[10px] leading-none whitespace-nowrap tabular-nums ${
                    isActive ? 'text-slate-600 font-semibold' : 'text-white/90'
                  }`}
                >
                  in {formatDurationCompact(slot.remainingMs)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {canScrollRight && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute right-0 top-0 bottom-0 w-7 bg-gradient-to-l from-[#00C853] to-transparent z-10 rounded-r-[8px]"
          />
          <button
            type="button"
            onClick={() => scrollBy(140)}
            aria-label="Scroll later time slots"
            className="absolute right-0.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-white/90 text-slate-900 shadow flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}
    </div>
  );
}
