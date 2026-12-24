import { useEffect, useState } from 'react';
import { Clock, Zap } from 'lucide-react';

const FLASH_ROUND_MS = 6 * 60 * 60 * 1000; // 6-hour limited-time flash sale rounds

export function getNextFlashSaleEndTime(now: number = Date.now()): number {
  const d = new Date(now);
  const currentHour = d.getHours();
  const nextBoundaryHour = (Math.floor(currentHour / 6) + 1) * 6;
  const end = new Date(d);
  end.setHours(nextBoundaryHour, 0, 0, 0);
  if (end.getTime() <= now) {
    return now + FLASH_ROUND_MS;
  }
  return end.getTime();
}

export function formatCountdownParts(msRemaining: number) {
  const clamped = Math.max(0, msRemaining);
  const totalSeconds = Math.floor(clamped / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return { hours, minutes, seconds, expired: clamped <= 0 };
}

interface FlashSaleCountdownProps {
  variant?: 'banner' | 'shelf' | 'compact';
  endTimeMs?: number;
  label?: string;
}

export function FlashSaleCountdown({
  variant = 'shelf',
  endTimeMs,
  label = 'Ends in',
}: FlashSaleCountdownProps) {
  const [targetMs, setTargetMs] = useState<number>(() => endTimeMs ?? getNextFlashSaleEndTime());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (endTimeMs !== undefined) {
      setTargetMs(endTimeMs);
    }
  }, [endTimeMs]);

  useEffect(() => {
    const id = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (endTimeMs === undefined && current >= targetMs) {
        setTargetMs(getNextFlashSaleEndTime(current));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [targetMs, endTimeMs]);

  const { hours, minutes, seconds } = formatCountdownParts(targetMs - nowMs);

  if (variant === 'banner') {
    return (
      <div
        role="timer"
        aria-live="off"
        className="rounded-[8px] bg-gradient-to-r from-[#DC2626] via-[#EA580C] to-[#C2410C] text-white px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-xs"
      >
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
            <Zap className="w-4 h-4 text-[#FEF08A] fill-[#FEF08A]" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] sm:text-[15px] font-extrabold leading-tight tracking-tight">
              Flash Sales — Limited Time Offer
            </p>
            <p className="text-[11px] text-white/90 font-medium leading-tight">
              Grab discounted deals before this round ends
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 shrink-0">
          <Clock className="w-3.5 h-3.5 text-[#FEF08A] shrink-0" />
          <span className="text-[11.5px] font-bold text-white/95 whitespace-nowrap">{label}</span>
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
        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] bg-[#DC2626] text-white text-[10.5px] font-extrabold tabular-nums whitespace-nowrap"
      >
        <Zap className="w-2.5 h-2.5 text-[#FEF08A] fill-[#FEF08A] shrink-0" />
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
      <span className="hidden sm:inline text-white/90">{label}</span>
      <span className="text-[#FEF08A] font-extrabold">
        {hours}h : {minutes}m : {seconds}s
      </span>
    </span>
  );
}
