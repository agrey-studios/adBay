import React, { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import JsBarcode from 'jsbarcode';
import { Package, Printer, QrCode, X } from 'lucide-react';
import type { Parcel, Shipment } from '../../types/logistics';
import { formatKES } from '../../utils/format';

interface ParcelLabelModalProps {
  shipment: Shipment;
  parcel?: Parcel | null;
  onClose: () => void;
}

export function ParcelLabelModal({ shipment, parcel, onClose }: ParcelLabelModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const barcodeSvgRef = useRef<SVGSVGElement | null>(null);

  const parcelCode = parcel?.parcelCode || `${shipment.trackingNumber}-P01`;
  const barcodeValue = parcel?.barcodeValue || shipment.barcodeValue || parcelCode;
  const qrPayload =
    parcel?.qrPayload ||
    shipment.qrPayload ||
    JSON.stringify({
      t: shipment.trackingNumber,
      p: parcelCode,
      s: shipment.id,
      o: shipment.orderNumber,
      d: `${shipment.destinationCounty}/${shipment.destinationTown}`,
    });

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrPayload, {
      width: 180,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [qrPayload]);

  useEffect(() => {
    if (!barcodeSvgRef.current) return;
    try {
      JsBarcode(barcodeSvgRef.current, barcodeValue, {
        format: 'CODE128',
        width: 1.7,
        height: 48,
        displayValue: true,
        fontSize: 12,
        margin: 4,
        background: '#FFFFFF',
        lineColor: '#0F172A',
      });
    } catch {
      try {
        JsBarcode(barcodeSvgRef.current, shipment.trackingNumber, {
          format: 'CODE128',
          width: 1.6,
          height: 44,
          displayValue: true,
          fontSize: 11,
        });
      } catch {
        // ignore fallback render failure
      }
    }
  }, [barcodeValue, shipment.trackingNumber]);

  const handlingTags = parcel?.handlingTags || [];
  const weightKg = parcel?.weightKg || shipment.chargeableWeightKg || shipment.weightKg || 1;
  const dimensions = parcel
    ? `${parcel.lengthCm}x${parcel.widthCm}x${parcel.heightCm} cm`
    : shipment.dimensionsCm || '25x20x15 cm';

  return (
    <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[12px] max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <QrCode className="w-4 h-4 text-[#0F172A] dark:text-[#9dfc03]" />
            <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
              Shipping Label — {shipment.trackingNumber}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="px-3 py-1.5 bg-[#9dfc03] hover:bg-[#8de600] text-[#0F172A] font-bold text-[12px] rounded-[6px] inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print Label</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close label modal"
              className="p-1.5 rounded-[6px] text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#242424]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Strict Zero-PII Printable Waybill */}
        <div className="p-4 sm:p-5 bg-white text-[#0F172A] space-y-3 text-[12.5px]">
          <div className="flex items-start justify-between gap-3 border-b-2 border-[#0F172A] pb-2.5">
            <div>
              <p className="text-[10px] uppercase tracking-wider font-extrabold text-slate-500">
                adBay Central Logistics Waybill
              </p>
              <p className="text-[18px] font-black font-mono tracking-tight text-[#0F172A]">
                {shipment.trackingNumber}
              </p>
              <p className="text-[11px] font-semibold text-slate-700">
                Order #{shipment.orderNumber} · Parcel {parcelCode}
              </p>
            </div>
            <div className="text-right">
              <span className="inline-block px-2.5 py-1 rounded bg-[#9dfc03] text-[#0F172A] text-[11px] font-extrabold uppercase">
                {shipment.deliveryMethodCode.replace(/_/g, ' ')}
              </span>
              <p className="text-[11px] font-bold mt-1">{shipment.assignedCompanyName}</p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-b border-slate-300 pb-3">
            <div className="p-2.5 bg-slate-50 rounded-[6px] border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-500">From (Origin)</p>
              <p className="font-bold text-[#0F172A] mt-0.5">{shipment.sellerName}</p>
              <p className="text-[11px] text-slate-700">
                {shipment.originTown}, {shipment.originCounty}
              </p>
              <p className="text-[10.5px] text-slate-600 truncate">{shipment.originAddress}</p>
            </div>
            <div className="p-2.5 bg-slate-50 rounded-[6px] border border-slate-200">
              <p className="text-[10px] font-bold uppercase text-slate-500">To (Destination — Zero-PII)</p>
              <p className="font-bold text-[#0F172A] mt-0.5">
                {shipment.pickupStationName ? shipment.pickupStationName : `Customer #${shipment.customerId.slice(-6).toUpperCase()}`}
              </p>
              <p className="text-[11px] text-slate-700">
                {shipment.destinationTown}, {shipment.destinationCounty}
              </p>
              <p className="text-[10.5px] text-slate-600 truncate">{shipment.destinationAddress}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] border-b border-slate-300 pb-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 rounded font-semibold">
                <Package className="w-3.5 h-3.5" />
                {weightKg} kg · {dimensions}
              </span>
              {(parcel?.fragile || handlingTags.includes('fragile')) && (
                <span className="px-2 py-0.5 bg-red-100 text-red-900 rounded font-extrabold uppercase text-[10.5px]">
                  FRAGILE — HANDLE WITH CARE
                </span>
              )}
              {handlingTags
                .filter((t) => t !== 'fragile')
                .map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 bg-amber-100 text-amber-900 rounded font-bold uppercase text-[10px]"
                  >
                    {tag.replace(/_/g, ' ')}
                  </span>
                ))}
            </div>
            <span className="font-bold tabular-nums">Tariff: {formatKES(shipment.shippingChargeKES)}</span>
          </div>

          <div className="grid grid-cols-12 gap-3 items-center pt-1">
            <div className="col-span-4 flex flex-col items-center justify-center border border-slate-200 rounded-[6px] p-2 bg-white">
              {qrDataUrl ? (
                <img src={qrDataUrl} alt={`QR ${shipment.trackingNumber}`} className="w-28 h-28 object-contain" />
              ) : (
                <div className="w-28 h-28 flex items-center justify-center text-[11px] text-slate-500">
                  Generating QR...
                </div>
              )}
            </div>
            <div className="col-span-8 flex flex-col items-center justify-center border border-slate-200 rounded-[6px] p-2 bg-white overflow-hidden">
              <svg ref={barcodeSvgRef} className="max-w-full" />
              <p className="text-[10.5px] text-slate-600 mt-1 text-center">
                Prepaid Order — Verify Single-Use OTP / QR Before Release
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
