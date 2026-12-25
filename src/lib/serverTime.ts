import { useEffect, useState } from 'react';
import { FLASH_SALE_TIMEZONE } from './flashSaleTime';

const RESYNC_INTERVAL_MS = 5 * 60 * 1000; // Re-sync server offset every 5 minutes

interface ServerTimeState {
  offsetMs: number;
  synced: boolean;
  lastSyncedAt: number;
}

const state: ServerTimeState = {
  offsetMs: 0,
  synced: false,
  lastSyncedAt: 0,
};

let inflightSync: Promise<number> | null = null;
const listeners = new Set<(offsetMs: number, synced: boolean) => void>();

function notifyListeners() {
  for (const cb of listeners) {
    cb(state.offsetMs, state.synced);
  }
}

/** Return the best-known authoritative UTC epoch ms synced against the server clock. */
export function getServerNowMs(): number {
  return Date.now() + state.offsetMs;
}

export function isServerTimeSynced(): boolean {
  return state.synced;
}

/**
 * Sync local clock offset against server time (`/api/time` with `/api/health` fallback).
 * Applies RTT midpoint correction to minimize latency drift.
 */
export async function syncServerTime(force = false): Promise<number> {
  if (!force && state.synced && Date.now() - state.lastSyncedAt < RESYNC_INTERVAL_MS) {
    return getServerNowMs();
  }
  if (inflightSync) return inflightSync;

  inflightSync = (async () => {
    const endpoints = ['/api/time', '/api/health'];
    for (const url of endpoints) {
      try {
        const startLocal = Date.now();
        const res = await fetch(url, { cache: 'no-store' });
        const endLocal = Date.now();
        if (!res.ok) continue;

        const rtt = Math.max(0, endLocal - startLocal);
        let serverMs: number | null = null;

        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('application/json')) {
          const data = (await res.json()) as { serverTimeMs?: number; timestamp?: number };
          if (typeof data.serverTimeMs === 'number' && Number.isFinite(data.serverTimeMs)) {
            serverMs = data.serverTimeMs;
          } else if (typeof data.timestamp === 'number' && Number.isFinite(data.timestamp)) {
            serverMs = data.timestamp;
          }
        }

        if (serverMs === null) {
          const dateHeader = res.headers.get('date');
          if (dateHeader) {
            const parsed = Date.parse(dateHeader);
            if (!Number.isNaN(parsed)) {
              serverMs = parsed;
            }
          }
        }

        if (serverMs !== null) {
          const midpointLocal = startLocal + rtt / 2;
          state.offsetMs = Math.round(serverMs - midpointLocal);
          state.synced = true;
          state.lastSyncedAt = endLocal;
          notifyListeners();
          return getServerNowMs();
        }
      } catch {
        // Try next endpoint quietly
      }
    }
    return getServerNowMs();
  })().finally(() => {
    inflightSync = null;
  });

  return inflightSync;
}

/**
 * React hook returning server-anchored UTC ms ticking every second,
 * suitable for passing directly into `getCurrentAndFutureSlots(nowMs)` (Africa/Nairobi).
 */
export function useServerNairobiTime(): {
  nowMs: number;
  synced: boolean;
  timezone: typeof FLASH_SALE_TIMEZONE;
} {
  const [tick, setTick] = useState(() => ({
    nowMs: getServerNowMs(),
    synced: state.synced,
  }));

  useEffect(() => {
    const onSync = () => {
      setTick({ nowMs: getServerNowMs(), synced: state.synced });
    };
    listeners.add(onSync);

    void syncServerTime();

    const intervalId = window.setInterval(() => {
      setTick({ nowMs: getServerNowMs(), synced: state.synced });
    }, 1000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncServerTime(true);
      }
    };
    const onFocus = () => {
      void syncServerTime(true);
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    return () => {
      listeners.delete(onSync);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  return {
    nowMs: tick.nowMs,
    synced: tick.synced,
    timezone: FLASH_SALE_TIMEZONE,
  };
}
