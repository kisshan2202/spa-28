import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { DataStore, createFileStore, firestoreStoreFromDb } from '../server/storage';
// Minimal stand-in for the Firestore client: collections of docs, where(), transactions.
const data: Record<string, Record<string, any>> = {};
const col = (name: string) => {
  data[name] ||= {};
  const docs = data[name];
  const q = (filters: Array<[string, string, any]>) => ({
    where: (f: string, op: string, v: any) => q([...filters, [f, op, v]]),
    get: async () => ({ docs: Object.values(docs).filter((d) => filters.every(([f, op, v]) => (op === '>=' ? d[f] >= v : d[f] <= v))).map((d) => ({ data: () => structuredClone(d) })) }),
  });
  return {
    doc: (id: string) => ({ id, col: name, get: async () => ({ exists: id in docs, data: () => structuredClone(docs[id]) }), set: async (v: any) => { docs[id] = structuredClone(v); } }),
    where: (f: string, op: string, v: any) => q([[f, op, v]]),
    get: q([]).get,
  };
};
const db = {
  collection: col,
  runTransaction: async (fn: any) => fn({ get: (ref: any) => ref.get(), set: (ref: any, v: any) => { data[ref.col][ref.id] = structuredClone(v); } }),
};
async function checkStore(s: DataStore) {
  assert.equal(await s.getDoc('spa_days', '2026-12-18'), null);
  await s.updateDoc<any>('spa_days', '2026-12-18', (cur) => ({ date: '2026-12-18', bookings: [...(cur?.bookings || []), 1] }));
  await s.updateDoc<any>('spa_days', '2026-12-18', (cur) => ({ date: '2026-12-18', bookings: [...(cur?.bookings || []), 2] }));
  await s.updateDoc<any>('spa_days', '2027-01-05', () => ({ date: '2027-01-05', bookings: [] }));
  assert.deepEqual((await s.getDoc<any>('spa_days', '2026-12-18')).bookings, [1, 2]);
  assert.equal((await s.listDocsInRange('spa_days', 'date', '2026-12-01', '2026-12-31')).length, 1);
  assert.equal((await s.listDocsInRange('spa_days', 'date', '2026-12-01', '2027-01-31')).length, 2);
  await assert.rejects(() => s.getDoc('Bad/Name', 'x'));
  await assert.rejects(() => s.updateDoc('spa_days', '2026-12-18', () => { throw new Error('abort'); }));
  assert.deepEqual((await s.getDoc<any>('spa_days', '2026-12-18')).bookings, [1, 2]);
}

test('Firestore backend', () => checkStore(firestoreStoreFromDb(db)));
test('file backend', () => checkStore(createFileStore(fs.mkdtempSync(path.join(os.tmpdir(), 'spa-store-')))));
