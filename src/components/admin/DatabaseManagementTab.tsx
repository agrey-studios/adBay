import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Database,
  Download,
  Edit2,
  Eye,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  backupLegacyDeliveryCollections,
  triggerJsonBackupDownload,
} from '../../services/logisticsBackupService';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { formatTimestamp } from '../../utils/format';
import { WpConfirmModal, WpDataTable, WpDetailModal, WpPageHeader } from './WpDataTable';
import type { AdminAuditFn } from './UsersManagementTab';

interface CollectionMeta {
  name: string;
  label: string;
  group: 'Core Marketplace' | 'Financial & Audit' | 'Logistics Engine';
  protectedFromMutation: boolean;
  protectedReason?: string;
}

const INSPECTABLE_COLLECTIONS: CollectionMeta[] = [
  // Core Marketplace
  { name: 'users', label: 'users', group: 'Core Marketplace', protectedFromMutation: true, protectedReason: 'Manage user accounts & roles safely in Users.' },
  { name: 'sellers', label: 'sellers', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'stores', label: 'stores', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'products', label: 'products', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'categories', label: 'categories', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'brands', label: 'brands', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'promotions', label: 'promotions', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'coupons', label: 'coupons', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'cmsPages', label: 'cmsPages', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'supportTickets', label: 'supportTickets', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'reviews', label: 'reviews', group: 'Core Marketplace', protectedFromMutation: false },
  { name: 'roles', label: 'roles', group: 'Core Marketplace', protectedFromMutation: true, protectedReason: 'System roles must be edited via Roles & Permissions.' },
  { name: 'settings', label: 'settings', group: 'Core Marketplace', protectedFromMutation: true, protectedReason: 'System configuration must be edited in Settings.' },
  // Financial & Audit (System-Critical / Immutable)
  { name: 'orders', label: 'orders', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Order records are preserved for buyer/seller integrity.' },
  { name: 'suborders', label: 'suborders', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Suborder records are preserved for settlement integrity.' },
  { name: 'payments', label: 'payments', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Payment verification records are immutable.' },
  { name: 'transactions', label: 'transactions', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Financial ledger records are append-only.' },
  { name: 'commissions', label: 'commissions', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Commission ledger records are protected.' },
  { name: 'payouts', label: 'payouts', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Payout records are governed by Payouts workflow.' },
  { name: 'refunds', label: 'refunds', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Refund records are governed by Refunds workflow.' },
  { name: 'auditLogs', label: 'auditLogs', group: 'Financial & Audit', protectedFromMutation: true, protectedReason: 'Security audit logs are immutable.' },
  // Logistics Engine
  { name: 'logistics_companies', label: 'logistics_companies', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'logistics_branches', label: 'logistics_branches', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'pickup_stations', label: 'pickup_stations', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'couriers', label: 'couriers', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'delivery_zones', label: 'delivery_zones', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'delivery_methods', label: 'delivery_methods', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'delivery_rates', label: 'delivery_rates', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'shipments', label: 'shipments', group: 'Logistics Engine', protectedFromMutation: true, protectedReason: 'Shipments require verified payment and follow controlled status transitions.' },
  { name: 'tracking_events', label: 'tracking_events', group: 'Logistics Engine', protectedFromMutation: true, protectedReason: 'Tracking events are append-only custody logs.' },
  { name: 'gps_tracking_records', label: 'gps_tracking_records', group: 'Logistics Engine', protectedFromMutation: true, protectedReason: 'Hardware GPS telemetry logs are append-only.' },
  { name: 'delivery_exceptions', label: 'delivery_exceptions', group: 'Logistics Engine', protectedFromMutation: false },
  { name: 'logistics_transactions', label: 'logistics_transactions', group: 'Logistics Engine', protectedFromMutation: true, protectedReason: 'Logistics financial ledger is protected.' },
  { name: 'logistics_archives', label: 'logistics_archives', group: 'Logistics Engine', protectedFromMutation: true, protectedReason: 'Historical archive snapshots are immutable.' },
];

const REDACTED_KEYS = new Set([
  'otpHash',
  'tokenHash',
  'idDocumentHash',
  'nationalIdHash',
  'emailExactHash',
  'emailSimilarHash',
  'phoneExactHash',
  'phoneTailHash',
  'secret',
  'passwordHash',
]);

function sanitizeRecordForDisplay(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (REDACTED_KEYS.has(k) || k.toLowerCase().includes('secret') || k.toLowerCase().includes('apikey')) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && 'toDate' in v && typeof (v as { toDate: unknown }).toDate === 'function') {
      out[k] = formatTimestamp(v);
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      out[k] = sanitizeRecordForDisplay(v as Record<string, unknown>);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function summarizeRecord(docObj: Record<string, unknown>): string {
  const candidates = [
    docObj.name,
    docObj.title,
    docObj.storeName,
    docObj.companyName,
    docObj.displayName,
    docObj.orderNumber,
    docObj.trackingNumber,
    docObj.code,
    docObj.slug,
    docObj.action,
    docObj.reference,
  ].filter((x) => typeof x === 'string' && x.trim().length > 0) as string[];
  return candidates[0] || String(docObj.id || '');
}

interface DatabaseRecordRow {
  id: string;
  data: Record<string, unknown>;
}

interface DatabaseManagementTabProps {
  actorUid: string;
  actorEmail: string;
  isSuperAdmin: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canExport: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function DatabaseManagementTab({
  actorUid,
  actorEmail,
  isSuperAdmin,
  canEdit,
  canDelete,
  canExport,
  logAudit,
  showToast,
}: DatabaseManagementTabProps) {
  const { confirmAction } = useConfirmAction();
  const [selectedCol, setSelectedCol] = useState<string>('products');
  const [countsByCol, setCountsByCol] = useState<Record<string, number | null>>({});
  const [rows, setRows] = useState<DatabaseRecordRow[]>([]);
  const [loadingCol, setLoadingCol] = useState(false);
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('all');

  const [connStatus, setConnStatus] = useState<'checking' | 'connected' | 'degraded'>('checking');
  const [connCheckedAt, setConnCheckedAt] = useState<string>('');
  const [backingUp, setBackingUp] = useState(false);

  const [inspectRow, setInspectRow] = useState<DatabaseRecordRow | null>(null);
  const [editRow, setEditRow] = useState<DatabaseRecordRow | null>(null);
  const [editJson, setEditJson] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DatabaseRecordRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeMeta = useMemo(
    () => INSPECTABLE_COLLECTIONS.find((c) => c.name === selectedCol) || INSPECTABLE_COLLECTIONS[0],
    [selectedCol]
  );

  const checkConnection = async () => {
    setConnStatus('checking');
    try {
      await getDocFromServer(doc(db, 'settings', 'marketplace'));
      setConnStatus('connected');
      setConnCheckedAt(new Date().toLocaleTimeString());
    } catch {
      setConnStatus('degraded');
      setConnCheckedAt(new Date().toLocaleTimeString());
    }
  };

  const refreshCounts = async () => {
    const entries = await Promise.all(
      INSPECTABLE_COLLECTIONS.map(async (c) => {
        try {
          const snap = await getCountFromServer(collection(db, c.name));
          return [c.name, snap.data().count] as const;
        } catch {
          return [c.name, null] as const;
        }
      })
    );
    const map: Record<string, number | null> = {};
    for (const [k, v] of entries) map[k] = v;
    setCountsByCol(map);
  };

  const loadCollectionRows = async (colName: string) => {
    setLoadingCol(true);
    try {
      const snap = await getDocs(query(collection(db, colName), limit(150)));
      const loaded = snap.docs.map((d) => ({
        id: d.id,
        data: d.data() as Record<string, unknown>,
      }));
      setRows(loaded);
      setCountsByCol((prev) => ({
        ...prev,
        [colName]: prev[colName] ?? loaded.length,
      }));
    } catch (err) {
      setRows([]);
      handleFirestoreError(err, OperationType.LIST, colName);
    } finally {
      setLoadingCol(false);
    }
  };

  useEffect(() => {
    checkConnection();
    refreshCounts();
  }, []);

  useEffect(() => {
    loadCollectionRows(selectedCol);
  }, [selectedCol]);

  const filteredCols = useMemo(() => {
    if (groupFilter === 'all') return INSPECTABLE_COLLECTIONS;
    return INSPECTABLE_COLLECTIONS.filter((c) => c.group === groupFilter);
  }, [groupFilter]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const flat = JSON.stringify(sanitizeRecordForDisplay({ id: r.id, ...r.data })).toLowerCase();
      return flat.includes(q);
    });
  }, [rows, search]);

  const canMutateActiveCol =
    !activeMeta.protectedFromMutation && (isSuperAdmin || canEdit);
  const canDeleteFromActiveCol =
    !activeMeta.protectedFromMutation && (isSuperAdmin || canDelete);

  const openEditModal = (row: DatabaseRecordRow) => {
    const editablePayload: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row.data)) {
      if (['createdAt', 'updatedAt', 'uid', 'ownerUid', 'customerId', 'sellerId'].includes(k)) continue;
      if (REDACTED_KEYS.has(k)) continue;
      editablePayload[k] = v;
    }
    setEditRow(row);
    setEditJson(JSON.stringify(editablePayload, null, 2));
  };

  const handleSaveRecordEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRow || !canMutateActiveCol) return;
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(editJson) as Record<string, unknown>;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error('JSON must be a plain object.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid JSON payload', 'error');
      return;
    }

    // Strip disallowed/system-critical keys before patching
    const safePatch: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (['createdAt', 'uid', 'ownerUid', 'customerId', 'sellerId', 'id'].includes(k)) continue;
      if (REDACTED_KEYS.has(k) || v === '[REDACTED]') continue;
      safePatch[k] = v;
    }
    safePatch.updatedAt = serverTimestamp();

    const ok = await confirmAction({
      title: 'Save Database Record Changes?',
      message: `Write modified JSON fields to ${activeMeta.name}/${editRow.id}?`,
      confirmLabel: 'Save Record',
    });
    if (!ok) return;

    setSavingEdit(true);
    try {
      await updateDoc(doc(db, activeMeta.name, editRow.id), safePatch);
      await logAudit(
        'database_record_updated',
        activeMeta.name,
        editRow.id,
        `Updated fields (${Object.keys(safePatch).filter((k) => k !== 'updatedAt').join(', ')}) via Database Management`
      );
      showToast(`Updated ${activeMeta.name}/${editRow.id}`);
      setEditRow(null);
      await loadCollectionRows(activeMeta.name);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `${activeMeta.name}/${editRow.id}`);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDeleteRecord = async () => {
    if (!deleteTarget || !canDeleteFromActiveCol) return;
    if (
      (activeMeta.name === 'settings' && deleteTarget.id === 'marketplace') ||
      (activeMeta.name === 'roles' && ['super_admin', 'admin'].includes(deleteTarget.id))
    ) {
      showToast('System-critical records cannot be deleted.', 'error');
      setDeleteTarget(null);
      return;
    }
    setDeleting(true);
    try {
      await deleteDoc(doc(db, activeMeta.name, deleteTarget.id));
      await logAudit(
        'database_record_deleted',
        activeMeta.name,
        deleteTarget.id,
        `Deleted record ${deleteTarget.id} via Database Management`
      );
      showToast(`Deleted ${activeMeta.name}/${deleteTarget.id}`);
      setDeleteTarget(null);
      await Promise.all([loadCollectionRows(activeMeta.name), refreshCounts()]);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `${activeMeta.name}/${deleteTarget.id}`);
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCollectionJson = () => {
    if (!isSuperAdmin && !canExport) {
      showToast('Export permission required', 'error');
      return;
    }
    const payload = {
      collection: activeMeta.name,
      exportedAt: new Date().toISOString(),
      count: filteredRows.length,
      records: filteredRows.map((r) => ({
        id: r.id,
        ...sanitizeRecordForDisplay(r.data),
      })),
    };
    triggerJsonBackupDownload(
      `adbay-${activeMeta.name}-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(payload, null, 2)
    );
    showToast(`Exported ${filteredRows.length} record(s) from ${activeMeta.name}`);
  };

  const handleFullArchiveBackup = async () => {
    if (!isSuperAdmin && !canExport) return;
    const ok = await confirmAction({
      title: 'Create Archive Snapshot?',
      message: 'Create a persistent archive snapshot and download a JSON backup?',
      confirmLabel: 'Create Archive',
    });
    if (!ok) return;
    setBackingUp(true);
    try {
      const res = await backupLegacyDeliveryCollections({
        actorUid,
        actorEmail,
        backupLabel: `Admin Database Snapshot ${new Date().toISOString().slice(0, 10)}`,
      });
      triggerJsonBackupDownload(`adbay-database-snapshot-${res.createdAtIso.slice(0, 10)}.json`, res.jsonPayload);
      await logAudit('database_snapshot_created', 'logistics_archives', res.backupId, 'Full database archive snapshot created');
      showToast('Database backup archive created and downloaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Backup failed', 'error');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="space-y-4">
      <WpPageHeader
        title="Database Management"
        description="Inspect platform data collections, verify database health, export snapshots, and manage permitted records."
        primaryActionLabel={isSuperAdmin || canExport ? `Export ${activeMeta.name} JSON` : undefined}
        onPrimaryAction={handleExportCollectionJson}
        secondaryActions={
          <>
            <button
              type="button"
              onClick={() => {
                checkConnection();
                refreshCounts();
                loadCollectionRows(selectedCol);
              }}
              className="h-[36px] px-3 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[13px] font-medium text-[#1D2327] dark:text-white inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#262626] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </button>
            {(isSuperAdmin || canExport) && (
              <button
                type="button"
                disabled={backingUp}
                onClick={handleFullArchiveBackup}
                className="h-[36px] px-3 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[13px] font-medium text-[#1D2327] dark:text-white inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-[#262626] cursor-pointer disabled:opacity-50"
              >
                <Archive className="w-3.5 h-3.5" />
                <span>{backingUp ? 'Backing Up...' : 'Archive Snapshot'}</span>
              </button>
            )}
          </>
        }
      />

      {/* Connection Status Strip (no credentials or API keys exposed) */}
      <div className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[13px]">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 font-semibold text-[#1D2327] dark:text-white">
            <Database className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Database Engine</span>
          </span>
          <span className="text-[#646970] dark:text-[#A0A5AA]">·</span>
          <span className="inline-flex items-center gap-1.5 font-medium">
            {connStatus === 'connected' ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
                <span className="text-[#15803D] dark:text-[#1DB954]">Connected</span>
              </>
            ) : connStatus === 'checking' ? (
              <span className="text-[#646970] dark:text-[#A0A5AA]">Checking connection...</span>
            ) : (
              <>
                <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span className="text-amber-700 dark:text-amber-300">Degraded / Offline Cache</span>
              </>
            )}
          </span>
          {connCheckedAt && (
            <>
              <span className="text-[#646970] dark:text-[#A0A5AA]">·</span>
              <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">
                Checked {connCheckedAt}
              </span>
            </>
          )}
        </div>
        <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">
          Credentials hidden · Security rules enforced per role
        </span>
      </div>

      {/* Collection Picker + Record Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-3 bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] overflow-hidden">
          <div className="px-3 py-2.5 bg-[#F6F7F7] dark:bg-[#222222] border-b border-[#C3C4C7] dark:border-white/10 flex items-center justify-between gap-2">
            <span className="text-[13px] font-semibold text-[#1D2327] dark:text-white">Collections</span>
            <select
              aria-label="Filter collection group"
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              className="h-7 px-2 text-[11.5px] bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/15 rounded-[4px]"
            >
              <option value="all">All</option>
              <option value="Core Marketplace">Marketplace</option>
              <option value="Financial & Audit">Financial &amp; Audit</option>
              <option value="Logistics Engine">Logistics</option>
            </select>
          </div>
          <div className="max-h-[540px] overflow-y-auto divide-y divide-[#EAEAEA] dark:divide-white/10">
            {filteredCols.map((col) => {
              const active = col.name === selectedCol;
              const count = countsByCol[col.name];
              return (
                <button
                  key={col.name}
                  type="button"
                  onClick={() => {
                    setSelectedCol(col.name);
                    setSearch('');
                  }}
                  className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-[12.5px] cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1DB954]/12 text-[#15803D] dark:text-[#1DB954] font-semibold'
                      : 'text-[#2C3338] dark:text-[#D4D4D4] hover:bg-[#F6F7F7] dark:hover:bg-[#222222]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 truncate font-mono">
                    {col.protectedFromMutation && <Lock className="w-3 h-3 opacity-60 shrink-0" />}
                    <span className="truncate">{col.label}</span>
                  </span>
                  <span className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA] tabular-nums shrink-0">
                    {count === undefined || count === null ? '—' : count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-9 space-y-3 min-w-0">
          {activeMeta.protectedFromMutation && (
            <div className="bg-[#F6F7F7] dark:bg-[#222222] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] px-3.5 py-2.5 flex items-center gap-2 text-[12.5px] text-[#50575E] dark:text-[#B3B3B3]">
              <Lock className="w-4 h-4 text-[#646970] shrink-0" />
              <span>
                <strong className="font-mono text-[#1D2327] dark:text-white">{activeMeta.name}</strong> is protected in Database Management ({activeMeta.protectedReason}) Read and JSON inspection remain enabled.
              </span>
            </div>
          )}

          {loadingCol ? (
            <div className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-8 text-center text-[13px] text-[#646970] dark:text-[#A0A5AA]">
              Loading records from <span className="font-mono">{activeMeta.name}</span>...
            </div>
          ) : (
            <WpDataTable
              rows={filteredRows}
              getRowId={(r) => r.id}
              searchValue={search}
              onSearchChange={setSearch}
              searchPlaceholder={`Search ${activeMeta.name} by ID, name, or status...`}
              columns={[
                {
                  key: 'id',
                  label: 'Document ID',
                  sortValue: (r) => r.id,
                  render: (r) => (
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[12.5px] text-[#1D2327] dark:text-white font-medium">
                        {r.id}
                      </span>
                      {r.id.startsWith('demo-prod-') && (
                        <span
                          title="Seeded catalog item (preserved in live storefront)"
                          className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold"
                        >
                          Seed
                        </span>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'summary',
                  label: 'Primary Label',
                  sortValue: (r) => summarizeRecord({ id: r.id, ...r.data }),
                  render: (r) => (
                    <span className="truncate max-w-[380px] block" title={summarizeRecord({ id: r.id, ...r.data })}>
                      {summarizeRecord({ id: r.id, ...r.data })}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  label: 'Status / State',
                  sortValue: (r) => String(r.data.status ?? r.data.active ?? ''),
                  render: (r) => {
                    const statusVal = r.data.status ?? (typeof r.data.active === 'boolean' ? (r.data.active ? 'active' : 'inactive') : '—');
                    return <span className="capitalize text-[12.5px]">{String(statusVal)}</span>;
                  },
                },
                {
                  key: 'updatedBy',
                  label: 'Updated By',
                  render: (r) => (
                    <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] truncate max-w-[140px] block">
                      {String(r.data.updatedBy || r.data.actorEmail || r.data.ownerEmail || 'System')}
                    </span>
                  ),
                },
                {
                  key: 'updated',
                  label: 'Updated',
                  render: (r) => (
                    <span className="text-[12px] text-[#646970] dark:text-[#A0A5AA] tabular-nums">
                      {r.data.updatedAt ? formatTimestamp(r.data.updatedAt) : r.data.createdAt ? formatTimestamp(r.data.createdAt) : '—'}
                    </span>
                  ),
                },
              ]}
              renderRowActions={(r) => (
                <>
                  <button
                    type="button"
                    onClick={() => setInspectRow(r)}
                    className="text-[#15803D] dark:text-[#1DB954] hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect</span>
                  </button>
                  {canMutateActiveCol && (
                    <button
                      type="button"
                      onClick={() => openEditModal(r)}
                      className="text-[#1D2327] dark:text-white hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                  )}
                  {canDeleteFromActiveCol && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(r)}
                      className="text-red-600 dark:text-red-400 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete</span>
                    </button>
                  )}
                </>
              )}
              emptyTitle={`No records loaded in ${activeMeta.name}`}
              emptyDescription="Records matching your filter or permission scope will appear here."
            />
          )}
        </div>
      </div>

      {/* Inspect JSON Modal */}
      <WpDetailModal
        open={Boolean(inspectRow)}
        title={`Document: ${activeMeta.name} / ${inspectRow?.id || ''}`}
        subtitle="Read-only inspection with sensitive hashes and credentials redacted."
        onClose={() => setInspectRow(null)}
      >
        {inspectRow && (
          <div className="space-y-3">
            <pre className="p-3.5 rounded-[4px] bg-[#F6F7F7] dark:bg-[#141414] border border-[#C3C4C7] dark:border-white/10 text-[12px] font-mono overflow-x-auto text-[#1D2327] dark:text-[#E5E7EB]">
              {JSON.stringify(sanitizeRecordForDisplay({ id: inspectRow.id, ...inspectRow.data }), null, 2)}
            </pre>
            <div className="flex justify-end gap-2">
              {(isSuperAdmin || canExport) && (
                <button
                  type="button"
                  onClick={() => {
                    triggerJsonBackupDownload(
                      `${activeMeta.name}-${inspectRow.id}.json`,
                      JSON.stringify(sanitizeRecordForDisplay({ id: inspectRow.id, ...inspectRow.data }), null, 2)
                    );
                  }}
                  className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Document JSON</span>
                </button>
              )}
            </div>
          </div>
        )}
      </WpDetailModal>

      {/* Edit Permitted Record Modal */}
      <WpDetailModal
        open={Boolean(editRow)}
        title={`Edit Record: ${activeMeta.name} / ${editRow?.id || ''}`}
        subtitle="Only permitted non-system scalar and array fields can be modified."
        onClose={() => setEditRow(null)}
      >
        <form onSubmit={handleSaveRecordEdit} className="space-y-3">
          <textarea
            rows={14}
            value={editJson}
            onChange={(e) => setEditJson(e.target.value)}
            className="w-full p-3 font-mono text-[12px] bg-[#F6F7F7] dark:bg-[#141414] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white focus:outline-none focus:border-[#1DB954]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditRow(null)}
              className="h-[34px] px-3.5 border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[13px] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="h-[34px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[13px] cursor-pointer disabled:opacity-50"
            >
              {savingEdit ? 'Saving...' : 'Save Record Changes'}
            </button>
          </div>
        </form>
      </WpDetailModal>

      {/* Delete Confirmation Modal */}
      <WpConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete document ${activeMeta.name}/${deleteTarget?.id || ''}?`}
        message="This permanently removes the selected record and logs the deletion in Activity Log."
        confirmLabel="Delete Record"
        destructive
        busy={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteRecord}
      />
    </div>
  );
}
