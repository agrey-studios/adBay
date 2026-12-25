import { useEffect, useRef } from 'react';
import { Clock, Zap } from 'lucide-react';
import {
  formatCountdownParts as formatNairobiCountdownParts,
  getCurrentAndFutureSlots,
  type ScheduledFlashSlot,
} from '../../lib/flashSaleTime';
import { useServerNairobiTime } from '../../lib/serverTime';

export function getNextFlashSaleEndTime(now: number = Date.now()): number {
  return getCurrentAndFutureSlots(now).nextBoundaryMs;
}

export function formatCountdownParts(msRemaining: number) {
  const parts = formatNairobiCountdownParts(msRemaining);
  return {
    hours: parts.hh,
    minutes: parts.mm,
    seconds: parts.ss,
    formatted: parts.formatted,
    expired: parts.expired,
  };
}

interface FlashSaleCountdownProps {
  variant?: 'page' | 'banner' | 'shelf' | 'compact';
  /** Optional explicit slot for the Flash Sales page countdown bar */
  slot?: ScheduledFlashSlot;
  /** Optional server-synced epoch ms (when controlled by parent) */
  nowMs?: number;
  /** Optional custom target ms override */
  endTimeMs?: number;
  /** Optional label override */
  label?: string;
  /** Fired once when the active slot countdown reaches 00:00:00 */
  onExpire?: (expiredSlot: ScheduledFlashSlot) => void;
}

