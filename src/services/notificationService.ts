import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { AdminNotification } from '../types/marketplace';

interface NotifyAdminInput {
  actorId: string;
  actorName: string;
  entityType: AdminNotification['entityType'];
  entityId: string;
  title: string;
  body: string;
  link?: string;
}

export async function notifyAdmins(input: NotifyAdminInput): Promise<void> {
  if (!input.actorId) return;
  try {
    await addDoc(collection(db, 'adminNotifications'), {
      actorId: input.actorId.slice(0, 128),
      actorName: (input.actorName || 'Marketplace User').trim().slice(0, 120),
      entityType: input.entityType,
      entityId: (input.entityId || input.actorId).slice(0, 128),
      title: input.title.trim().slice(0, 140),
      body: input.body.trim().slice(0, 500),
      ...(input.link ? { link: input.link.slice(0, 200) } : {}),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Admin notification dispatch skipped:', err);
  }
}
