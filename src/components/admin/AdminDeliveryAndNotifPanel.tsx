import React, { useEffect, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Bell, Megaphone, Truck } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useMarketplace } from '../../context/MarketplaceContext';
import {
  loadAdminAnnouncements,
  loadAdminNotificationTemplates,
  type NotificationTemplate,
  saveAdminAnnouncements,
  saveAdminNotificationTemplates,
  type TargetedAnnouncementDraft,
} from '../../lib/notificationsEngine';

interface AdminDeliveryAndNotifPanelProps {
  canConfigure: boolean;
  wpInput: string;
}

export function AdminDeliveryAndNotifPanel({
  canConfigure,
  wpInput,
}: AdminDeliveryAndNotifPanelProps) {
  const { settings, showToast } = useMarketplace();

  const [homeEnabled, setHomeEnabled] = useState(settings.homeDeliveryEnabled !== false);
  const [pickupEnabled, setPickupEnabled] = useState(settings.pickupStationsEnabled !== false);
  const [logisticsEnabled, setLogisticsEnabled] = useState(Boolean(settings.logisticsCompaniesEnabled));
  const [savingModes, setSavingModes] = useState(false);

  const [templates, setTemplates] = useState<NotificationTemplate[]>(() =>
    loadAdminNotificationTemplates()
  );
  const [announcements, setAnnouncements] = useState<TargetedAnnouncementDraft[]>(() =>
    loadAdminAnnouncements()
  );

  // Blank announcement draft (no prefill)
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<TargetedAnnouncementDraft['audience']>('all');
  const [annTarget, setAnnTarget] = useState('');
  const [annLink, setAnnLink] = useState('');
  const [annExpires, setAnnExpires] = useState('');

  useEffect(() => {
    setHomeEnabled(settings.homeDeliveryEnabled !== false);
    setPickupEnabled(settings.pickupStationsEnabled !== false);
    setLogisticsEnabled(Boolean(settings.logisticsCompaniesEnabled));
  }, [
    settings.homeDeliveryEnabled,
    settings.pickupStationsEnabled,
    settings.logisticsCompaniesEnabled,
  ]);

  const handleSaveDeliveryModes = async () => {
    if (!canConfigure) {
      showToast('Permission denied', 'error');
      return;
    }
    setSavingModes(true);
    try {
      await setDoc(
        doc(db, 'settings', 'marketplace'),
        {
          homeDeliveryEnabled: homeEnabled,
          pickupStationsEnabled: pickupEnabled,
          logisticsCompaniesEnabled: logisticsEnabled,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      showToast('Delivery mode toggles updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/marketplace');
    } finally {
      setSavingModes(false);
    }
  };

  const handleUpdateTemplate = (
    id: string,
    patch: Partial<Pick<NotificationTemplate, 'titleTemplate' | 'bodyTemplate' | 'whatsappSmsEnabled'>>
  ) => {
    const next = templates.map((t) => (t.id === id ? { ...t, ...patch } : t));
    setTemplates(next);
  };

  const handleSaveTemplates = () => {
    saveAdminNotificationTemplates(templates);
    showToast('Notification templates saved');
  };

  const handleCreateAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim() || !annBody.trim()) {
      showToast('Title and message are required', 'error');
      return;
    }
    const draft: TargetedAnnouncementDraft = {
      id: `ann_${Date.now()}`,
      title: annTitle.trim(),
      body: annBody.trim(),
      audience: annAudience,
      targetValue: annTarget.trim() || undefined,
      deepLink: annLink.trim() || '/shop',
      expiresAt: annExpires || undefined,
      createdAtMs: Date.now(),
    };
    const next = [draft, ...announcements];
    setAnnouncements(next);
    saveAdminAnnouncements(next);
    setAnnTitle('');
    setAnnBody('');
    setAnnTarget('');
    setAnnLink('');
    setAnnExpires('');
    showToast('Announcement queued');
  };

  const handleDeleteAnnouncement = (id: string) => {
    const next = announcements.filter((a) => a.id !== id);
    setAnnouncements(next);
    saveAdminAnnouncements(next);
  };

  return (
    <div className="space-y-4 max-w-3xl text-[13px]">
      {/* 1. Delivery Mode Controls */}
      <section className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Truck className="w-4 h-4 text-[#1DB954]" />
          <h3 className="text-[14px] font-bold text-[#1D2327] dark:text-white">
            Active Delivery Modes
          </h3>
        </div>
        <p className="text-[12px] text-[#646970] dark:text-[#A0A5AA]">
          Only Home Delivery and Pickup Station are enabled by default. Third-party logistics companies stay hidden while OFF.
        </p>

        <div className="space-y-2">
          <label className="flex items-start justify-between gap-3 p-2.5 rounded-[4px] border border-[#EAEAEA] dark:border-white/10 cursor-pointer">
            <div>
              <p className="font-semibold text-[#1D2327] dark:text-white">Home Delivery</p>
              <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                Door delivery to buyer address based on delivery zone rules.
              </p>
            </div>
            <input
              type="checkbox"
              checked={homeEnabled}
              onChange={(e) => setHomeEnabled(e.target.checked)}
              className="mt-1 accent-[#1DB954]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 p-2.5 rounded-[4px] border border-[#EAEAEA] dark:border-white/10 cursor-pointer">
            <div>
              <p className="font-semibold text-[#1D2327] dark:text-white">Pickup Station</p>
              <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                Drop point collection only with unique pickup code. No logistics company branding.
              </p>
            </div>
            <input
              type="checkbox"
              checked={pickupEnabled}
              onChange={(e) => setPickupEnabled(e.target.checked)}
              className="mt-1 accent-[#1DB954]"
            />
          </label>
          <label className="flex items-start justify-between gap-3 p-2.5 rounded-[4px] border border-[#EAEAEA] dark:border-white/10 cursor-pointer">
            <div>
              <p className="font-semibold text-[#1D2327] dark:text-white">
                Logistics Companies / Courier Door-to-Door (Legacy)
              </p>
              <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
                OFF by default. Keep unchecked to show only Home Delivery and Pickup Station.
              </p>
            </div>
            <input
              type="checkbox"
              checked={logisticsEnabled}
              onChange={(e) => setLogisticsEnabled(e.target.checked)}
              className="mt-1 accent-[#1DB954]"
            />
          </label>
        </div>

        {canConfigure && (
          <button
            type="button"
            disabled={savingModes}
            onClick={handleSaveDeliveryModes}
            className="h-[34px] px-4 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[12.5px] cursor-pointer disabled:opacity-50"
          >
            {savingModes ? 'Saving...' : 'Save Delivery Modes'}
          </button>
        )}
      </section>

      {/* 2. Notification Templates */}
      <section className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#1DB954]" />
            <h3 className="text-[14px] font-bold text-[#1D2327] dark:text-white">
              Notification Templates
            </h3>
          </div>
          {canConfigure && (
            <button
              type="button"
              onClick={handleSaveTemplates}
              className="h-[30px] px-3 bg-[#1DB954] hover:bg-[#19a64b] text-[#051B0C] font-bold rounded-[4px] text-[12px] cursor-pointer"
            >
              Save Templates
            </button>
          )}
        </div>
        <p className="text-[11.5px] text-[#646970] dark:text-[#A0A5AA]">
          Available variables: {'{product}'}, {'{seller}'}, {'{station}'}, {'{pickup_code}'}, {'{area}'}, {'{time}'}, {'{price}'}, {'{old_price}'}, {'{order_id}'}, {'{reason}'}, {'{hours}'}, {'{delivery_summary}'}.
        </p>

        <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="p-2.5 rounded-[4px] border border-[#EAEAEA] dark:border-white/10 space-y-2"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-bold text-[12.5px] text-[#1D2327] dark:text-white">
                  {tpl.label}
                </p>
                <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#646970] dark:text-[#A0A5AA] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={tpl.whatsappSmsEnabled}
                    onChange={(e) =>
                      handleUpdateTemplate(tpl.id, { whatsappSmsEnabled: e.target.checked })
                    }
                    className="accent-[#1DB954]"
                  />
                  <span>WhatsApp / SMS</span>
                </label>
              </div>
              <input
                type="text"
                value={tpl.titleTemplate}
                onChange={(e) =>
                  handleUpdateTemplate(tpl.id, { titleTemplate: e.target.value })
                }
                className={wpInput}
              />
              <textarea
                rows={2}
                value={tpl.bodyTemplate}
                onChange={(e) =>
                  handleUpdateTemplate(tpl.id, { bodyTemplate: e.target.value })
                }
                className={`${wpInput} h-auto py-1.5`}
              />
            </div>
          ))}
        </div>
      </section>

      {/* 3. Targeted Announcements */}
      <section className="bg-white dark:bg-[#181818] border border-[#C3C4C7] dark:border-white/10 rounded-[4px] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Megaphone className="w-4 h-4 text-[#1DB954]" />
          <h3 className="text-[14px] font-bold text-[#1D2327] dark:text-white">
            Targeted Announcements
          </h3>
        </div>
        <form onSubmit={handleCreateAnnouncement} className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              placeholder="Announcement title"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className={wpInput}
            />
            <select
              value={annAudience}
              onChange={(e) =>
                setAnnAudience(e.target.value as TargetedAnnouncementDraft['audience'])
              }
              className={wpInput}
            >
              <option value="all">All Users</option>
              <option value="buyers">Buyers Only</option>
              <option value="sellers">Sellers Only</option>
              <option value="town">Specific Town</option>
              <option value="category">Category Interest</option>
            </select>
          </div>
          {(annAudience === 'town' || annAudience === 'category') && (
            <input
              type="text"
              placeholder={annAudience === 'town' ? 'Town name' : 'Category name'}
              value={annTarget}
              onChange={(e) => setAnnTarget(e.target.value)}
              className={wpInput}
            />
          )}
          <textarea
            rows={2}
            placeholder="Message body"
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            className={`${wpInput} h-auto py-1.5`}
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              placeholder="Deep link (e.g. /deals)"
              value={annLink}
              onChange={(e) => setAnnLink(e.target.value)}
              className={wpInput}
            />
            <input
              type="date"
              value={annExpires}
              onChange={(e) => setAnnExpires(e.target.value)}
              className={wpInput}
            />
          </div>
          {canConfigure && (
            <button
              type="submit"
              className="h-[34px] px-4 bg-[#171717] hover:bg-[#262626] text-[#9DFC03] font-bold rounded-[4px] text-[12.5px] cursor-pointer"
            >
              Queue Announcement
            </button>
          )}
        </form>

        {announcements.length > 0 && (
          <div className="divide-y divide-[#EAEAEA] dark:divide-white/10 pt-2">
            {announcements.map((a) => (
              <div key={a.id} className="py-2 flex items-start justify-between gap-2 text-[12px]">
                <div>
                  <p className="font-bold text-[#1D2327] dark:text-white">
                    {a.title} ({a.audience}
                    {a.targetValue ? `: ${a.targetValue}` : ''})
                  </p>
                  <p className="text-[#646970] dark:text-[#A0A5AA]">{a.body}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteAnnouncement(a.id)}
                  className="text-red-600 hover:underline text-[11.5px] cursor-pointer shrink-0"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
