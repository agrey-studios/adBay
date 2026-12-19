import { deleteApp, initializeApp } from 'firebase/app';
import { createUserWithEmailAndPassword, getAuth, GoogleAuthProvider, signOut, updateProfile } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function createUserAccountViaSecondaryAuth(
  email: string,
  password: string,
  displayName: string
): Promise<{ uid: string; email: string }> {
  const secondaryApp = initializeApp(firebaseConfig, `admin-creator-${Date.now()}`);
  const secondaryAuth = getAuth(secondaryApp);
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email.trim(), password);
    if (displayName.trim()) {
      await updateProfile(cred.user, { displayName: displayName.trim() });
    }
    const uid = cred.user.uid;
    const normalizedEmail = cred.user.email || email.trim().toLowerCase();
    await signOut(secondaryAuth);
    return { uid, email: normalizedEmail };
  } finally {
    await deleteApp(secondaryApp).catch(() => {});
  }
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const ALLOWED_UPLOAD_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

async function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read file payload.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read file payload.'));
    reader.readAsDataURL(file);
  });
}

export async function uploadMarketplaceFile(folderPath: string, file: File): Promise<string> {
  if (!ALLOWED_UPLOAD_TYPES.has(file.type)) {
    throw new Error('Only JPEG, PNG, WebP, GIF images or PDF documents are supported.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File exceeds maximum allowed size of 5 MB.');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storageRef = ref(storage, `${folderPath}/${Date.now()}_${safeName}`);
  try {
    await uploadBytes(storageRef, file, { contentType: file.type });
    return await getDownloadURL(storageRef);
  } catch (storageError) {
    // Fallback to live Express backend media storage if Firebase Storage bucket rules/CORS reject
    if (!auth.currentUser) {
      throw storageError;
    }
    const token = await auth.currentUser.getIdToken();
    const dataBase64 = await fileToBase64(file);
    const folder = folderPath.split('/')[0] || 'files';
    const res = await fetch('/api/media/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        fileName: safeName,
        mimeType: file.type,
        dataBase64,
        folder,
      }),
    });
    const json = (await res.json()) as { ok?: boolean; url?: string; message?: string };
    if (!res.ok || !json.ok || !json.url) {
      throw new Error(json.message || 'Could not upload file to storage.');
    }
    return json.url;
  }
}

export async function syncAuthUserProfile(updates: {
  displayName?: string;
  photoURL?: string | null;
}): Promise<void> {
  if (!auth.currentUser) return;
  try {
    const payload: { displayName?: string; photoURL?: string } = {};
    if (updates.displayName && updates.displayName.trim()) {
      payload.displayName = updates.displayName.trim();
    }
    if (updates.photoURL && (updates.photoURL.startsWith('http://') || updates.photoURL.startsWith('https://') || updates.photoURL.startsWith('/'))) {
      payload.photoURL = updates.photoURL.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${updates.photoURL}`
        : updates.photoURL;
    }
    if (Object.keys(payload).length > 0) {
      await updateProfile(auth.currentUser, payload);
    }
  } catch {
    // Non-fatal: Firestore user profile remains authoritative
  }
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

testConnection();
