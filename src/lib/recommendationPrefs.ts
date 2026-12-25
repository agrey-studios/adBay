const PREF_KEY_PREFIX = 'adbay_personalized_recs_v1:';
const STATS_ENDPOINT = '/api/recommendations/event';

export function getPersonalizedRecommendationsEnabled(userId?: string | null): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const key = `${PREF_KEY_PREFIX}${userId || 'guest'}`;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return true; // Default ON
    return raw !== 'false';
  } catch {
    return true;
  }
}

export function setPersonalizedRecommendationsEnabled(
  enabled: boolean,
  userId?: string | null
): void {
  if (typeof window === 'undefined') return;
  try {
    const key = `${PREF_KEY_PREFIX}${userId || 'guest'}`;
    window.localStorage.setItem(key, String(enabled));
    window.dispatchEvent(new CustomEvent('adbay:recs-pref-changed', { detail: { enabled } }));
  } catch {
    // Ignore storage errors
  }
}

/** Fire-and-forget anonymised recommendation event (no user ID, name, or PII sent). */
export function trackRecommendationEvent(
  section: 'fbt' | 'also_bought',
  event: 'impression' | 'click' | 'add_to_cart' | 'purchase',
  productId: string
): void {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return;
  if (!productId) return;
  try {
    void fetch(STATS_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ section, event, productId }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never disrupt storefront interactions
  }
}
