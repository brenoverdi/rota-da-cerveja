import { Router, type Response } from 'express';
import { isIP } from 'node:net';
import { beerDirectory, collections, guidePage, productPage, readSeoCatalog, sitemapPaths } from './use-cases/public-pages';
import { escapeHtml, renderPage, type EditorialPage } from './views/page';

const router = Router();

function publicOrigin() {
  try {
    const url = new URL(process.env.ROTA_PUBLIC_URL ?? '');
    if (url.protocol === 'https:' && url.hostname.includes('.') && !isIP(url.hostname) &&
      !url.hostname.endsWith('.localhost') && !url.username && !url.password) return url.origin;
  } catch {
    // Local previews remain readable without publishing canonical localhost URLs.
  }
}

function sendPage(res: Response, page: EditorialPage | undefined, origin = publicOrigin()) {
  res.set('Cache-Control', 'no-store');
  if (!origin || !page || page.indexable === false) res.set('X-Robots-Tag', 'noindex, follow');
  return res.type('html').status(page ? 200 : 404).send(renderPage(page ?? {
    path: '/cervejas', title: 'Página indisponível', description: 'Encontre outros rótulos, estilos e lojas na Rota da Cerveja.',
    body: '<p><a class="action" href="/cervejas">Ver cervejas</a></p>', indexable: false,
  }, page ? origin : undefined));
}

router.get('/cervejas', async (_req, res) => sendPage(res, beerDirectory(await readSeoCatalog(), 1)));

router.get('/cervejas/pagina/:page', async (req, res) => {
  const page = /^\d{1,5}$/.test(req.params.page) ? Number(req.params.page) : 0;
  if (page === 1) return res.redirect(301, '/cervejas');
  if (!page) return sendPage(res, undefined);
  const entry = beerDirectory(await readSeoCatalog(), page);
  if (entry && req.path !== entry.path) return res.redirect(301, entry.path);
  return sendPage(res, entry);
});

router.get('/cervejas/:slug', async (req, res) => {
  const id = /(?:^|-)([a-f0-9]{24})$/.exec(req.params.slug)?.[1];
  if (!id) return sendPage(res, undefined);
  const origin = publicOrigin();
  const entry = productPage(await readSeoCatalog(), id, origin);
  if (entry && req.path !== entry.path) return res.redirect(301, entry.path);
  return sendPage(res, entry, origin);
});

for (const kind of ['estilos', 'lojas', 'cervejarias'] as const) {
  router.get('/' + kind, async (_req, res) => sendPage(res, collections(await readSeoCatalog(), kind)));
  router.get<{ id: string }>('/' + kind + '/:id', async (req, res) =>
    sendPage(res, collections(await readSeoCatalog(), kind, req.params.id)));
}

router.get('/guias', (_req, res) => sendPage(res, guidePage()));
router.get('/guias/:id', (req, res) => sendPage(res, guidePage(req.params.id, publicOrigin())));

router.get('/robots.txt', (_req, res) => {
  const origin = publicOrigin();
  res.type('text/plain').send(origin
    ? 'User-agent: *\nDisallow: /api/\nSitemap: ' + origin + '/sitemap.xml\n'
    : 'User-agent: *\nDisallow: /\n');
});

router.get('/sitemap.xml', async (_req, res) => {
  const origin = publicOrigin();
  if (!origin) return res.status(404).type('text/plain').send('Sitemap disponível após configuração do domínio público.');
  const paths = ['/', ...sitemapPaths(await readSeoCatalog())];
  return res.set('Cache-Control', 'no-store').type('application/xml').send('<?xml version="1.0" encoding="UTF-8"?>' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
    paths.map(path => '<url><loc>' + escapeHtml(origin + path) + '</loc></url>').join('') + '</urlset>');
});

export default router;