export function FlashSaleCountdown({
  variant = 'shelf',
  slot,
  nowMs: controlledNowMs,
  endTimeMs,
  label,
  onExpire,
}: FlashSaleCountdownProps) {
  const serverClock = useServerNairobiTime();
  const effectiveNowMs = controlledNowMs ?? serverClock.nowMs;
  const schedule = getCurrentAndFutureSlots(effectiveNowMs);
  const activeSlot = slot ?? schedule.liveSlot ?? schedule.visibleSlots[0];
  const isLive = activeSlot?.status === 'LIVE';

  const targetMs =
    endTimeMs !== undefined
      ? endTimeMs
      : isLive
        ? activeSlot.endsAtMs
        : activeSlot?.startsAtMs ?? effectiveNowMs;

  const remainingMs = Math.max(0, targetMs - effectiveNowMs);
  const { hours, minutes, seconds, expired } = formatCountdownParts(remainingMs);
  const firedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!onExpire || !activeSlot || endTimeMs !== undefined) return;
    if (expired && firedKeyRef.current !== activeSlot.key) {
      firedKeyRef.current = activeSlot.key;
      onExpire(activeSlot);
    }
  }, [expired, activeSlot, onExpire, endTimeMs]);

  const effectiveLabel =
    label ??
    (isLive
      ? 'Ends in'
      : activeSlot?.isTomorrow
        ? 'Tomorrow 8:00 AM'
        : 'Starts in');

  // 'page' variant — full sticky urgency bar for FlashSalesPage
  if (variant === 'page' && activeSlot) {
    const boxColor = isLive
      ? 'bg-gradient-to-b from-orange-500 to-[#E53935] text-white'
      : 'bg-slate-900 dark:bg-white/15 text-[#FFD600]';
    const colonColor = isLive ? 'text-[#E53935]' : 'text-slate-700 dark:text-slate-300';

    return (
      <div className="bg-white dark:bg-[#181818] border-b border-slate-200 dark:border-white/10 px-2.5 sm:px-4 py-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                isLive ? 'bg-[#E53935] flash-live-dot' : 'bg-amber-500'
              }`}
              aria-hidden="true"
            />
            <span className="font-bold text-slate-800 dark:text-white whitespace-nowrap text-[13px]">
              {isLive ? 'Ends in' : 'Starts in'}
            </span>
            <div
              role="timer"
              aria-live="polite"
              className="flex items-center gap-1 tabular-nums"
            >
              <span className={`flash-countdown-digit px-1.5 py-1 rounded-[5px] shadow-xs ${boxColor}`}>
                {hours}
              </span>
              <span className={`font-extrabold ${colonColor}`}>:</span>
              <span className={`flash-countdown-digit px-1.5 py-1 rounded-[5px] shadow-xs ${boxColor}`}>
                {minutes}
              </span>
              <span className={`font-extrabold ${colonColor}`}>:</span>
              <span className={`flash-countdown-digit px-1.5 py-1 rounded-[5px] shadow-xs ${boxColor}`}>
                {seconds}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-semibold whitespace-nowrap text-[12px]">
            <Clock className="w-3.5 h-3.5 text-[#00A844] shrink-0" />
            <span>{activeSlot.timingLabel}</span>
            <span className="text-[11px] text-slate-400 dark:text-slate-500">EAT</span>
          </div>
        </div>

        {/* Live elapsed progress bar (0% for Coming Up) */}
        <div className="mt-1.5 h-1.5 w-full rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              isLive
                ? 'bg-gradient-to-r from-[#00C853] via-[#FFD600] to-[#E53935]'
                : 'bg-amber-400/50'
            }`}
            style={{ width: `${activeSlot.elapsedPercent}%` }}
          />
        </div>
      </div>
    );
  }

  if (variant === 'banner') {
    return (
      <div
        role="timer"
        aria-live="off"
        className={`rounded-[8px] px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs text-white ${
          isLive
            ? 'bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#C2410C]'
            : 'bg-gradient-to-r from-[#00C853] to-[#007E33]'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4 text-[#FEF08A] fill-[#FEF08A]" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] sm:text-[15px] font-extrabold leading-tight tracking-tight">
              {isLive
                ? `Flash Sales LIVE — ${activeSlot.rangeLabel}`
                : schedule.headerTitle}
            </p>
            <p className="text-[11px] text-white/90 font-medium leading-tight">
              {isLive
                ? 'Grab discounted deals before this 2-hour slot ends (EAT)'
                : 'Daily Flash Sales run 8:00 AM - 8:00 PM EAT'}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#FEF08A] shrink-0" />
          <span className="text-[11.5px] font-bold text-white/95 whitespace-nowrap">
            {effectiveLabel}
          </span>
          <div className="inline-flex items-center gap-1 tabular-nums font-extrabold text-[12px]">
            <span className="min-w-[26px] h-[24px] px-1 rounded-[5px] bg-black/35 border border-white/20 flex items-center justify-center">
              {hours}h
            </span>
            <span>:</span>
            <span className="min-w-[26px] h-[24px] px-1 rounded-[5px] bg-black/35 border border-white/20 flex items-center justify-center">
              {minutes}m
            </span>
            <span>:</span>
            <span className="min-w-[26px] h-[24px] px-1 rounded-[5px] bg-black/35 border border-white/20 flex items-center justify-center text-[#FEF08A]">
              {seconds}s
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'compact') {
    return (
      <span
        role="timer"
        aria-live="off"
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-white text-[10.5px] font-extrabold tabular-nums whitespace-nowrap ${
          isLive ? 'bg-[#DC2626]' : 'bg-slate-900'
        }`}
      >
        <Zap className="w-2.5 h-2.5 text-[#FEF08A] fill-[#FEF08A] shrink-0" />
        {!isLive && (
          <span>{activeSlot?.isTomorrow ? 'Tmrw 8 AM' : 'Starts 8 AM'}</span>
        )}
        <span>
          {hours}:{minutes}:{seconds}
        </span>
      </span>
    );
  }

  // 'shelf' variant — fits cleanly inside dark/colored shelf headers
  return (
    <span
      role="timer"
      aria-live="off"
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/30 border border-white/20 text-white text-[11px] font-bold tabular-nums whitespace-nowrap shrink-0"
    >
      <Zap className="w-3 h-3 text-[#FEF08A] fill-[#FEF08A] shrink-0" />
      <span className="hidden sm:inline text-white/90">{effectiveLabel}</span>
      <span className="text-[#FEF08A] font-extrabold">
        {hours}h : {minutes}m : {seconds}s
      </span>
    </span>
  );
}
