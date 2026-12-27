import React, { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FileText,
  Globe,
  HelpCircle,
  LifeBuoy,
  Mail,
  MessageCircle,
  Search,
  Send,
  Share2,
} from 'lucide-react';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useMarketplace } from '../context/MarketplaceContext';
import { SeoHead } from '../components/common/SeoHead';
import { BONLEE_BRAND, buildBonleeWhatsAppUrl } from '../lib/bonleeBrand';
import { BONLEE_POLICY_DOCS, BONLEE_POLICY_VERSION, getBonleePolicyBySlug } from '../data/bonleePolicies';

function sanitizeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

function ContactUsView() {
  const { user, userProfile, siteContent, showToast } = useMarketplace();
  const [name, setName] = useState(userProfile?.displayName || user?.displayName || '');
  const [contactEmailOrPhone, setContactEmailOrPhone] = useState(user?.email || userProfile?.phone || '');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const whatsappRaw = BONLEE_BRAND.phoneDisplay;
  const whatsappHref = buildBonleeWhatsAppUrl('Hello Bonlee Support, I need assistance.');
  const supportEmail = siteContent.contactEmail && siteContent.contactEmail.includes('bonlee')
    ? siteContent.contactEmail
    : BONLEE_BRAND.email;

  const socialHandles = useMemo(() => {
    const items: Array<{ id: string; label: string; handle: string; url: string }> = [];
    const fb = sanitizeExternalUrl(siteContent.socialFacebook);
    if (fb) items.push({ id: 'facebook', label: 'Facebook', handle: '@bonleekenya', url: fb });
    const ig = sanitizeExternalUrl(siteContent.socialInstagram);
    if (ig) items.push({ id: 'instagram', label: 'Instagram', handle: '@bonleekenya', url: ig });
    const tw = sanitizeExternalUrl(siteContent.socialTwitter);
    if (tw) items.push({ id: 'x', label: 'X (Twitter)', handle: '@bonleekenya', url: tw });
    const tt = sanitizeExternalUrl(siteContent.socialTiktok);
    if (tt) items.push({ id: 'tiktok', label: 'TikTok', handle: '@bonleekenya', url: tt });
    const yt = sanitizeExternalUrl(siteContent.socialYoutube);
    if (yt) items.push({ id: 'youtube', label: 'YouTube', handle: '@bonleekenya', url: yt });
    if (whatsappHref) items.push({ id: 'whatsapp', label: 'WhatsApp', handle: whatsappRaw, url: whatsappHref });
    return items;
  }, [siteContent, whatsappHref, whatsappRaw]);

  const inputCls =
    'w-full h-10 px-3 border border-slate-200 dark:border-white/10 rounded-[8px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#171717] dark:focus:border-[#9DFC03]';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    if (cleanSubject.length < 3) {
      setErrorMsg('Please enter a short subject (at least 3 characters).');
      return;
    }
    if (cleanMessage.length < 10) {
      setErrorMsg('Please describe how we can help (at least 10 characters).');
      return;
    }

    if (!user) {
      const mailBody = `From: ${name.trim() || 'Shopper'} (${contactEmailOrPhone.trim() || 'N/A'})\n\n${cleanMessage}`;
      const mailto = `mailto:${supportEmail}?subject=${encodeURIComponent(cleanSubject)}&body=${encodeURIComponent(mailBody)}`;
      window.location.href = mailto;
      setSubmitted(true);
      showToast('Opening your email client to send your message', 'info');
      return;
    }

    setSubmitting(true);
    try {
      const fullMessage = contactEmailOrPhone.trim()
        ? `${cleanMessage}\n\nReply contact: ${contactEmailOrPhone.trim()}`
        : cleanMessage;
      await addDoc(collection(db, 'supportTickets'), {
        userId: user.uid,
        userName: (name.trim() || userProfile?.displayName || user.displayName || 'Bonlee Member').slice(0, 120),
        subject: cleanSubject.slice(0, 160),
        message: fullMessage.slice(0, 2000),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSubmitted(true);
      setSubject('');
      setMessage('');
      showToast('Your message has been sent to Bonlee Support');
    } catch {
      setErrorMsg('Could not send your message right now. Please try WhatsApp or Email Us above.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3 sm:space-y-4">
      <SeoHead
        title="Contact Us | Bonlee"
        description="Contact Bonlee Customer Care via email c-care@bonlee.co.ke or phone/WhatsApp +254 111 296 955."
        canonicalPath="/contact"
      />

      <div className="px-3 sm:px-0 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to Marketplace</span>
        </Link>
        <span className="text-[11.5px] text-slate-500 dark:text-[#A3A3A3]">
          Last updated: {BONLEE_BRAND.lastUpdated} · Version {BONLEE_POLICY_VERSION}
        </span>
      </div>

      {/* Header */}
      <section className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-6 space-y-2 shadow-xs dark:shadow-none">
        <div className="inline-flex items-center gap-2 text-[#15803D] dark:text-[#9DFC03]">
          <LifeBuoy className="w-5 h-5 shrink-0" />
          <span className="text-[11.5px] font-bold uppercase tracking-wider leading-none">
            Bonlee Support Center
          </span>
        </div>
        <h1 className="text-[22px] sm:text-[26px] font-extrabold text-slate-900 dark:text-white leading-tight">
          Contact Us
        </h1>
        <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed">
          Have a question about an order, M-Pesa payment, delivery, or selling on Bonlee? Reach our team directly at <strong>{BONLEE_BRAND.email}</strong> or call/WhatsApp <a href={BONLEE_BRAND.telHref} className="font-semibold underline">{BONLEE_BRAND.phoneDisplay}</a>.
        </p>
      </section>

      {/* WhatsApp Us & Email Us */}
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3 px-0">
        <div className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs dark:shadow-none">
          <div className="space-y-1.5">
            <h2 className="inline-flex items-center gap-2 text-[16px] font-bold text-slate-900 dark:text-white">
              <MessageCircle className="w-5 h-5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
              <span>WhatsApp Us</span>
            </h2>
            <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
              Chat directly with our support desk for quick order and delivery help.
            </p>
            <p className="text-[13.5px] font-bold text-slate-900 dark:text-white tabular-nums">
              {whatsappRaw}
            </p>
          </div>
          {whatsappHref && (
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-[#15803D] hover:bg-[#166534] text-white text-[13px] font-bold transition-colors w-full sm:w-auto"
            >
              <MessageCircle className="w-4 h-4 shrink-0" />
              <span>Chat on WhatsApp</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>
          )}
        </div>

        <div className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-5 flex flex-col justify-between gap-3 shadow-xs dark:shadow-none">
          <div className="space-y-1.5">
            <h2 className="inline-flex items-center gap-2 text-[16px] font-bold text-slate-900 dark:text-white">
              <Mail className="w-5 h-5 text-[#171717] dark:text-[#9DFC03] shrink-0" />
              <span>Email Us</span>
            </h2>
            <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
              Send order details, refund inquiries, or partnership questions anytime.
            </p>
            <p className="text-[13.5px] font-bold text-slate-900 dark:text-white break-all">
              {supportEmail}
            </p>
          </div>
          <a
            href={`mailto:${supportEmail}`}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-[#171717] hover:bg-[#2A2A2A] dark:bg-white dark:hover:bg-slate-200 text-white dark:text-[#171717] text-[13px] font-bold transition-colors w-full sm:w-auto"
          >
            <Mail className="w-4 h-4 shrink-0" />
            <span>Send Email</span>
          </a>
        </div>
      </section>

      {/* Contact Form */}
      <section className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-none">
        <div className="space-y-1">
          <h2 className="inline-flex items-center gap-2 text-[17px] font-bold text-slate-900 dark:text-white">
            <Send className="w-4.5 h-4.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>Contact Form</span>
          </h2>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            {user
              ? 'Send us a message directly — your request will be logged inside your live support tickets.'
              : 'Fill in your message below to send it via email, or sign in to track replies live.'}
          </p>
        </div>

        {submitted ? (
          <div className="p-4 rounded-[8px] bg-emerald-50 dark:bg-[#1DB954]/10 border border-emerald-200 dark:border-[#1DB954]/30 space-y-2">
            <p className="inline-flex items-center gap-2 text-[14px] font-bold text-[#15803D] dark:text-[#9DFC03]">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>Message Sent</span>
            </p>
            <p className="text-[12.5px] text-slate-700 dark:text-[#D4D4D4]">
              {user
                ? 'Our support team has received your inquiry. You can view replies anytime under Help & Support in your account.'
                : 'Your email app was opened with your message addressed to Bonlee Support.'}
            </p>
            <button
              type="button"
              onClick={() => setSubmitted(false)}
              className="text-[12.5px] font-bold text-[#15803D] dark:text-[#9DFC03] hover:underline cursor-pointer"
            >
              Send another message
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                  Email or Phone Number
                </label>
                <input
                  type="text"
                  value={contactEmailOrPhone}
                  onChange={(e) => setContactEmailOrPhone(e.target.value)}
                  placeholder="you@example.com or 07XX XXX XXX"
                  className={inputCls}
                />
              </div>
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Subject *
              </label>
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Order delivery update or M-Pesa payment help"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-[12px] font-semibold text-slate-700 dark:text-[#D4D4D4] mb-1">
                Message *
              </label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us how we can help..."
                className="w-full p-3 border border-slate-200 dark:border-white/10 rounded-[8px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#171717] dark:focus:border-[#9DFC03]"
              />
            </div>
            {errorMsg && (
              <p className="text-[12px] text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-[6px] px-3 py-2">
                {errorMsg}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[8px] bg-[#9DFC03] hover:bg-[#8de600] disabled:opacity-50 text-[#171717] text-[13px] font-extrabold transition-colors cursor-pointer"
              >
                <Send className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Sending...' : 'Send Message'}</span>
              </button>
              {!user && (
                <Link
                  to="/auth"
                  className="text-[12.5px] font-semibold text-[#15803D] dark:text-[#9DFC03] hover:underline"
                >
                  Sign in to track replies live
                </Link>
              )}
            </div>
          </form>
        )}
      </section>

      {/* Open live ticket */}
      <section className="bg-[#171717] text-white border-y sm:border border-[#171717] dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="inline-flex items-center gap-2 text-[15.5px] font-bold text-white">
            <LifeBuoy className="w-5 h-5 text-[#9DFC03] shrink-0" />
            <span>Need order-specific tracking help?</span>
          </h2>
          <p className="text-[12.5px] text-white/75">
            Track live replies and updates directly inside your Bonlee account.
          </p>
        </div>
        <Link
          to="/account?tab=support"
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[8px] bg-[#9DFC03] hover:bg-[#8de600] text-[#171717] text-[13px] font-extrabold transition-colors whitespace-nowrap"
        >
          <LifeBuoy className="w-4 h-4 shrink-0" />
          <span>Open live ticket</span>
        </Link>
      </section>

      {/* Our Social Handles — Directly below Open live ticket */}
      <section className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-6 space-y-3 shadow-xs dark:shadow-none">
        <div className="space-y-1">
          <h2 className="inline-flex items-center gap-2 text-[16px] font-bold text-slate-900 dark:text-white">
            <Share2 className="w-4.5 h-4.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>Our Social Handles</span>
          </h2>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            Follow Bonlee for daily deals, new arrivals, and delivery updates.
          </p>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {socialHandles.map((social) => (
            <a
              key={social.id}
              href={social.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 p-3 rounded-[8px] bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] dark:hover:bg-[#2D2D2D] border border-slate-200 dark:border-white/10 transition-colors"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Globe className="w-4 h-4 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold text-slate-900 dark:text-white truncate">
                    {social.label}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-[#A3A3A3] truncate">
                    {social.handle}
                  </p>
                </div>
              </div>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}

function FaqsView() {
  const { faqs, siteContent } = useMarketplace();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [openId, setOpenId] = useState<string | null>(faqs[0]?.id || null);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(faqs.map((f) => f.category).filter(Boolean)));
    return ['All', ...unique];
  }, [faqs]);

  const filteredFaqs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return faqs.filter((item) => {
      if (activeCategory !== 'All' && item.category !== activeCategory) return false;
      if (q && !`${item.question} ${item.answer} ${item.category}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [faqs, activeCategory, search]);

  return (
    <div className="space-y-3 sm:space-y-4">
      <SeoHead
        title="Frequently Asked Questions | Bonlee"
        description={siteContent.seoDefaultDescription || BONLEE_BRAND.description}
        canonicalPath="/faq"
      />

      <div className="px-3 sm:px-0 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to Marketplace</span>
        </Link>
        <span className="text-[11.5px] text-slate-500 dark:text-[#A3A3A3]">
          Last updated: {BONLEE_BRAND.lastUpdated} · Version {BONLEE_POLICY_VERSION}
        </span>
      </div>

      {/* Header & Search */}
      <section className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-6 space-y-4 shadow-xs dark:shadow-none">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[#15803D] dark:text-[#9DFC03]">
            <HelpCircle className="w-5 h-5 shrink-0" />
            <span className="text-[11.5px] font-bold uppercase tracking-wider leading-none">
              Help Center
            </span>
          </div>
          <h1 className="text-[22px] sm:text-[26px] font-extrabold text-slate-900 dark:text-white leading-tight">
            Frequently Asked Questions
          </h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            Quick answers on orders, M-Pesa held payments, delivery fees, returns, disputes, and selling on Bonlee.
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search questions or keywords..."
            className="w-full h-10 pl-9 pr-3 border border-slate-200 dark:border-white/10 rounded-[8px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#171717] dark:focus:border-[#9DFC03]"
          />
        </div>

        <div className="flex flex-nowrap overflow-x-auto no-scrollbar gap-1.5 pb-0.5">
          {categories.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3 py-1.5 rounded-[7px] text-[12px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#171717] text-[#9DFC03] dark:bg-[#9DFC03] dark:text-[#171717]'
                    : 'bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2E2E2E] text-slate-700 dark:text-[#D4D4D4]'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Accordion Q&A */}
      <section className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] divide-y divide-slate-200 dark:divide-white/10 shadow-xs dark:shadow-none">
        {filteredFaqs.length === 0 ? (
          <div className="p-6 text-center space-y-2">
            <p className="text-[14px] font-bold text-slate-900 dark:text-white">
              No matching questions found
            </p>
            <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
              Try clearing your search or contact our team directly.
            </p>
          </div>
        ) : (
          filteredFaqs.map((item) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id} className="px-4 sm:px-6">
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenId(isOpen ? null : item.id)}
                  className="w-full py-4 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="min-w-0 space-y-1">
                    <span className="inline-block text-[10.5px] font-bold uppercase tracking-wider text-[#15803D] dark:text-[#9DFC03]">
                      {item.category}
                    </span>
                    <p className="text-[14px] sm:text-[14.5px] font-bold text-slate-900 dark:text-white leading-snug">
                      {item.question}
                    </p>
                  </div>
                  <ChevronDown
                    className={`w-4.5 h-4.5 text-slate-500 dark:text-[#A3A3A3] shrink-0 transition-transform ${
                      isOpen ? 'rotate-180 text-[#15803D] dark:text-[#9DFC03]' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <div className="pb-4 pr-6 text-[13px] text-slate-600 dark:text-[#C4C4C4] leading-relaxed whitespace-pre-line">
                    {item.answer}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Bottom Help Prompt */}
      <section className="bg-[#F3F5F2] dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <p className="inline-flex items-center gap-2 text-[14.5px] font-bold text-slate-900 dark:text-white">
            <MessageCircle className="w-4.5 h-4.5 text-[#15803D] dark:text-[#9DFC03] shrink-0" />
            <span>Still have a question?</span>
          </p>
          <p className="text-[12.5px] text-slate-600 dark:text-[#B3B3B3]">
            Our support team is ready to help on WhatsApp, email, or live ticket.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/contact"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] bg-[#171717] text-white dark:bg-[#9DFC03] dark:text-[#171717] text-[12.5px] font-bold"
          >
            <Mail className="w-4 h-4 shrink-0" />
            <span>Contact Us</span>
          </Link>
          <Link
            to="/account?tab=support"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-[8px] border border-slate-300 dark:border-white/15 bg-white dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px] font-semibold"
          >
            <LifeBuoy className="w-4 h-4 shrink-0" />
            <span>Open live ticket</span>
          </Link>
        </div>
      </section>
    </div>
  );
}

export function CmsPageView({ slugOverride }: { slugOverride?: string } = {}) {
  const { slug: paramSlug } = useParams<{ slug: string }>();
  const slug = (slugOverride || paramSlug || '').toLowerCase();
  const { cmsPages, siteContent } = useMarketplace();

  if (slug === 'contact' || slug === 'contact-us') {
    return (
      <div className="w-full px-0 sm:px-6 py-2.5 sm:py-6 sm:max-w-4xl sm:mx-auto">
        <ContactUsView />
      </div>
    );
  }

  if (slug === 'faq' || slug === 'faqs') {
    return (
      <div className="w-full px-0 sm:px-6 py-2.5 sm:py-6 sm:max-w-4xl sm:mx-auto">
        <FaqsView />
      </div>
    );
  }

  const bonleePolicy = getBonleePolicyBySlug(slug);
  if (bonleePolicy) {
    return (
      <div className="w-full px-0 sm:px-6 py-2.5 sm:py-6 sm:max-w-4xl sm:mx-auto space-y-3 sm:space-y-5">
        <SeoHead
          title={`${bonleePolicy.title} | ${BONLEE_BRAND.name}`}
          description={bonleePolicy.metaDescription}
          canonicalPath={bonleePolicy.path}
          breadcrumbs={[
            { name: 'Home', path: '/' },
            { name: bonleePolicy.shortTitle, path: bonleePolicy.path },
          ]}
        />

        <div className="px-3 sm:px-0 flex flex-wrap items-center justify-between gap-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Marketplace</span>
          </Link>
          <span className="text-[11.5px] text-slate-500 dark:text-[#A3A3A3]">
            Last updated: {bonleePolicy.lastUpdated} · Version {bonleePolicy.version}
          </span>
        </div>

        <article className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-8 space-y-5 shadow-xs dark:shadow-none">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-[#15803D] dark:text-[#9DFC03]">
              <FileText className="w-5 h-5 shrink-0" />
              <span className="text-[11.5px] font-bold uppercase tracking-wider leading-none">
                Bonlee Policy
              </span>
            </div>
            <h1 className="text-[22px] sm:text-[26px] font-extrabold text-slate-900 dark:text-white">
              {bonleePolicy.title}
            </h1>
            <p className="text-[13.5px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed">
              {bonleePolicy.summary}
            </p>
          </div>

          {bonleePolicy.sections.length > 1 && (
            <nav
              aria-label="Policy contents"
              className="rounded-[8px] border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#222222] p-3.5 space-y-1.5"
            >
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-[#A3A3A3]">
                Contents
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[12.5px]">
                {bonleePolicy.sections.map((section) => (
                  <li key={section.id}>
                    <a
                      href={`#${section.id}`}
                      className="text-[#15803D] dark:text-[#9DFC03] hover:underline font-medium"
                    >
                      {section.heading}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          )}

          <div className="space-y-5">
            {bonleePolicy.sections.map((section) => (
              <section key={section.id} id={section.id} className="space-y-2 scroll-mt-20">
                <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
                  {section.heading}
                </h2>
                {section.paragraphs.map((p, idx) => (
                  <p
                    key={idx}
                    className="text-[13.5px] text-slate-600 dark:text-[#C4C4C4] leading-relaxed"
                  >
                    {p}
                  </p>
                ))}
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="list-disc pl-5 space-y-1 text-[13.5px] text-slate-600 dark:text-[#C4C4C4]">
                    {section.bullets.map((b, idx) => (
                      <li key={idx}>{b}</li>
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-white/10 space-y-3 text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Customer Care:{' '}
                <a href={`mailto:${BONLEE_BRAND.email}`} className="font-semibold underline">
                  {BONLEE_BRAND.email}
                </a>{' '}
                ·{' '}
                <a href={BONLEE_BRAND.telHref} className="font-semibold underline">
                  {BONLEE_BRAND.phoneDisplay}
                </a>
              </span>
              <a
                href={BONLEE_BRAND.whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#15803D] dark:text-[#9DFC03] font-bold hover:underline"
              >
                WhatsApp Support →
              </a>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-2 border-t border-slate-100 dark:border-white/5 text-[11.5px]">
              {BONLEE_POLICY_DOCS.filter((d) => d.slug !== bonleePolicy.slug).map((d) => (
                <Link
                  key={d.slug}
                  to={d.path}
                  className="hover:text-[#15803D] dark:hover:text-[#9DFC03] hover:underline"
                >
                  {d.shortTitle}
                </Link>
              ))}
            </div>
          </div>
        </article>
      </div>
    );
  }

  const page = cmsPages.find((p) => p.slug === slug);

  if (!page) {
    return (
      <div className="w-full px-0 sm:px-6 py-8 sm:py-12 sm:max-w-3xl sm:mx-auto">
        <div className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-6 sm:p-8 text-center space-y-3 shadow-xs dark:shadow-none">
          <h1 className="text-[20px] font-bold text-slate-900 dark:text-white">Page Not Found</h1>
          <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">
            This informational page may have been unpublished or moved.
          </p>
          <Link
            to="/"
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#1DB954] text-black text-[13px] font-bold rounded-[8px] hover:bg-[#1ed760]"
          >
            Back to Bonlee Home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full px-0 sm:px-6 py-2.5 sm:py-6 sm:max-w-4xl sm:mx-auto space-y-3 sm:space-y-5">
      <SeoHead
        title={page.metaTitle || `${page.title} | Bonlee`}
        description={page.metaDescription || siteContent.seoDefaultDescription || BONLEE_BRAND.description}
        canonicalPath={`/${page.slug}`}
      />

      <div className="px-3 sm:px-0 flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-600 hover:text-slate-900 dark:text-[#B3B3B3] dark:hover:text-white"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Back to Marketplace</span>
        </Link>
        {(page.lastUpdatedDate || page.version) && (
          <span className="text-[11.5px] text-slate-500 dark:text-[#A3A3A3]">
            {page.lastUpdatedDate ? `Last updated: ${page.lastUpdatedDate}` : ''}
            {page.lastUpdatedDate && page.version ? ' · ' : ''}
            {page.version ? `Version ${page.version}` : ''}
          </span>
        )}
      </div>

      <article className="bg-white dark:bg-[#181818] border-y sm:border border-slate-200 dark:border-white/10 rounded-none sm:rounded-[10px] p-4 sm:p-8 space-y-4 shadow-xs dark:shadow-none">
        <div className="inline-flex items-center gap-2 text-[#15803D] dark:text-[#9DFC03]">
          <FileText className="w-5 h-5 shrink-0" />
          <span className="text-[11.5px] font-bold uppercase tracking-wider leading-none">Bonlee Information</span>
        </div>
        <h1 className="text-[22px] sm:text-[24px] font-extrabold text-slate-900 dark:text-white">{page.title}</h1>
        <div className="text-[13.5px] text-slate-600 dark:text-[#B3B3B3] leading-relaxed whitespace-pre-line">
          {page.content}
        </div>
        <div className="pt-4 border-t border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-3 text-[12px] text-slate-500 dark:text-[#B3B3B3]">
          <span>Contact: {BONLEE_BRAND.email} · {BONLEE_BRAND.phoneDisplay}</span>
          <Link to="/contact" className="text-[#15803D] dark:text-[#9DFC03] font-bold hover:underline">
            Contact Support →
          </Link>
        </div>
      </article>
    </div>
  );
}
