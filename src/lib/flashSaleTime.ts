export const FLASH_SALE_TIMEZONE = 'Africa/Nairobi';
export const EAT_OFFSET_HOURS = 3;
export const EAT_OFFSET_MS = EAT_OFFSET_HOURS * 3600_000;

export const FLASH_SALE_SLOTS = [
  '08:00-10:00',
  '10:00-12:00',
  '12:00-14:00',
  '14:00-16:00',
  '16:00-18:00',
  '18:00-20:00',
] as const;

export type FlashSaleSlot = (typeof FLASH_SALE_SLOTS)[number];
export type FlashSlotStatus = 'LIVE' | 'COMING UP';
export type FlashSaleSchedulePhase = 'before_sale' | 'live' | 'after_sale';

export interface FlashSlotDefinition {
  slot: FlashSaleSlot;
  startHour: number;
  endHour: number;
  /** Compact 12-hour tab label e.g. "2-4pm" */
  shortLabel: string;
  /** 12-hour start label e.g. "2:00 PM" */
  startTimeLabel: string;
  /** 12-hour end label e.g. "4:00 PM" */
  endTimeLabel: string;
  /** Full 12-hour range label e.g. "2:00 PM - 4:00 PM" */
  rangeLabel: string;
}

export interface ScheduledFlashSlot extends FlashSlotDefinition {
  /** Unique instance key combining Nairobi date + slot, e.g. "2026-12-24_14:00-16:00" */
  key: string;
  /** Nairobi wall-clock date YYYY-MM-DD */
  slotDate: string;
  /** Status is strictly LIVE or COMING UP; past slots are never returned */
  status: FlashSlotStatus;
  /** True when the slot belongs to tomorrow's schedule (after 8:00 PM EAT) */
  isTomorrow: boolean;
  /** UTC epoch milliseconds for slot start */
  startsAtMs: number;
  /** UTC epoch milliseconds for slot end */
  endsAtMs: number;
  /** Date object for slot start */
  startsAt: Date;
  /** Date object for slot end */
  endsAt: Date;
  /** Milliseconds remaining until end (if LIVE) or start (if COMING UP) */
  remainingMs: number;
  /** Elapsed percentage 0..100 (0 for COMING UP) */
  elapsedPercent: number;
  /** Human-readable display label e.g. "Today 8:00 AM", "Tomorrow 8:00 AM", or "2-4pm" */
  dayLabel: string;
  /** Label shown in header/summary e.g. "Ends at 4:00 PM" or "Starts Tomorrow 8:00 AM" */
  timingLabel: string;
  /** Human-readable countdown hint e.g. "starts in 1h 30m" or "ends in 1m" */
  startsInLabel: string;
}

export interface FlashSaleScheduleSnapshot {
  /** Current UTC epoch milliseconds used to compute the schedule */
  nowMs: number;
  /** Nairobi date YYYY-MM-DD for `nowMs` */
  nairobiDateKey: string;
  /** Current Nairobi clock parts */
  nairobiParts: NairobiDateParts;
  /** Current daily schedule phase in Africa/Nairobi */
  phase: FlashSaleSchedulePhase;
  /** True if a slot is actively LIVE right now */
  isSaleLive: boolean;
  /** Dynamic header copy for the Flash Sales page */
  headerTitle: string;
  /** Active live slot if between 8:00 AM and 8:00 PM EAT, otherwise null */
  liveSlot: ScheduledFlashSlot | null;
  /** Future slots only (today's remaining slots, or tomorrow's 8-10am after 8:00 PM) */
  upcomingSlots: ScheduledFlashSlot[];
  /** Ordered tabs to display: [liveSlot, ...upcomingSlots] or upcomingSlots only */
  visibleSlots: ScheduledFlashSlot[];
  /** Next transition UTC ms (end of liveSlot or start of first upcomingSlot) */
  nextBoundaryMs: number;
}

export interface NairobiDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number; // 0..23
  minute: number; // 0..59
  second: number; // 0..59
  dateKey: string; // YYYY-MM-DD
}

const SLOT_START_END: Record<FlashSaleSlot, { startHour: number; endHour: number }> = {
  '08:00-10:00': { startHour: 8, endHour: 10 },
  '10:00-12:00': { startHour: 10, endHour: 12 },
  '12:00-14:00': { startHour: 12, endHour: 14 },
  '14:00-16:00': { startHour: 14, endHour: 16 },
  '16:00-18:00': { startHour: 16, endHour: 18 },
  '18:00-20:00': { startHour: 18, endHour: 20 },
};

/** Format 24-hour clock into strict 12-hour UI text (e.g. 8 -> "8:00 AM", 14 -> "2:00 PM"). */
export function format12HourTime(hour24: number, minute = 0): string {
  const normalizedHour = ((hour24 % 24) + 24) % 24;
  const period = normalizedHour >= 12 ? 'PM' : 'AM';
  const hour12 = normalizedHour % 12 === 0 ? 12 : normalizedHour % 12;
  return `${hour12}:${String(minute).padStart(2, '0')} ${period}`;
}

