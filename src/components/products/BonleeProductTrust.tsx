import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronDown,
  HelpCircle,
  Mail,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Store,
  Truck,
  Award,
} from 'lucide-react';
import { BONLEE_BRAND, buildBonleeProductWhatsAppUrl } from '../../lib/bonleeBrand';

interface BonleeProductTrustProps {
  sellerId: string;
  sellerName: string;
  isOfficialStore?: boolean;
  deliveryEstimate?: string;
  warrantyText?: string;
  productTitle: string;
  productUrl?: string;
  otherSellersCount?: number;
}

type AccordionKey = 'sold_by' | 'delivery' | 'returns' | 'protection' | 'warranty' | 'help';

export const BonleeProductTrust: React.FC<BonleeProductTrustProps> = ({
  sellerId,
  sellerName,
  isOfficialStore,
  deliveryEstimate,
  warrantyText,
  productTitle,
  productUrl,
  otherSellersCount = 0,
}) => {
  const [openKey, setOpenKey] = useState<AccordionKey | null>(null);

  const toggle = (key: AccordionKey) => {
    setOpenKey((prev) => (prev === key ? null : key));
  };

  const fullUrl =
    productUrl ||
    (typeof window !== 'undefined' ? window.location.href : BONLEE_BRAND.website);
  const whatsappUrl = buildBonleeProductWhatsAppUrl(productTitle, fullUrl);

  const hasWarranty = Boolean(warrantyText && warrantyText.trim().length > 0);
  const sellerDisplayName = isOfficialStore ? 'Bonlee Official Store' : sellerName || 'Verified Seller';

  const trustRowItems: { key: AccordionKey; label: string; icon: React.ReactNode }[] = [
    { key: 'protection', label: 'Buyer Protection', icon: <ShieldCheck className="w-4 h-4" /> },
    { key: 'delivery', label: 'Delivery', icon: <Truck className="w-4 h-4" /> },
    { key: 'returns', label: 'Returns', icon: <RotateCcw className="w-4 h-4" /> },
    { key: 'protection', label: 'M-Pesa', icon: <Smartphone className="w-4 h-4" /> },
  ];

  const rows: {
    key: AccordionKey;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
    body: React.ReactNode;
  }[] = [
    {
      key: 'sold_by',
      title: 'Sold by',
      subtitle: sellerDisplayName,
      icon: <Store className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      body: (
        <div className="space-y-2.5">
          <p>
            This item is sold by <strong>{sellerDisplayName}</strong>. Your sales contract is with
            the seller unless marked <strong>Sold by Bonlee</strong>. For your safety, seller phone,
            email, and address are kept private until an order is confirmed.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/shop/${sellerId}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-bold hover:opacity-90 transition"
            >
              <Store className="w-3.5 h-3.5" />
              Visit Seller Shop
            </Link>
            {otherSellersCount > 0 && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {otherSellersCount} other seller{otherSellersCount === 1 ? '' : 's'} also available
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'delivery',
      title: 'Delivery',
      subtitle: deliveryEstimate || 'Delivery fee paid through Bonlee at checkout',
      icon: <Truck className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      body: (
        <div className="space-y-2">
          <p>
            Delivery is fulfilled by the seller. You pay the delivery fee through Bonlee at
            checkout — no extra delivery payment to the seller.
          </p>
          <Link
            to="/delivery"
            className="inline-block text-xs font-bold text-emerald-700 dark:text-emerald-400 underline"
          >
            Read Delivery Policy
          </Link>
        </div>
      ),
    },
    {
      key: 'returns',
      title: 'Returns & Refunds',
      subtitle: 'Eligible for damaged, wrong, or defective items',
      icon: <RotateCcw className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      body: (
        <div className="space-y-2">
          <p>
            If your item arrives damaged, defective, wrong, or not as described, open a dispute
            before marking the order Complete to request a return or refund.
          </p>
          <Link
            to="/returns"
            className="inline-block text-xs font-bold text-emerald-700 dark:text-emerald-400 underline"
          >
            Read Returns & Refunds Policy
          </Link>
        </div>
      ),
    },
    {
      key: 'protection',
      title: 'Buyer Protection / Payment Held',
      subtitle: 'Money held by Bonlee until order is Complete',
      icon: <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />,
      body: (
        <div className="space-y-2">
          <p>
            Pay securely with M-Pesa through Bonlee. Bonlee holds your full payment (product +
            delivery fee) until you mark the order Complete with no open dispute. Bonlee will never ask for your M-Pesa PIN, password, or OTP.
          </p>
          <Link
            to="/payment"
            className="inline-block text-xs font-bold text-emerald-700 dark:text-emerald-400 underline"
          >
            Read Payment & Buyer Protection Policy
          </Link>
        </div>
      ),
    },
    ...(hasWarranty
      ? [
          {
            key: 'warranty' as AccordionKey,
            title: 'Warranty',
            subtitle: warrantyText!.trim(),
            icon: <Award className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
            body: (
              <div className="space-y-2">
                <p>
                  Listed warranty: <strong>{warrantyText!.trim()}</strong>. Covers manufacturing
                  defects under normal use.
                </p>
                <Link
                  to="/warranty"
                  className="inline-block text-xs font-bold text-emerald-700 dark:text-emerald-400 underline"
                >
                  Read Warranty Policy
                </Link>
              </div>
            ),
          },
        ]
      : []),
    {
      key: 'help',
      title: 'Help',
      subtitle: `WhatsApp ${BONLEE_BRAND.phoneDisplay} or email support`,
      icon: <HelpCircle className="w-4 h-4 text-slate-600 dark:text-slate-300" />,
      body: (
        <div className="space-y-2.5">
          <p>Have a question about this item, delivery, or payment? Contact Bonlee Customer Care:</p>
          <div className="flex flex-wrap gap-2">
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp {BONLEE_BRAND.phoneDisplay}
            </a>
            <a
              href={`mailto:${BONLEE_BRAND.email}?subject=${encodeURIComponent(`Question about: ${productTitle}`)}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 transition"
            >
              <Mail className="w-3.5 h-3.5" />
              {BONLEE_BRAND.email}
            </a>
          </div>
        </div>
      ),
    },
  ];

  return (
    <section
      aria-label="Buyer protection and product details"
      className="mt-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden"
    >
      {/* Compact 4-icon trust row */}
      <div className="grid grid-cols-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
        {trustRowItems.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => toggle(item.key)}
            className="flex flex-col items-center justify-center gap-1 py-2.5 px-1 text-[10px] sm:text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer border-r last:border-r-0 border-slate-100 dark:border-slate-800"
          >
            <span className="text-emerald-700 dark:text-emerald-400">{item.icon}</span>
            <span className="leading-tight text-center">{item.label}</span>
          </button>
        ))}
      </div>

      {/* Exact short-text accordions */}
      <div className="divide-y divide-slate-100 dark:divide-slate-800">
        {rows.map((row) => {
          const isOpen = openKey === row.key;
          return (
            <div key={row.key}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggle(row.key)}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 transition cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{row.icon}</span>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-slate-900 dark:text-slate-100">
                      {row.title}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {row.subtitle}
                    </div>
                  </div>
                </div>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-3.5 pb-3.5 pt-0.5 pl-10 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {row.body}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};
