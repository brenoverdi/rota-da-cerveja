import { publicCatalogSources } from '../catalog-adapters/retailer-sources';

// This image was supplied as the product photo for many unrelated GRAT Cellars beers.
const reviewedNonProductAssets = new Set([
  'assets.betalabs.net/production/gratcellars/extra_fields/74/phpbheuC71788534831.png',
]);

function imageKey(url: URL) {
  // BETALABS adds a size before the original path. Preserve the underlying asset identity.
  const path = url.hostname === 'assets.betalabs.net'
    ? url.pathname.replace(/^\/(?:fit-in\/)?\d+x\d+(?=\/production\/)/, '')
    : url.pathname;
  // Some CDNs serve unrelated products from one path and identify the actual file in the query.
  const source = url.searchParams.get('src') ?? url.searchParams.get('url');
  return url.hostname + path + (source ? '?' + source : '');
}

const registeredStoreLogos = new Set(publicCatalogSources.flatMap(({ logoUrl }) => {
  try {
    return [imageKey(new URL(logoUrl))];
  } catch {
    return [];
  }
}));

export function retailProductPhoto(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return undefined;
    const key = imageKey(url);
    if (registeredStoreLogos.has(key) || reviewedNonProductAssets.has(key)) return undefined;
    const filename = decodeURIComponent((url.searchParams.get('src') ?? url.pathname).split('/').at(-1) ?? '');
    // Match explicit generic filenames. Suffixes like PrestaShop's large_default are valid renditions.
    if (/^(?:logo(?:tipo)?|favicon|placeholder|default[-_ ]?image|no[-_ ]?(?:image|photo)|sem[-_ ]?(?:foto|imagem)|image[-_ ]?unavailable)(?:[._ -]|$)/i.test(filename)) return undefined;
    return value;
  } catch {
    return undefined;
  }
}