/** Format compact 12-hour range (e.g. "8-10am", "10am-12pm", "2-4pm"). */
export function formatShortSlotRange(startHour: number, endHour: number): string {
  const startPeriod = startHour >= 12 ? 'pm' : 'am';
  const endPeriod = endHour >= 12 ? 'pm' : 'am';
  const s12 = startHour % 12 === 0 ? 12 : startHour % 12;
  const e12 = endHour % 12 === 0 ? 12 : endHour % 12;
  if (startPeriod === endPeriod) {
    return `${s12}-${e12}${endPeriod}`;
  }
  return `${s12}${startPeriod}-${e12}${endPeriod}`;
}

export const SLOT_DEFINITIONS: Record<FlashSaleSlot, FlashSlotDefinition> = FLASH_SALE_SLOTS.reduce(
  (acc, slot) => {
    const { startHour, endHour } = SLOT_START_END[slot];
    const startTimeLabel = format12HourTime(startHour);
    const endTimeLabel = format12HourTime(endHour);
    acc[slot] = {
      slot,
      startHour,
      endHour,
      shortLabel: formatShortSlotRange(startHour, endHour),
      startTimeLabel,
      endTimeLabel,
      rangeLabel: `${startTimeLabel} - ${endTimeLabel}`,
    };
    return acc;
  },
  {} as Record<FlashSaleSlot, FlashSlotDefinition>
);

const nairobiFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: FLASH_SALE_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Extract Nairobi (Africa/Nairobi, UTC+3) wall-clock date/time parts regardless of device timezone. */
export function getNairobiParts(now: Date | number): NairobiDateParts {
  const ms = typeof now === 'number' ? now : now.getTime();
  const parts = nairobiFormatter.formatToParts(new Date(ms));
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);

  const year = read('year');
  const month = read('month');
  const day = read('day');
  const hour = read('hour') % 24;
  const minute = read('minute');
  const second = read('second');
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  return { year, month, day, hour, minute, second, dateKey };
}

/** Convert a Nairobi wall-clock date/time to UTC epoch milliseconds. */
export function nairobiDateTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute = 0,
  second = 0
): number {
  return Date.UTC(year, month - 1, day, hour, minute, second, 0) - EAT_OFFSET_MS;
}

/** Shift a YYYY-MM-DD Nairobi date string by whole days. */
export function addDaysToDateKey(dateKey: string, days: number): {
  year: number;
  month: number;
  day: number;
  dateKey: string;
} {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0, 0));
  const year = dt.getUTCFullYear();
  const month = dt.getUTCMonth() + 1;
  const day = dt.getUTCDate();
  return {
    year,
    month,
    day,
    dateKey: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  };
}

/** Build a Nairobi UTC timestamp helper useful for tests and admin scheduling. */
export function makeNairobiDate(dateKey: string, hour: number, minute = 0, second = 0): Date {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(nairobiDateTimeToUtcMs(year, month, day, hour, minute, second));
}

