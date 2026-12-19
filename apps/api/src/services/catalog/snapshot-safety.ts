import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { catalogDate } from './catalog-clock';
import type { RetailSnapshot, RetailStore } from './retail-history';

// Readers on Windows may lock the destination briefly. Never unlink the live file.
export async function publishFile(temp: string, destination: string, swap = rename, wait = (ms: number) => pause(ms)) {
  for (let attempt = 0; ; attempt++) {
    try {
      await swap(temp, destination);
      return;
    } catch (issue) {
      const code = (issue as NodeJS.ErrnoException).code;
      if (!code || !['EPERM', 'EBUSY', 'EACCES'].includes(code) || attempt >= 7) throw issue;
      await wait(Math.min(1000, 50 * 2 ** attempt));
    }
  }
}

function validate(raw: string): RetailSnapshot {
  const snapshot = JSON.parse(raw) as RetailSnapshot;
  if (snapshot?.schemaVersion !== 2 || !Number.isFinite(Date.parse(snapshot.collectedAt)) ||
    !Array.isArray(snapshot.stores) || !snapshot.stores.length ||
    !snapshot.stores.every(store => typeof store?.listing === 'string' && Array.isArray(store.offers))) {
    throw new Error('Estrutura inválida no catálogo.');
  }
  return snapshot;
}

// Try the last atomic copy and then daily versions. Never change stock timestamps.
export async function recoverSnapshot(path: string): Promise<RetailSnapshot | undefined> {
  const folder = path + '.backups';
  try {
    return validate(await readFile(path, 'utf8'));
  } catch (issue) {
    const absent = (issue as NodeJS.ErrnoException).code === 'ENOENT';
    const files = await readdir(folder).catch(error => {
      if (error.code !== 'ENOENT') throw error;
      return [] as string[];
    });
    const dates = files.filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().reverse();
    if (files.includes('previous.json')) dates.unshift('previous.json');
    if (!dates.length && absent) return undefined;
    for (const file of dates) {
      try {
        const saved = validate(await readFile(join(folder, file), 'utf8'));
        console.warn('Catálogo em recuperação. Versão de', saved.collectedAt);
        return saved;
      } catch {
        continue;
      }
    }
    throw new Error('Catálogo ilegível e sem cópia válida. Publicação suspensa.');
  }
}

// Called under the catalog lease. Never rotate invalid data into a good backup.
export async function preserveSnapshot(folder: string, previous: RetailSnapshot, now = Date.now()) {
  const body = JSON.stringify(previous);
  validate(body);
  await mkdir(folder, { recursive: true });
  const day = catalogDate(now) + '.json';
  const names = (await readdir(folder)).includes(day) ? ['previous.json'] : [day, 'previous.json'];
  for (const name of names) {
    const file = join(folder, name);
    const temp = file + '.' + process.pid + '.tmp';
    try {
      await writeFile(temp, body, { flush: true });
      await publishFile(temp, file);
    } finally {
      await rm(temp, { force: true });
    }
  }
}

export function storeQueue() {
  let tail = Promise.resolve();
  return (save: () => Promise<void>) => {
    const result = tail.then(save);
    // The caller handles this failure. Subsequent stores still need to publish.
    tail = result.catch(() => undefined);
    return result;
  };
}

// A changed storefront can look like a complete scan while returning a small fraction
// of its product URLs. Explicit sold-out observations remain authoritative.
export function suspiciousInventory(old: RetailStore | undefined, incoming: RetailStore) {
  if (!old) return false;
  const prior = old.offers.filter(offer => !offer.missingSince);
  if (!prior.length) return false;
  const observed = new Set(incoming.offers.map(offer => offer.url));
  return !observed.size || (prior.length >= 10 &&
    prior.filter(offer => observed.has(offer.url)).length < prior.length / 2);
}
