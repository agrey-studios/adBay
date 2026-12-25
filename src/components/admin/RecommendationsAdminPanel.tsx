import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Ban, Pin, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { collection, getDocs, limit, query } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import type { Product } from '../../types/marketplace';
import {
  DEFAULT_RECOMMENDATION_CONFIG,
  type OrderCoPurchaseInput,
  type RecommendationAdminConfig,
  type RecommendationStats,
} from '../../lib/recommendations';

interface RecommendationsAdminPanelProps {
  products: Product[];
  canEdit: boolean;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

const EMPTY_STATS: RecommendationStats = {
  fbt: { impressions: 0, clicks: 0, addToCart: 0, purchases: 0 },
  also_bought: { impressions: 0, clicks: 0, addToCart: 0, purchases: 0 },
  cacheUpdatedAtMs: 0,
  cachedProductsCount: 0,
};

export function RecommendationsAdminPanel({
  products,
  canEdit,
  showToast,
}: RecommendationsAdminPanelProps) {
  const [config, setConfig] = useState<RecommendationAdminConfig>(DEFAULT_RECOMMENDATION_CONFIG);
  const [stats, setStats] = useState<RecommendationStats>(EMPTY_STATS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshingCache, setRefreshingCache] = useState(false);

  const [sourceProductId, setSourceProductId] = useState('');
  const [targetProductId, setTargetProductId] = useState('');
  const [catKey, setCatKey] = useState('');
  const [catTargets, setCatTargets] = useState('');

  const authHeaders = useCallback(async () => {
    const token = await auth.currentUser?.getIdToken();
    return {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [cfgRes, statsRes] = await Promise.all([
        fetch('/api/recommendations/config'),
        fetch('/api/recommendations/admin/stats', { headers: await authHeaders() }),
      ]);
      if (cfgRes.ok) {
        const cfgJson = await cfgRes.json();
        if (cfgJson?.config) setConfig(cfgJson.config);
      }
      if (statsRes.ok) {
        const statsJson = await statsRes.json();
        if (statsJson?.stats) setStats(statsJson.stats);
      }
    } catch {
      // Keep default state gracefully
    } finally {
      setLoading(false);
    }
  }, [authHeaders]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const saveConfig = async (next: RecommendationAdminConfig, message: string) => {
    if (!canEdit) return;
    setSaving(true);
    try {
      const res = await fetch('/api/recommendations/config', {
        method: 'PUT',
        headers: await authHeaders(),
        body: JSON.stringify(next),
      });
      if (!res.ok) throw new Error('Could not save recommendation settings.');
      const json = await res.json();
      setConfig(json.config || next);
      showToast(message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshCache = async () => {
    if (!canEdit || refreshingCache) return;
    setRefreshingCache(true);
    try {
      // Anonymised extraction: product IDs per order only (never buyer names/phones/emails)
      const snap = await getDocs(query(collection(db, 'orders'), limit(400)));
      const orders: OrderCoPurchaseInput[] = snap.docs.map((d) => {
        const raw = d.data() as { items?: Array<{ productId?: string }> };
        return {
          orderId: d.id,
          items: Array.isArray(raw.items)
            ? raw.items.filter((i) => i?.productId).map((i) => ({ productId: String(i.productId) }))
            : [],
        };
      });
      const res = await fetch('/api/recommendations/refresh', {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({ orders }),
      });
      if (!res.ok) throw new Error('Failed to refresh recommendation cache.');
      const json = await res.json();
      setStats((prev) => ({
        ...prev,
        cacheUpdatedAtMs: json.cacheUpdatedAtMs || Date.now(),
        cachedProductsCount: json.cachedProductsCount || 0,
      }));
      showToast(`Rebuilt cache for ${json.cachedProductsCount || 0} products`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cache refresh failed', 'error');
    } finally {
      setRefreshingCache(false);
    }
  };

  const uniqueCategories = Array.from(new Set(products.map((p) => p.categoryId).filter(Boolean))).sort();
  const productName = (id: string) => products.find((p) => p.id === id)?.name || id;

  const handleAddPair = (mode: 'pin' | 'block') => {
    if (!sourceProductId || !targetProductId || sourceProductId === targetProductId) {
      showToast('Select two different products.', 'error');
      return;
    }
    const field = mode === 'pin' ? 'pinnedPairs' : 'blockedPairs';
    const existing = config[field];
    if (
      existing.some(
        (p) => p.sourceProductId === sourceProductId && p.targetProductId === targetProductId
      )
    ) {
      return;
    }
    const next: RecommendationAdminConfig = {
      ...config,
      [field]: [...existing, { sourceProductId, targetProductId }],
    };
    void saveConfig(next, mode === 'pin' ? 'Pair pinned' : 'Pair blocked');
  };

  const handleToggleCategory = (categoryId: string) => {
    const disabled = new Set(config.disabledCategories);
    if (disabled.has(categoryId)) disabled.delete(categoryId);
    else disabled.add(categoryId);
    void saveConfig(
      { ...config, disabledCategories: Array.from(disabled) },
      disabled.has(categoryId) ? `Disabled for ${categoryId}` : `Enabled for ${categoryId}`
    );
  };

  const handleSaveComplementary = () => {
    const key = catKey.trim();
    const list = catTargets
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!key || list.length === 0) {
      showToast('Enter a source category and at least one complementary category.', 'error');
      return;
    }
    void saveConfig(
      {
        ...config,
        complementaryCategories: {
          ...config.complementaryCategories,
          [key]: list,
        },
      },
      `Updated complementary categories for ${key}`
    );
    setCatKey('');
    setCatTargets('');
  };

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[12.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#0F766E]" />
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
            Product Recommendations (Frequently Bought Together &amp; Users Also Bought)
          </h3>
        </div>
        <button
          type="button"
          disabled={!canEdit || refreshingCache}
          onClick={() => void handleRefreshCache()}
          className="inline-flex items-center gap-1.5 h-8 px-3 rounded-[6px] bg-[#0F766E] hover:bg-[#115E59] disabled:opacity-50 text-white text-[12px] font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshingCache ? 'animate-spin' : ''}`} />
          <span>{refreshingCache ? 'Refreshing...' : 'Refresh Daily Cache'}</span>
        </button>
      </div>

      {/* Stats Grid: Impressions, Clicks, Add-to-Cart, Purchases per section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {[
          { key: 'fbt', title: 'Frequently Bought Together', data: stats.fbt },
          { key: 'also_bought', title: 'Users Also Bought', data: stats.also_bought },
        ].map((sec) => (
          <div
            key={sec.key}
            className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] p-3 space-y-2"
          >
            <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
              <BarChart3 className="w-3.5 h-3.5 text-[#15803D]" />
              <span>{sec.title}</span>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center tabular-nums">
              {[
                ['Impressions', sec.data.impressions],
                ['Clicks', sec.data.clicks],
                ['Add to Cart', sec.data.addToCart],
                ['Purchases', sec.data.purchases],
              ].map(([label, val]) => (
                <div key={String(label)} className="rounded bg-white dark:bg-[#181818] p-1.5 border border-slate-200/70 dark:border-white/10">
                  <p className="text-[10.5px] text-slate-500 dark:text-[#B3B3B3]">{label}</p>
                  <p className="text-[14px] font-extrabold text-slate-900 dark:text-white">{loading ? '—' : val}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>

      <p className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
        Cached products: <strong className="text-slate-900 dark:text-white">{stats.cachedProductsCount}</strong>
        {stats.cacheUpdatedAtMs > 0 && (
          <> · Last refreshed: {new Date(stats.cacheUpdatedAtMs).toLocaleString()}</>
        )}
      </p>

      {/* Per-Category On/Off */}
      <div className="space-y-1.5">
        <p className="font-bold text-slate-900 dark:text-white">Enable / Disable by Category</p>
        <div className="flex flex-wrap gap-1.5">
          {uniqueCategories.map((cat) => {
            const isDisabled = config.disabledCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                disabled={!canEdit || saving}
                onClick={() => handleToggleCategory(cat)}
                className={`px-2.5 py-1 rounded-full text-[11.5px] font-bold border cursor-pointer ${
                  isDisabled
                    ? 'bg-red-50 border-red-300 text-red-700 dark:bg-red-500/15 dark:border-red-500/30 dark:text-red-300'
                    : 'bg-emerald-50 border-emerald-300 text-[#15803D] dark:bg-[#15803D]/15 dark:border-[#15803D]/30 dark:text-[#4ADE80]'
                }`}
              >
                {cat}: {isDisabled ? 'Off' : 'On'}
              </button>
            );
          })}
        </div>
      </div>

      {/* Pin / Block Product Pairs */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
        <div className="space-y-2">
          <p className="font-bold text-slate-900 dark:text-white">Pin / Block Product Pair</p>
          <select
            value={sourceProductId}
            onChange={(e) => setSourceProductId(e.target.value)}
            className="w-full h-8 px-2 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-900 dark:text-white"
          >
            <option value="">Source product...</option>
            {products.slice(0, 120).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <select
            value={targetProductId}
            onChange={(e) => setTargetProductId(e.target.value)}
            className="w-full h-8 px-2 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-900 dark:text-white"
          >
            <option value="">Companion product...</option>
            {products.slice(0, 120).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!canEdit || saving}
              onClick={() => handleAddPair('pin')}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-[6px] bg-[#15803D] text-white font-bold text-[12px] cursor-pointer disabled:opacity-50"
            >
              <Pin className="w-3.5 h-3.5" />
              <span>Pin Pair</span>
            </button>
            <button
              type="button"
              disabled={!canEdit || saving}
              onClick={() => handleAddPair('block')}
              className="inline-flex items-center gap-1 h-8 px-3 rounded-[6px] border border-red-300 text-red-700 dark:text-red-300 font-bold text-[12px] cursor-pointer disabled:opacity-50"
            >
              <Ban className="w-3.5 h-3.5" />
              <span>Block Pair</span>
            </button>
          </div>

          {config.pinnedPairs.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-bold text-slate-600 dark:text-[#B3B3B3]">Pinned pairs</p>
              {config.pinnedPairs.map((pair, idx) => (
                <div key={`${pair.sourceProductId}-${pair.targetProductId}-${idx}`} className="flex items-center justify-between gap-2 text-[11.5px] bg-emerald-50/70 dark:bg-[#15803D]/15 px-2 py-1 rounded">
                  <span className="truncate">{productName(pair.sourceProductId)} → {productName(pair.targetProductId)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void saveConfig(
                        { ...config, pinnedPairs: config.pinnedPairs.filter((_, i) => i !== idx) },
                        'Removed pinned pair'
                      )
                    }
                    className="text-red-600 cursor-pointer shrink-0"
                    aria-label="Remove pinned pair"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {config.blockedPairs.length > 0 && (
            <div className="space-y-1">
              <p className="text-[11px] font-bold text-slate-600 dark:text-[#B3B3B3]">Blocked pairs</p>
              {config.blockedPairs.map((pair, idx) => (
                <div key={`${pair.sourceProductId}-${pair.targetProductId}-${idx}`} className="flex items-center justify-between gap-2 text-[11.5px] bg-red-50/70 dark:bg-red-500/15 px-2 py-1 rounded">
                  <span className="truncate">{productName(pair.sourceProductId)} ✕ {productName(pair.targetProductId)}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void saveConfig(
                        { ...config, blockedPairs: config.blockedPairs.filter((_, i) => i !== idx) },
                        'Removed blocked pair'
                      )
                    }
                    className="text-red-600 cursor-pointer shrink-0"
                    aria-label="Remove blocked pair"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Complementary Categories */}
        <div className="space-y-2">
          <p className="font-bold text-slate-900 dark:text-white">Complementary Categories</p>
          <input
            type="text"
            value={catKey}
            onChange={(e) => setCatKey(e.target.value)}
            placeholder="Source category (e.g. phones-tablets)"
            className="w-full h-8 px-2 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={catTargets}
            onChange={(e) => setCatTargets(e.target.value)}
            placeholder="Complementary IDs (e.g. electronics, computing)"
            className="w-full h-8 px-2 rounded-[6px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-900 dark:text-white"
          />
          <button
            type="button"
            disabled={!canEdit || saving}
            onClick={handleSaveComplementary}
            className="h-8 px-3 rounded-[6px] bg-slate-900 dark:bg-white text-white dark:text-slate-950 font-bold text-[12px] cursor-pointer disabled:opacity-50"
          >
            Save Mapping
          </button>
          <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] text-slate-600 dark:text-[#B3B3B3]">
            {Object.entries(config.complementaryCategories).map(([k, v]) => (
              <p key={k} className="truncate">
                <strong className="text-slate-900 dark:text-white">{k}</strong> → {v.join(', ')}
              </p>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