export function formatDurationCompact(msRemaining: number): string {
  const totalSeconds = Math.max(0, Math.floor(msRemaining / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  if (minutes > 0) {
    return `${minutes}m`;
  }
  return `${seconds}s`;
}

export function formatCountdownParts(remainingMs: number): {
  hh: string;
  mm: string;
  ss: string;
  formatted: string;
  totalSeconds: number;
  expired: boolean;
} {
  const clamped = Math.max(0, remainingMs);
  const totalSeconds = Math.floor(clamped / 1000);
  const hh = String(Math.floor(totalSeconds / 3600)).padStart(2, '0');
  const mm = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
  const ss = String(totalSeconds % 60).padStart(2, '0');
  return {
    hh,
    mm,
    ss,
    formatted: `${hh}:${mm}:${ss}`,
    totalSeconds,
    expired: clamped <= 0,
  };
}

function buildScheduledSlot(
  slot: FlashSaleSlot,
  slotDate: string,
  year: number,
  month: number,
  day: number,
  nowMs: number,
  isTomorrow: boolean
): ScheduledFlashSlot {
  const def = SLOT_DEFINITIONS[slot];
  const startsAtMs = nairobiDateTimeToUtcMs(year, month, day, def.startHour, 0, 0);
  const endsAtMs = nairobiDateTimeToUtcMs(year, month, day, def.endHour, 0, 0);
  const status: FlashSlotStatus = nowMs >= startsAtMs && nowMs < endsAtMs ? 'LIVE' : 'COMING UP';
  const durationMs = Math.max(1, endsAtMs - startsAtMs);
  const remainingMs =
    status === 'LIVE' ? Math.max(0, endsAtMs - nowMs) : Math.max(0, startsAtMs - nowMs);
  const elapsedMs = status === 'LIVE' ? Math.max(0, nowMs - startsAtMs) : 0;
  const elapsedPercent = Math.min(100, Math.max(0, (elapsedMs / durationMs) * 100));

  const dayPrefix = isTomorrow ? 'Tomorrow' : 'Today';
  const dayLabel = isTomorrow ? `Tomorrow ${def.startTimeLabel}` : `Today ${def.startTimeLabel}`;
  const timingLabel =
    status === 'LIVE'
      ? `Ends at ${def.endTimeLabel}`
      : `Starts ${dayPrefix} ${def.startTimeLabel}`;
  const startsInLabel =
    status === 'LIVE'
      ? `ends in ${formatDurationCompact(remainingMs)}`
      : `starts in ${formatDurationCompact(remainingMs)}`;

  return {
    ...def,
    key: `${slotDate}_${slot}`,
    slotDate,
    status,
    isTomorrow,
    startsAtMs,
    endsAtMs,
    startsAt: new Date(startsAtMs),
    endsAt: new Date(endsAtMs),
    remainingMs,
    elapsedPercent,
    dayLabel,
    timingLabel,
    startsInLabel,
  };
}

/**
 * Single source of truth for Bonlee Flash Sales schedule in Africa/Nairobi (EAT, UTC+3).
 * Fixed daily schedule: 8:00 AM - 8:00 PM in six 2-hour slots.
 * Strictly returns ONLY the current LIVE slot (if any) and future COMING UP slots.
 * Past slots are never returned.
 */
export function getCurrentAndFutureSlots(nowNairobi: Date | number): FlashSaleScheduleSnapshot {
  const nowMs = typeof nowNairobi === 'number' ? nowNairobi : nowNairobi.getTime();
  const nairobiParts = getNairobiParts(nowMs);
  const { year, month, day, hour, dateKey: nairobiDateKey } = nairobiParts;

  // Before 8:00 AM EAT: No Live slot; show all 6 slots for today as Coming Up
  if (hour < 8) {
    const upcomingSlots = FLASH_SALE_SLOTS.map((slot) =>
      buildScheduledSlot(slot, nairobiDateKey, year, month, day, nowMs, false)
    );
    return {
      nowMs,
      nairobiDateKey,
      nairobiParts,
      phase: 'before_sale',
      isSaleLive: false,
      headerTitle: 'Flash Sale Starts 8:00 AM',
      liveSlot: null,
      upcomingSlots,
      visibleSlots: upcomingSlots,
      nextBoundaryMs: upcomingSlots[0].startsAtMs,
    };
  }

  // At or after 8:00 PM EAT: No Live slot; show Tomorrow 8:00 AM - 10:00 AM only
  if (hour >= 20) {
    const tomorrow = addDaysToDateKey(nairobiDateKey, 1);
    const tomorrowFirst = buildScheduledSlot(
      '08:00-10:00',
      tomorrow.dateKey,
      tomorrow.year,
      tomorrow.month,
      tomorrow.day,
      nowMs,
      true
    );
    return {
      nowMs,
      nairobiDateKey,
      nairobiParts,
      phase: 'after_sale',
      isSaleLive: false,
      headerTitle: 'Next Flash Sale Tomorrow 8:00 AM',
      liveSlot: null,
      upcomingSlots: [tomorrowFirst],
      visibleSlots: [tomorrowFirst],
      nextBoundaryMs: tomorrowFirst.startsAtMs,
    };
  }

  // During sale (08:00 <= hour < 20:00 EAT): live slot + strictly future slots today
  const visibleSlots: ScheduledFlashSlot[] = [];
  let liveSlot: ScheduledFlashSlot | null = null;
  const upcomingSlots: ScheduledFlashSlot[] = [];

  for (const slot of FLASH_SALE_SLOTS) {
    const def = SLOT_DEFINITIONS[slot];
    // Strictly hide any slot whose end time has already passed
    if (hour >= def.endHour) continue;

    const scheduled = buildScheduledSlot(slot, nairobiDateKey, year, month, day, nowMs, false);
    if (scheduled.status === 'LIVE') {
      liveSlot = scheduled;
    } else {
      upcomingSlots.push(scheduled);
    }
    visibleSlots.push(scheduled);
  }

  return {
    nowMs,
    nairobiDateKey,
    nairobiParts,
    phase: 'live',
    isSaleLive: Boolean(liveSlot),
    headerTitle: 'Flash Sales',
    liveSlot,
    upcomingSlots,
    visibleSlots,
    nextBoundaryMs: liveSlot ? liveSlot.endsAtMs : upcomingSlots[0]?.startsAtMs ?? nowMs,
  };
}

/**
 * Checks whether a Firestore flash sale document belongs strictly to the requested
 * Nairobi slotDate + slotTime and has NOT already ended.
 * Past slot products must never carry over automatically.
 */
export function isFlashItemValidForSlot(
  item: { slotDate?: string; slotTime: string; endsAt: Date; active?: boolean },
  targetSlot: ScheduledFlashSlot,
  serverNowMs: number
): boolean {
  if (item.active === false) return false;
  if (item.slotTime !== targetSlot.slot) return false;
  if (item.endsAt.getTime() <= serverNowMs) return false;
  // Require explicit date match when slotDate is present; otherwise verify startsAt falls in this slot window
  if (item.slotDate) {
    return item.slotDate === targetSlot.slotDate;
  }
  return item.endsAt.getTime() === targetSlot.endsAtMs;
}
