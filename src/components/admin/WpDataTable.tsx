import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Search,
  X,
} from 'lucide-react';

export interface WpColumn<T> {
  key: string;
  label: string;
  align?: 'left' | 'right';
  sortValue?: (row: T) => string | number;
  render: (row: T) => React.ReactNode;
  className?: string;
}

export interface WpFilterConfig {
  key: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}

export interface WpBulkAction {
  key: string;
  label: string;
  destructive?: boolean;
}

interface WpPageHeaderProps {
  title: string;
  description: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  secondaryActions?: React.ReactNode;
  subTabs?: Array<{ id: string; label: string; count?: number }>;
  activeSubTab?: string;
  onSubTabChange?: (id: string) => void;
}

export function WpPageHeader({
  title,
  description,
  primaryActionLabel,
  onPrimaryAction,
  secondaryActions,
  subTabs,
  activeSubTab,
  onSubTabChange,
}: WpPageHeaderProps) {
  return (
    <div className="space-y-3 pb-4 border-b border-slate-200 dark:border-white/10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[20px] font-bold text-[#171717] dark:text-white leading-tight tracking-tight">
            {title}
          </h1>
          <p className="text-[13px] text-[#666666] dark:text-[#A3A3A3] mt-0.5">
            {description}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {secondaryActions}
          {primaryActionLabel && onPrimaryAction && (
            <button
              type="button"
              onClick={onPrimaryAction}
              className="h-[36px] px-4 bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] font-bold text-[13px] rounded-[8px] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {primaryActionLabel}
            </button>
          )}
        </div>
      </div>
      {subTabs && subTabs.length > 0 && onSubTabChange && (
        <div className="flex flex-wrap items-center gap-1 pt-1">
          {subTabs.map((st) => {
            const active = st.id === activeSubTab;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => onSubTabChange(st.id)}
                className={`h-[34px] px-3 text-[13px] rounded-[7px] border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#171717] border-[#171717] text-[#9DFC03] font-bold dark:bg-[#262626] dark:border-[#9DFC03]/50'
                    : 'bg-transparent border-transparent text-[#666666] dark:text-[#A3A3A3] hover:text-[#171717] hover:bg-[#F3F5F2] dark:hover:text-white dark:hover:bg-[#222222]'
                }`}
              >
                {st.label}
                {typeof st.count === 'number' && (
                  <span
                    className={`ml-1.5 text-[12px] tabular-nums ${
                      active ? 'text-[#9DFC03]/85' : 'text-[#666666] dark:text-[#A3A3A3]'
                    }`}
                  >
                    ({st.count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface WpConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function WpConfirmModal({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = true,
  busy = false,
  onCancel,
  onConfirm,
}: WpConfirmModalProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-white/15 rounded-[6px] p-5 space-y-4">
        <div className="flex items-start gap-3">
          {destructive && (
            <AlertTriangle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <h3 className="text-[16px] font-bold text-[#1D2327] dark:text-white">{title}</h3>
            <p className="text-[13px] text-[#50575E] dark:text-[#B3B3B3] leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-white/10">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="h-[34px] px-3.5 rounded-[4px] border border-slate-300 dark:border-white/15 text-[13px] font-medium text-[#1D2327] dark:text-white hover:bg-slate-50 dark:hover:bg-[#2A2A2A] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`h-[34px] px-4 rounded-[4px] text-[13px] font-semibold cursor-pointer disabled:opacity-50 ${
              destructive
                ? 'bg-red-600 hover:bg-red-700 text-white'
                : 'bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C]'
            }`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

interface WpDetailModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
}

export function WpDetailModal({
  open,
  title,
  subtitle,
  onClose,
  children,
  maxWidthClass = 'max-w-2xl',
}: WpDetailModalProps) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[88vh] flex flex-col bg-white dark:bg-[#1E1E1E] border border-slate-200 dark:border-white/15 rounded-[6px] overflow-hidden`}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-3 bg-[#F6F7F7] dark:bg-[#252526]">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-[#1D2327] dark:text-white truncate">{title}</h2>
            {subtitle && (
              <p className="text-[12px] text-[#646970] dark:text-[#A0A5AA] truncate">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-[4px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#1E1E1E] flex items-center justify-center text-[#50575E] dark:text-[#D4D4D4] hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto flex-1 text-[13px]">{children}</div>
      </div>
    </div>
  );
}

interface WpDataTableProps<T> {
  rows: T[];
  getRowId: (row: T) => string;
  columns: WpColumn<T>[];
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  filters?: WpFilterConfig[];
  bulkActions?: WpBulkAction[];
  onBulkAction?: (actionKey: string, selectedRows: T[]) => Promise<void> | void;
  renderRowActions?: (row: T) => React.ReactNode;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  defaultPageSize?: number;
}

export function WpDataTable<T>({
  rows,
  getRowId,
  columns,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search records...',
  filters = [],
  bulkActions = [],
  onBulkAction,
  renderRowActions,
  emptyTitle = 'No records found',
  emptyDescription = 'Try adjusting your search or filter criteria.',
  emptyActionLabel,
  onEmptyAction,
  defaultPageSize = 15,
}: WpDataTableProps<T>) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkChoice, setBulkChoice] = useState('');
  const [confirmBulk, setConfirmBulk] = useState<WpBulkAction | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(defaultPageSize);

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows;
    const col = columns.find((c) => c.key === sortKey);
    if (!col?.sortValue) return rows;
    const getter = col.sortValue;
    return [...rows].sort((a, b) => {
      const av = getter(a);
      const bv = getter(b);
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortDir === 'asc' ? av - bv : bv - av;
      }
      const sa = String(av ?? '').toLowerCase();
      const sb = String(bv ?? '').toLowerCase();
      if (sa < sb) return sortDir === 'asc' ? -1 : 1;
      if (sa > sb) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [rows, sortKey, sortDir, columns]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedRows = useMemo(
    () => sortedRows.slice(startIdx, startIdx + pageSize),
    [sortedRows, startIdx, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [rows.length, searchValue, pageSize]);

  useEffect(() => {
    const validIds = new Set(rows.map(getRowId));
    setSelectedIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [rows, getRowId]);

  const pageIds = useMemo(() => pagedRows.map(getRowId), [pagedRows, getRowId]);
  const allPageSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));

  const toggleAllPage = () => {
    if (allPageSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleSort = (col: WpColumn<T>) => {
    if (!col.sortValue) return;
    if (sortKey === col.key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(col.key);
      setSortDir('asc');
    }
  };

  const runBulk = async (action: WpBulkAction) => {
    if (!onBulkAction) return;
    const chosenRows = rows.filter((r) => selectedIds.includes(getRowId(r)));
    if (chosenRows.length === 0) return;
    setBulkBusy(true);
    try {
      await onBulkAction(action.key, chosenRows);
      setSelectedIds([]);
      setBulkChoice('');
    } finally {
      setBulkBusy(false);
      setConfirmBulk(null);
    }
  };

  const handleApplyBulk = () => {
    if (!bulkChoice || selectedIds.length === 0) return;
    const action = bulkActions.find((a) => a.key === bulkChoice);
    if (!action) return;
    setConfirmBulk(action);
  };

  const showSelection = bulkActions.length > 0 && Boolean(onBulkAction);

  return (
    <div className="space-y-3">
      {/* Toolbar: Bulk Actions + Search + Filters */}
      {(showSelection || onSearchChange || filters.length > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {showSelection && (
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Bulk actions"
                  value={bulkChoice}
                  onChange={(e) => setBulkChoice(e.target.value)}
                  className="h-[34px] px-2.5 text-[13px] bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white focus:outline-none focus:border-[#1DB954]"
                >
                  <option value="">Bulk actions</option>
                  {bulkActions.map((act) => (
                    <option key={act.key} value={act.key}>
                      {act.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!bulkChoice || selectedIds.length === 0 || bulkBusy}
                  onClick={handleApplyBulk}
                  className="h-[34px] px-3 text-[13px] font-medium bg-[#F6F7F7] dark:bg-[#242424] hover:bg-slate-100 dark:hover:bg-[#2C2C2C] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white disabled:opacity-45 cursor-pointer"
                >
                  Apply{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}
                </button>
              </div>
            )}

            {filters.map((f) => (
              <select
                key={f.key}
                aria-label={f.label}
                value={f.value}
                onChange={(e) => f.onChange(e.target.value)}
                className="h-[34px] px-2.5 text-[13px] bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white focus:outline-none focus:border-[#1DB954]"
              >
                {f.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ))}
          </div>

          {onSearchChange && (
            <div className="relative flex-1 min-w-[200px] max-w-xs ml-auto">
              <Search className="w-3.5 h-3.5 text-[#646970] dark:text-[#8C8F94] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchValue ?? ''}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full h-[34px] pl-8 pr-3 text-[13px] bg-white dark:bg-[#1E1E1E] border border-[#8C8F94]/45 dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white placeholder-[#646970] focus:outline-none focus:border-[#1DB954]"
              />
            </div>
          )}
        </div>
      )}

      {/* Database Records Table */}
      <div className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] overflow-hidden">
        {pagedRows.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-[14px] font-semibold text-[#1D2327] dark:text-white">{emptyTitle}</p>
            <p className="text-[13px] text-[#646970] dark:text-[#A0A5AA]">{emptyDescription}</p>
            {emptyActionLabel && onEmptyAction && (
              <button
                type="button"
                onClick={onEmptyAction}
                className="mt-2 h-[34px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold text-[13px] rounded-[4px] cursor-pointer"
              >
                {emptyActionLabel}
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="bg-[#F6F7F7] dark:bg-[#222222] border-b border-[#C3C4C7] dark:border-white/10 text-[#1D2327] dark:text-[#E5E7EB]">
                  {showSelection && (
                    <th className="w-10 px-3 py-2.5">
                      <input
                        type="checkbox"
                        aria-label="Select all rows on page"
                        checked={allPageSelected}
                        onChange={toggleAllPage}
                        className="w-3.5 h-3.5 accent-[#1DB954] rounded-[2px] cursor-pointer"
                      />
                    </th>
                  )}
                  {columns.map((col) => {
                    const sortable = Boolean(col.sortValue);
                    const isSorted = sortKey === col.key;
                    return (
                      <th
                        key={col.key}
                        className={`px-3 py-2.5 font-semibold text-[13px] whitespace-nowrap ${
                          col.align === 'right' ? 'text-right' : 'text-left'
                        } ${col.className || ''}`}
                      >
                        {sortable ? (
                          <button
                            type="button"
                            onClick={() => handleSort(col)}
                            className={`inline-flex items-center gap-1 hover:text-[#15803D] dark:hover:text-[#1DB954] cursor-pointer ${
                              col.align === 'right' ? 'flex-row-reverse' : ''
                            }`}
                          >
                            <span>{col.label}</span>
                            {isSorted ? (
                              sortDir === 'asc' ? (
                                <ArrowUp className="w-3.5 h-3.5" />
                              ) : (
                                <ArrowDown className="w-3.5 h-3.5" />
                              )
                            ) : (
                              <ArrowUpDown className="w-3 h-3 opacity-45" />
                            )}
                          </button>
                        ) : (
                          col.label
                        )}
                      </th>
                    );
                  })}
                  {renderRowActions && (
                    <th className="px-3 py-2.5 font-semibold text-[13px] text-right whitespace-nowrap">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAEAEA] dark:divide-white/10">
                {pagedRows.map((row) => {
                  const id = getRowId(row);
                  const checked = selectedIds.includes(id);
                  return (
                    <tr
                      key={id}
                      className={`hover:bg-[#F9FAFA] dark:hover:bg-[#202020] transition-colors ${
                        checked ? 'bg-[#F0FDF4] dark:bg-[#1DB954]/10' : ''
                      }`}
                    >
                      {showSelection && (
                        <td className="px-3 py-2.5 align-middle">
                          <input
                            type="checkbox"
                            aria-label={`Select row ${id}`}
                            checked={checked}
                            onChange={() => toggleRow(id)}
                            className="w-3.5 h-3.5 accent-[#1DB954] rounded-[2px] cursor-pointer"
                          />
                        </td>
                      )}
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={`px-3 py-2.5 align-middle text-[#2C3338] dark:text-[#D4D4D4] ${
                            col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                          } ${col.className || ''}`}
                        >
                          {col.render(row)}
                        </td>
                      ))}
                      {renderRowActions && (
                        <td className="px-3 py-2.5 align-middle text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2 text-[12.5px]">
                            {renderRowActions(row)}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination Footer */}
      {sortedRows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#646970] dark:text-[#A0A5AA]">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              {startIdx + 1}–{Math.min(startIdx + pageSize, sortedRows.length)} of{' '}
              {sortedRows.length} items
            </span>
            <select
              aria-label="Rows per page"
              value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="h-7 px-2 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] text-[#1D2327] dark:text-white text-[12px]"
            >
              {[10, 15, 25, 50].map((sz) => (
                <option key={sz} value={sz}>
                  {sz} / page
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2.5 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] inline-flex items-center gap-1 text-[#1D2327] dark:text-white disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>Prev</span>
            </button>
            <span className="px-2 tabular-nums">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2.5 bg-white dark:bg-[#1E1E1E] border border-[#C3C4C7] dark:border-white/15 rounded-[4px] inline-flex items-center gap-1 text-[#1D2327] dark:text-white disabled:opacity-40 cursor-pointer"
            >
              <span>Next</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <WpConfirmModal
        open={Boolean(confirmBulk)}
        title={`Apply "${confirmBulk?.label}" to ${selectedIds.length} record(s)?`}
        message="This bulk operation will immediately update the selected database records and write an audit trail entry."
        confirmLabel={confirmBulk?.label || 'Apply'}
        destructive={Boolean(confirmBulk?.destructive)}
        busy={bulkBusy}
        onCancel={() => setConfirmBulk(null)}
        onConfirm={() => confirmBulk && runBulk(confirmBulk)}
      />
    </div>
  );
}
