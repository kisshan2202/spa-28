/** DataStore kept in this browser's localStorage, for the GitHub Pages preview. */

import type { DataStore } from '../server/storage';

const PREFIX = 'spa-demo:';

function read(collection: string): Record<string, any> {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + collection) || '{}');
  } catch {
    return {};
  }
}

export function localStore(): DataStore {
  return {
    kind: 'file',
    async getDoc(collection, id) {
      return read(collection)[id] ?? null;
    },
    async updateDoc(collection, id, change) {
      const all = read(collection);
      const next = change(all[id] ?? null);
      all[id] = next;
      localStorage.setItem(PREFIX + collection, JSON.stringify(all));
      return structuredClone(next);
    },
    async listDocsInRange(collection, field, from, to) {
      return Object.values(read(collection)).filter((d: any) => typeof d?.[field] === 'string' && d[field] >= from && d[field] <= to);
    },
  };
}

/** Forget everything saved in the preview. */
export function resetLocalStore() {
  for (const key of Object.keys(localStorage)) if (key.startsWith(PREFIX)) localStorage.removeItem(key);
}
