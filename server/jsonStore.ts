/**
 * Small JSON file store: keeps the value in memory and writes it to disk
 * atomically (temp file + rename), one write at a time.
 */

import fs from 'fs';
import path from 'path';

export interface JsonStore<T> {
  get(): T;
  set(value: T): void;
  /** Resolves once everything queued so far is on disk. */
  flush(): Promise<void>;
}

export function createJsonStore<T>(filePath: string, makeDefault: () => T, label: string): JsonStore<T> {
  let value: T;
  let writing = false;
  let pending = false;
  let waiters: Array<() => void> = [];

  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    if (fs.existsSync(filePath)) {
      value = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    } else {
      value = makeDefault();
      fs.writeFileSync(filePath, JSON.stringify(value, null, 2), 'utf-8');
    }
  } catch (err) {
    console.error(`CRITICAL: Failed to load ${label} from ${filePath}:`, err);
    value = makeDefault();
  }

  async function write() {
    if (writing) {
      pending = true;
      return;
    }
    writing = true;
    try {
      const tempPath = `${filePath}.tmp`;
      await fs.promises.writeFile(tempPath, JSON.stringify(value, null, 2), 'utf-8');
      await fs.promises.rename(tempPath, filePath);
    } catch (err) {
      console.error(`Error writing ${label} to disk:`, err);
    } finally {
      writing = false;
      if (pending) {
        pending = false;
        write();
      } else {
        const done = waiters;
        waiters = [];
        done.forEach((resolve) => resolve());
      }
    }
  }

  return {
    get: () => structuredClone(value),
    set(next: T) {
      value = structuredClone(next);
      write();
    },
    flush: () =>
      writing || pending ? new Promise<void>((resolve) => waiters.push(resolve)) : Promise.resolve(),
  };
}
