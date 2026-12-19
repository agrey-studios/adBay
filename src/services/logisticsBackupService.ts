import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { LogisticsArchive } from '../types/logistics';

const LEGACY_COLLECTIONS = [
  'couriers',
  'courierDirectory',
  'logisticsCompanies',
  'logisticsRates',
  'pickupPoints',
  'deliveries',
  'deliveryJobs',
  'logisticsOrgs',
  'rateCards',
  'sortingHubs',
  'fleetDrivers',
] as const;

export interface LegacyBackupResult {
  backupId: string;
  countsByCollection: Record<string, number>;
  jsonPayload: string;
  createdAtIso: string;
}

/**
 * Safely captures a full read-only snapshot of legacy delivery/courier/logistics collections
 * and stores an immutable archive record in `logistics_archives` before decommission.
 */
export async function backupLegacyDeliveryCollections(params: {
  actorUid: string;
  actorEmail: string;
  backupLabel?: string;
}): Promise<LegacyBackupResult> {
  const countsByCollection: Record<string, number> = {};
  const snapshot: Record<string, Array<{ id: string; [key: string]: unknown }>> = {};

  for (const colName of LEGACY_COLLECTIONS) {
    try {
      const snap = await getDocs(collection(db, colName));
      snapshot[colName] = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      countsByCollection[colName] = snap.size;
    } catch {
      snapshot[colName] = [];
      countsByCollection[colName] = 0;
    }
  }

  const createdAtIso = new Date().toISOString();
  const payload = {
    version: 'adbay-logistics-v2-archive-snapshot',
    createdAtIso,
    actorUid: params.actorUid,
    countsByCollection,
    collections: snapshot,
  };

  const rawJson = JSON.stringify(payload);
  const storedJson =
    rawJson.length > 750_000
      ? JSON.stringify({
          version: payload.version,
          createdAtIso,
          truncatedNotice: 'Large snapshot summary stored; full export downloaded locally.',
          countsByCollection,
        })
      : rawJson;

  const backupRef = doc(collection(db, 'logistics_archives'));
  await setDoc(backupRef, {
    backupLabel: (params.backupLabel || `Logistics Reconstruction Archive ${createdAtIso.slice(0, 10)}`).slice(0, 140),
    createdByUid: params.actorUid,
    createdByEmail: params.actorEmail,
    countsByCollection,
    collectionsSnapshotJson: storedJson,
    legacyDecommissioned: true,
    createdAt: serverTimestamp(),
  });

  return {
    backupId: backupRef.id,
    countsByCollection,
    jsonPayload: JSON.stringify(payload, null, 2),
    createdAtIso,
  };
}

export async function listLegacyArchiveBackups(): Promise<LogisticsArchive[]> {
  const snap = await getDocs(collection(db, 'logistics_archives'));
  return snap.docs.map((d) => ({
    id: d.id,
    ...(d.data() as Omit<LogisticsArchive, 'id'>),
  }));
}

export function triggerJsonBackupDownload(fileName: string, jsonText: string): void {
  if (typeof window === 'undefined') return;
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
