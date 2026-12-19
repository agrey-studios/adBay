import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { ALL_13_EXCEPTION_META } from '../../lib/logisticsEngine';
import {
  reportOrResolveException,
  updateShipmentLifecycleStatus,
} from '../../services/logisticsService';
import type {
  DeliveryException,
  LogisticsExceptionType,
  Shipment,
} from '../../types/logistics';

interface ExceptionCenterPanelProps {
  exceptions: DeliveryException[];
  shipments: Shipment[];
  actorUid: string;
  actorName?: string;
  actorRole: string;
  isAdmin?: boolean;
  onNotify?: (text: string, type?: 'success' | 'error' | 'info') => void;
}

const EXCEPTION_TYPES = Object.keys(ALL_13_EXCEPTION_META) as LogisticsExceptionType[];

export function ExceptionCenterPanel({
  exceptions,
  shipments,
  actorUid,
  actorName = 'Operations Officer',
  actorRole,
  isAdmin = false,
  onNotify,
}: ExceptionCenterPanelProps) {
  const { confirmAction } = useConfirmAction();
  const [selectedShipmentId, setSelectedShipmentId] = useState(shipments[0]?.id || '');
  const [exceptionType, setExceptionType] = useState<LogisticsExceptionType>('courier_fail_collect');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [returnReason, setReturnReason] = useState('');
  const [returnCondition, setReturnCondition] = useState<'unopened' | 'uncollected_expired' | 'damaged' | 'wrong_item'>('unopened');
  const [resolutionDraftById, setResolutionDraftById] = useState<Record<string, string>>({});

  const targetShipment = shipments.find((s) => s.id === selectedShipmentId) || shipments[0];

  const handleRaise = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetShipment) {
      onNotify?.('Select a shipment to log an exception.', 'error');
      return;
    }
    const meta = ALL_13_EXCEPTION_META[exceptionType];
    const confirmed = await confirmAction({
      title: 'Log Delivery Exception',
      message: `Raise "${meta.label}" exception on shipment ${targetShipment.trackingNumber}?`,
      confirmLabel: 'Log Exception',
    });
    if (!confirmed) return;
    setSubmitting(true);
    try {
      await reportOrResolveException({
        mode: 'create',
        shipment: targetShipment,
        exceptionType,
        severity: meta.defaultSeverity,
        title: `${meta.label} — ${targetShipment.trackingNumber}`,
        description: description.trim() || meta.recommendedAction,
        raisedByUid: actorUid,
        raisedByRole: actorRole,
        autoDetected: false,
      });
      setDescription('');
      onNotify?.(`Exception logged: ${meta.label}`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to log exception', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInitiateReturn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetShipment) return;
    if (!targetShipment.paymentVerified || !targetShipment.releasedForFulfilment) {
      onNotify?.('Payment must be verified before initiating reverse logistics returns.', 'error');
      return;
    }
    const confirmed = await confirmAction({
      title: 'Trigger Reverse Logistics Return',
      message: `Mark shipment ${targetShipment.trackingNumber} as ${returnCondition === 'damaged' ? 'Damaged' : 'Returned'} (${returnCondition.replace(/_/g, ' ')})?`,
      confirmLabel: 'Confirm Return Update',
      destructive: returnCondition === 'damaged',
    });
    if (!confirmed) return;
    setSubmitting(true);
    try {
      const exType: LogisticsExceptionType =
        returnCondition === 'damaged'
          ? 'damaged_parcel'
          : returnCondition === 'uncollected_expired'
            ? 'uncollected_parcel'
            : returnCondition === 'wrong_item'
              ? 'wrong_routing'
              : 'failed_delivery';

      await reportOrResolveException({
        mode: 'create',
        shipment: targetShipment,
        exceptionType: exType,
        severity: returnCondition === 'damaged' ? 'critical' : 'medium',
        title: `Reverse Return Initiated (${returnCondition.replace(/_/g, ' ')}) — ${targetShipment.trackingNumber}`,
        description: returnReason.trim() || `Reverse logistics authorized (${returnCondition.replace(/_/g, ' ')}).`,
        raisedByUid: actorUid,
        raisedByRole: actorRole,
        autoDetected: false,
      });

      await updateShipmentLifecycleStatus({
        shipment: targetShipment,
        nextStatus: returnCondition === 'damaged' ? 'damaged' : 'returned',
        locationLabel: targetShipment.currentLocationLabel,
        county: targetShipment.originCounty,
        actorUid,
        actorName,
        actorRole,
        isAdmin,
        description: `Reverse logistics return triggered (${returnCondition.replace(/_/g, ' ')}): ${returnReason.trim() || 'Authorized return to seller'}`,
      });

      setReturnReason('');
      onNotify?.(`Reverse return recorded for ${targetShipment.trackingNumber}`);
    } catch (err) {
      onNotify?.(err instanceof Error ? err.message : 'Unable to initiate return', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
        <form
          onSubmit={handleRaise}
          className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
        >
          <div className="space-y-2.5">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <span>Raise Operational Exception (13 Workflows)</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={selectedShipmentId || targetShipment?.id || ''}
                onChange={(e) => setSelectedShipmentId(e.target.value)}
                className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
              >
                {shipments.length === 0 ? (
                  <option value="">No active shipments</option>
                ) : (
                  shipments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.trackingNumber} · {s.destinationCounty} ({s.status})
                    </option>
                  ))
                )}
              </select>
              <select
                value={exceptionType}
                onChange={(e) => setExceptionType(e.target.value as LogisticsExceptionType)}
                className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
              >
                {EXCEPTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {ALL_13_EXCEPTION_META[t].label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3] bg-slate-50 dark:bg-[#242424] p-2 rounded-[6px]">
              Recommended Playbook: {ALL_13_EXCEPTION_META[exceptionType].recommendedAction}
            </p>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Field notes, photo reference, or custody discrepancy..."
              className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !targetShipment}
            className="w-full py-2 bg-[#9dfc03] hover:bg-[#8de600] disabled:opacity-50 text-[#0F172A] font-bold rounded-[6px] mt-auto"
          >
            {submitting ? 'Logging...' : 'Log Delivery Exception'}
          </button>
        </form>

        <form
          onSubmit={handleInitiateReturn}
          className="h-full flex flex-col justify-between bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3"
        >
          <div className="space-y-2.5">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <RotateCcw className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
              <span>Reverse Logistics Return / Damage Manifest</span>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                value={selectedShipmentId || targetShipment?.id || ''}
                onChange={(e) => setSelectedShipmentId(e.target.value)}
                className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
              >
                {shipments.length === 0 ? (
                  <option value="">No shipments available</option>
                ) : (
                  shipments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.trackingNumber} · {s.orderNumber}
                    </option>
                  ))
                )}
              </select>
              <select
                value={returnCondition}
                onChange={(e) => setReturnCondition(e.target.value as typeof returnCondition)}
                className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
              >
                <option value="unopened">Unopened Parcel Return</option>
                <option value="uncollected_expired">Uncollected / Station Expired</option>
                <option value="damaged">Damaged in Transit</option>
                <option value="wrong_item">Wrong Item / Mis-routed</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={returnReason}
              onChange={(e) => setReturnReason(e.target.value)}
              placeholder="Reason for reverse logistics return..."
              className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
            />
          </div>
          <button
            type="submit"
            disabled={submitting || !targetShipment}
            className="w-full py-2 border border-slate-300 dark:border-white/20 bg-slate-900 dark:bg-white text-white dark:text-[#0F172A] font-bold rounded-[6px] mt-auto"
          >
            Trigger Return / Damage Update
          </button>
        </form>
      </div>

      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3">
        <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
          Delivery Exceptions Queue ({exceptions.length})
        </h3>
        {exceptions.length === 0 ? (
          <p className="text-[12.5px] text-slate-500 dark:text-[#B3B3B3]">
            Zero open operational exceptions across monitored shipments.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch">
            {exceptions.map((ex) => (
              <div
                key={ex.id}
                className="h-full flex flex-col justify-between p-3 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] gap-2"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="font-bold text-slate-900 dark:text-white">{ex.title}</p>
                    <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10.5px] font-bold uppercase shrink-0">
                      {ex.severity} · {ex.status}
                    </span>
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">{ex.description}</p>
                  {ex.resolutionNotes && (
                    <p className="text-[11.5px] text-slate-800 dark:text-white font-medium">
                      Resolution: {ex.resolutionNotes}
                    </p>
                  )}
                </div>

                {ex.status !== 'resolved' && ex.status !== 'closed' && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-200 dark:border-white/10 mt-auto">
                    <input
                      type="text"
                      value={resolutionDraftById[ex.id] || ''}
                      onChange={(e) =>
                        setResolutionDraftById((p) => ({ ...p, [ex.id]: e.target.value }))
                      }
                      placeholder="Resolution note..."
                      className="flex-1 min-w-[140px] h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-[11.5px]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const confirmed = await confirmAction({
                          title: 'Mark Exception Investigating',
                          message: `Move "${ex.title}" to Investigating status?`,
                          confirmLabel: 'Mark Investigating',
                        });
                        if (!confirmed) return;
                        reportOrResolveException({
                          mode: 'update',
                          exceptionId: ex.id,
                          status: 'investigating',
                          resolutionNotes: resolutionDraftById[ex.id],
                          resolvedByUid: actorUid,
                        }).then(() => onNotify?.('Exception marked Investigating', 'info'));
                      }}
                      className="px-2.5 py-1 border border-slate-300 dark:border-white/15 rounded-[6px] text-[11px] font-semibold"
                    >
                      Investigate
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const confirmed = await confirmAction({
                          title: 'Resolve Delivery Exception',
                          message: `Resolve and close "${ex.title}"?`,
                          confirmLabel: 'Resolve Exception',
                        });
                        if (!confirmed) return;
                        reportOrResolveException({
                          mode: 'update',
                          exceptionId: ex.id,
                          status: 'resolved',
                          resolutionNotes: resolutionDraftById[ex.id] || 'Resolved by ops desk',
                          resolvedByUid: actorUid,
                        }).then(() => onNotify?.('Exception resolved'));
                      }}
                      className="px-2.5 py-1 bg-[#9dfc03] text-[#0F172A] rounded-[6px] text-[11px] font-bold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Resolve</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
