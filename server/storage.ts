/**
 * Where the spa's data is kept: small JSON documents in named collections.
 *
 *   DATA_STORE=firestore  Google Cloud Firestore (use on Cloud Run; survives deploys and restarts)
 *   DATA_STORE=file       JSON files in ./data (default; local development only)
 */

import path from 'path';
import { createJsonStore, JsonStore } from './jsonStore';

export interface DataStore {
  kind: 'firestore' | 'file';
  getDoc<T>(collection: string, id: string): Promise<T | null>;
  /** Atomically read, change and save one document. `change` gets null if it doesn't exist yet; it may throw to abort. */
  updateDoc<T>(collection: string, id: string, change: (current: T | null) => T): Promise<T>;
  /** Documents whose string `field` is between `from` and `to`, both included. */
  listDocsInRange<T>(collection: string, field: string, from: string, to: string): Promise<T[]>;
}

const COLLECTION_RE = /^[a-z][a-z0-9_]{0,40}$/;
function checkCollection(name: string) {
  if (!COLLECTION_RE.test(name)) throw new Error(`Invalid collection name "${name}".`);
}

/* ------------------------------------------------------------------ */
/* File backend (local development)                                    */
/* ------------------------------------------------------------------ */

export function createFileStore(dataDir = path.join(process.cwd(), 'data')): DataStore {
  const files = new Map<string, JsonStore<Record<string, any>>>();
  function docFile(collection: string) {
    checkCollection(collection);
    let file = files.get(collection);
    if (!file) {
      file = createJsonStore<Record<string, any>>(path.join(dataDir, `${collection}.json`), () => ({}), collection);
      files.set(collection, file);
    }
    return file;
  }

  return {
    kind: 'file',
    async getDoc(collection, id) {
      return docFile(collection).get()[id] ?? null;
    },
    // Node runs one callback at a time and there is no await between read and write, so this is atomic.
    async updateDoc(collection, id, change) {
      const file = docFile(collection);
      const all = file.get();
      const next = change(all[id] ?? null);
      all[id] = next;
      file.set(all);
      return structuredClone(next);
    },
    async listDocsInRange(collection, field, from, to) {
      return Object.values(docFile(collection).get()).filter((d: any) => {
        const v = d?.[field];
        return typeof v === 'string' && v >= from && v <= to;
      });
    },
  };
}

/* ------------------------------------------------------------------ */
/* Firestore backend (Cloud Run)                                       */
/* ------------------------------------------------------------------ */

/** The Firestore backend, given a client. Separate so it can be tested with a stand-in. */
export function firestoreStoreFromDb(db: any): DataStore {
  return {
    kind: 'firestore',
    async getDoc(collection, id) {
      checkCollection(collection);
      const snap = await db.collection(collection).doc(id).get();
      return snap.exists ? snap.data() : null;
    },
    async updateDoc(collection, id, change) {
      checkCollection(collection);
      const ref = db.collection(collection).doc(id);
      return db.runTransaction(async (tx: any) => {
        const snap = await tx.get(ref);
        const next = change(snap.exists ? snap.data() : null);
        tx.set(ref, next);
        return next;
      });
    },
    async listDocsInRange(collection, field, from, to) {
      checkCollection(collection);
      const snap = await db.collection(collection).where(field, '>=', from).where(field, '<=', to).get();
      return snap.docs.map((d: any) => d.data());
    },
  };
}

export async function openDataStore(): Promise<DataStore> {
  const kind = (process.env.DATA_STORE || 'file').toLowerCase();

  if (kind === 'firestore') {
    // Loaded only when used, so local development doesn't need Google credentials.
    const { Firestore } = await import('@google-cloud/firestore');
    const db = new Firestore({
      ignoreUndefinedProperties: true,
      ...(process.env.FIRESTORE_DATABASE_ID ? { databaseId: process.env.FIRESTORE_DATABASE_ID } : {}),
    });
    const store = firestoreStoreFromDb(db);
    // Fail loudly at startup if Firestore isn't reachable, rather than on the first visitor.
    await store.getDoc('spa_settings', 'content');
    console.log('[storage] Using Firestore. Bookings and settings persist across deploys.');
    return store;
  }

  if (kind !== 'file') {
    throw new Error(`Unknown DATA_STORE "${process.env.DATA_STORE}". Use "firestore" or "file".`);
  }
  if (process.env.K_SERVICE) {
    console.warn('[storage] Running on Cloud Run with local file storage. Bookings and settings will be LOST on every deploy or restart. Set DATA_STORE=firestore.');
  }
  return createFileStore();
}
