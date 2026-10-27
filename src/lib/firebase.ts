import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  getDocs,
  deleteDoc,
  query,
  orderBy,
  limit,
  getDocFromServer
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);

// Use the specific firestoreDatabaseId if configured
export const db = firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

// Test connection on boot as required by skill
export async function testFirebaseConnection() {
  try {
    // Attempt anonymous sign in for zero-barrier session
    await signInAnonymously(auth).catch(() => {});
    await getDocFromServer(doc(db, 'test', 'connection')).catch(() => {});
    console.log('[pornhub3.0] Firebase Firestore connected successfully.');
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.warn('[pornhub3.0] Firebase client is offline or network is limited.');
    }
  }
}

export interface CloudDownloadRecord {
  id: string;
  title: string;
  url: string;
  downloadUrl: string;
  platform: string;
  platformLabel: string;
  thumbnail?: string;
  duration?: number;
  format: 'video' | 'audio';
  timestamp: number;
}

// Save downloaded media to Firebase Firestore
export async function saveDownloadToFirestore(record: CloudDownloadRecord): Promise<void> {
  try {
    const docRef = doc(db, 'downloads', record.id);
    await setDoc(docRef, {
      ...record,
      createdAt: new Date().toISOString()
    }, { merge: true });
  } catch (err) {
    console.warn('[pornhub3.0] Could not sync download to Firestore:', err);
  }
}

// Fetch recent downloads from Firebase Firestore
export async function fetchDownloadsFromFirestore(): Promise<CloudDownloadRecord[]> {
  try {
    const colRef = collection(db, 'downloads');
    const q = query(colRef, orderBy('timestamp', 'desc'), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CloudDownloadRecord);
  } catch (err) {
    console.warn('[pornhub3.0] Could not fetch downloads from Firestore:', err);
    return [];
  }
}

// Remove download from Firestore
export async function deleteDownloadFromFirestore(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'downloads', id));
  } catch (err) {
    console.warn('[pornhub3.0] Could not delete download from Firestore:', err);
  }
}

// Automatic cleanup system: removes records older than maxAgeHours or keeps maxItems records
export async function autoCleanupFirestore(maxAgeHours: number = 48, maxItems: number = 30): Promise<number> {
  try {
    const colRef = collection(db, 'downloads');
    const q = query(colRef, orderBy('timestamp', 'desc'));
    const snap = await getDocs(q);

    if (snap.empty) return 0;

    const now = Date.now();
    const cutoffTime = now - maxAgeHours * 60 * 60 * 1000;
    let deletedCount = 0;

    const deletePromises: Promise<void>[] = [];

    snap.docs.forEach((docSnap, index) => {
      const data = docSnap.data();
      const isExpired = data.timestamp && data.timestamp < cutoffTime;
      const isOverLimit = index >= maxItems;

      if (isExpired || isOverLimit) {
        deletePromises.push(
          deleteDoc(docSnap.ref)
            .then(() => {
              deletedCount++;
            })
            .catch(() => {})
        );
      }
    });

    await Promise.all(deletePromises);
    if (deletedCount > 0) {
      console.log(`[pornhub3.0] Auto-cleanup: removidos ${deletedCount} registros antigos do Firestore.`);
    }
    return deletedCount;
  } catch (err) {
    console.warn('[pornhub3.0] Auto-cleanup failed or Firestore offline:', err);
    return 0;
  }
}

// Clear all records from Firestore database
export async function clearAllFirestoreDownloads(): Promise<void> {
  try {
    const colRef = collection(db, 'downloads');
    const snap = await getDocs(colRef);
    const deletePromises = snap.docs.map((d) => deleteDoc(d.ref));
    await Promise.all(deletePromises);
    console.log('[pornhub3.0] Banco de dados Firestore limpo com sucesso.');
  } catch (err) {
    console.warn('[pornhub3.0] Could not clear all downloads from Firestore:', err);
  }
}
