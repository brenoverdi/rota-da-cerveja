import { spawn } from 'node:child_process';
import { open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { collectPublicCatalog } from '../services/catalog-adapters/public-catalog';
import { priorityCatalogSources, publicCatalogSources } from '../services/catalog-adapters/retailer-sources';
import { reconcileOffers, indexRetailSnapshot, nightlyStockChanges, type RetailSnapshot, type RetailStore } from '../services/catalog/retail-history';
import { nextCatalogMidnight } from '../services/catalog/catalog-clock';

const output = process.env.ROTA_CATALOG_SNAPSHOT_PATH || resolve(__dirname, '../../../web/src/data/catalog-retail-offers.snapshot.json');
const concurrentStores = 6;
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7).split(',');
const watch = process.argv.includes('--watch');
const nightly = process.argv.includes('--nightly');
const nightlyOnce = process.argv.includes('--nightly-once');
const priority = [...priorityCatalogSources, ...publicCatalogSources.map(source => source.id).filter(id =>
  !priorityCatalogSources.some(first => first === id))];
const selection = priority.flatMap(id => publicCatalogSources.filter(source => source.id === id &&
  (!only || only.includes(id)) && (!source.candidate || (only && !watch))));

async function readPrevious() {
  try {
    return JSON.parse(await readFile(output, 'utf8')) as RetailSnapshot;
  } catch (issue) {
    if ((issue as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw issue;
  }
}

function retryTime(store: RetailStore | undefined) {
  const saved = Date.parse(store?.coverage?.retryAfter ?? '');
  if (Number.isFinite(saved)) return saved;
  return store?.error === 'HTTP 429' ? Date.parse(store.checkedAt ?? '') + 3_600_000 : NaN;
}

async function refresh(sources = selection) {
  const before = await readPrevious();
  const pending = sources.values();
  let success = true;
  let writes = Promise.resolve();
  await Promise.all(Array.from({ length: Math.min(concurrentStores, sources.length) }, async () => {
    // Publish each store as it ends, even when another domain is still crawling.
    for (const source of pending) {
      const last = before?.stores.find(store => store.listing === source.listing);
      const retryAt = retryTime(last);
      if (retryAt > Date.now()) {
        success = false;
        console.log(source.name + ': nova tentativa após ' + new Date(retryAt).toISOString());
        continue;
      }
      const throttled = Boolean(last?.coverage?.retryAfter || last?.coverage?.issueSamples?.some(sample => sample.reason === 'HTTP 429'));
      // Retain results observed during a recent throttled scan. Older observations need a new request.
      const resume = throttled && last ? last.offers.filter(offer => offer.stock !== 'unknown' &&
        Date.now() - Date.parse(offer.observedAt ?? '') <= 2 * 3_600_000) : [];
      const store = await collectPublicCatalog(source, resume).catch(() => undefined);
      if (!store) {
        success = false;
        console.error(source.name + ': falha na coleta. Preservada a última observação.');
        continue;
      }
      success &&= !store.error && store.coverage.status === 'complete';
      writes = writes.then(() => saveStore(store));
      await writes;
      const statedStock = store.offers.filter((offer) => offer.stock !== 'unknown').length;
      console.log(`${store.name}: ${store.coverage.status}, ${store.coverage.listingPages} páginas/arquivos, ${store.coverage.checked}/${store.coverage.candidates} fichas, ${store.offers.length} ofertas, ${statedStock} com estoque informado${store.coverage.detail ? ' - ' + store.coverage.detail : ''}`);
    }
  }));
  return success;
}

async function acquireLock(lease: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await open(lease, 'wx');
    } catch (issue) {
      if ((issue as NodeJS.ErrnoException).code !== 'EEXIST' || attempt >= 20) throw issue;
      await pause(250);
    }
  }
}

