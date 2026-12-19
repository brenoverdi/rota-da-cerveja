import { expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { preserveSnapshot, recoverSnapshot, publishFile, storeQueue, suspiciousInventory } from '../../src/services/catalog/snapshot-safety';

const locked = Object.assign(new Error('locked'), { code: 'EPERM' });
const skip = async () => {};

it('retries a transient Windows lock without deleting the previous snapshot', async () => {
  let tries = 0;
  await publishFile('temp', 'live', async () => { if (++tries < 4) throw locked; }, skip);
  expect(tries).toBe(4);
});

it('bounds retries and allows the next store to publish after persistent failure', async () => {
  let tries = 0;
  const enqueue = storeQueue();
  const first = enqueue(() => publishFile('temp', 'live', async () => { tries++; throw locked; }, skip));
  const next = enqueue(async () => { expect(tries).toBe(8); });
  await expect(first).rejects.toThrow('locked');
  await expect(next).resolves.toBeUndefined();
});

it('does not retry unrelated errors', async () => {
  let tries = 0;
  await expect(publishFile('temp', 'live', async () => { tries++; throw new Error('IO'); }, skip)).rejects.toThrow('IO');
  expect(tries).toBe(1);
});

it('retains the first snapshot of each Brasilia day with its original timestamps', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'rota-backup-'));
  const time = Date.parse('2026-12-19T02:59:00Z');
  const snapshot = { stores: [{ name: 'A', listing: 'a', offers: [] }], schemaVersion: 2, collectedAt: '2026-12-18T02:00:00.000Z' };
  try {
    await preserveSnapshot(folder, snapshot, time);
    const changed = { ...snapshot, collectedAt: '2026-12-18T03:00:00.000Z' };
    await preserveSnapshot(folder, changed, time + 1);
    await preserveSnapshot(folder, changed, time + 60000);
    expect(JSON.parse(await readFile(join(folder, '2026-12-18.json'), 'utf8'))).toEqual(snapshot);
    expect(JSON.parse(await readFile(join(folder, '2026-12-19.json'), 'utf8'))).toEqual(changed);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

it('recovers the latest valid data, then the daily backup, and fails closed if both are corrupt', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'rota-restore-'));
  const file = join(folder, 'live');
  const backups = file + '.backups';
  const snapshot = { stores: [{ name: 'A', listing: 'a', offers: [] }], schemaVersion: 2, collectedAt: '2026-12-18T02:00:00.000Z' };
  const time = Date.parse('2026-12-19T13:00:00Z');
  try {
    expect(await recoverSnapshot(file)).toBeUndefined();
    await preserveSnapshot(backups, snapshot, time);
    await preserveSnapshot(backups, { ...snapshot, collectedAt: '2026-12-18T03:00:00.000Z' }, time);
    expect((await recoverSnapshot(file))?.collectedAt).toBe('2026-12-18T03:00:00.000Z');
    await writeFile(file, '{');
    await writeFile(join(backups, 'previous.json'), JSON.stringify({ ...snapshot, collectedAt: 'invalid' }));
    expect(await recoverSnapshot(file)).toEqual(snapshot);
    await writeFile(join(backups, '2026-12-19.json'), '{}');
    await expect(recoverSnapshot(file)).rejects.toThrow('Publicação suspensa');
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

it('flags missing product pages without suppressing actual sold-out reports', () => {
  const prior = { name: 'A', listing: 'a', offers: Array.from({ length: 10 }, (_, i) =>
    ({ name: 'IPA', url: String(i), price: 20, stock: 'in_stock' as const })) };
  expect(suspiciousInventory(prior, { ...prior, offers: [] })).toBe(true);
  expect(suspiciousInventory(prior, { ...prior, offers: prior.offers.slice(0, 4) })).toBe(true);
  expect(suspiciousInventory(prior, { ...prior, offers: prior.offers.map(o => ({ ...o, stock: 'out_of_stock' })) })).toBe(false);
});