async function saveStore(current: Awaited<ReturnType<typeof collectPublicCatalog>>) {
  const temporary = output + '.' + process.pid + '.tmp';
  const lease = process.env.ROTA_CATALOG_LOCK_PATH || output + '.lock';
  const lock = await acquireLock(lease);
  try {
    const previous = await readPrevious();
    const merged = publicCatalogSources.flatMap(({ listing }): RetailStore[] => {
      const old = previous?.stores.find(store => store.listing === listing);
      if (current.listing !== listing) return old ? [old] : [];
      if (old && (old.startedAt ?? old.checkedAt ?? '') > current.startedAt) return [old];
      const complete = !current.error && current.coverage.status === 'complete' &&
        !current.coverage.morePages && !current.coverage.unresolved && current.coverage.checked > 0;
      return [{ ...current, offers: reconcileOffers(old, current.offers, complete, current.startedAt) }];
    });
    const snapshot = indexRetailSnapshot(merged, previous, new Date().toISOString());
    await writeFile(temporary, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
    await rename(temporary, output);
  } finally {
    await lock.close();
    await rm(lease, { force: true });
    await rm(temporary, { force: true });
  }
}

async function main() {
  if (!selection.length || only?.some(id => !selection.some(source => source.id === id))) throw new Error('IDs de loja inválidos no filtro --only.');
  if (nightlyOnce) {
    if (!await runDaily()) process.exitCode = 1;
    return;
  }
  if (nightly) {
    while (true) {
      const runAt = nextCatalogMidnight(Date.now());
      console.log('Próxima coleta diária em ' + new Date(runAt).toISOString() + ' (00:00 em Brasília).');
      await pause(Math.max(0, runAt - Date.now()));
      await runDaily();
    }
  }
  if (!watch) {
    if (!await refresh()) process.exitCode = 1;
    return;
  }
  const minutes = Number(process.env.ROTA_CATALOG_INTERVAL_MINUTES ?? 60);
  if (!Number.isFinite(minutes) || minutes < 15) throw new Error('Use um intervalo de coleta de pelo menos 15 minutos.');
  const interval = minutes * 60_000;
  const previous = await readPrevious();
  let nextFullScan = previous ? Date.parse(previous.collectedAt) + interval : Date.now();
  console.log(`Coleta automática ativa a cada ${minutes} minutos.`);
  while (true) {
    try {
      const snapshot = await readPrevious();
      const nextRetries = selection.flatMap(source => {
        const time = retryTime(snapshot?.stores.find(store => store.listing === source.listing));
        return Number.isFinite(time) ? [{ source, time }] : [];
      });
      const wakeAt = Math.min(nextFullScan, ...nextRetries.map(retry => retry.time));
      console.log('Próxima coleta: ' + new Date(wakeAt).toISOString());
      await pause(Math.max(0, wakeAt - Date.now()));
      const now = Date.now();
      if (now >= nextFullScan) {
        await refresh();
        nextFullScan = Date.now() + interval;
      } else {
        await refresh(nextRetries.filter(retry => retry.time <= now).map(retry => retry.source));
      }
    } catch (issue) {
      console.error('A coleta falhou. Nova tentativa no próximo intervalo.', issue);
      nextFullScan = Date.now() + interval;
      await pause(interval);
    }
  }
}

async function runDaily() {
  const startedAt = new Date().toISOString();
  console.log('Início da rotina diária em ' + startedAt);
  let stockOk = false;
  try {
    const previous = await readPrevious();
    stockOk = await refresh();
    const current = await readPrevious();
    if (current) console.log('Estoque diário: ' + JSON.stringify(nightlyStockChanges(previous, current, startedAt)));
  } catch (issue) {
    console.error('A coleta da madrugada falhou.', issue);
  }
  if (process.argv.includes('--stock-only')) {
    console.log('Fim do estoque diário: ' + JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), stockOk }));
    return stockOk;
  }
  const ratings = resolve(__dirname, '../../../web/dev/catalog-discover-untappd.mjs');
  const ratingsOk = await new Promise<boolean>(done => {
    const processRatings = spawn(process.execPath, [ratings, '--nightly'], { stdio: 'inherit', windowsHide: true });
    processRatings.once('error', () => { console.error('A rotina do Untappd não pôde iniciar.'); done(false); });
    processRatings.once('exit', code => done(code === 0));
  });
  console.log('Fim da rotina diária: ' + JSON.stringify({ startedAt, finishedAt: new Date().toISOString(), stockOk, ratingsOk }));
  return stockOk && ratingsOk;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
