import { packageStrength } from '../catalog-adapters/beer-metadata';
import type { RetailLabel, RetailOffer } from './retail-snapshot';

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();

// Use the original titles. Display names may omit a fruit, vintage or batch.
function recipe(title: string, brewery: string) {
  const declared = packageStrength(title);
  const clean = normalize(declared && declared.abv > 0 ? declared.title : title)
    .replace(/\s+[-–—]\s+somente (?:para )?porto alegre$/, '')
    .replace(/!+(?=\s|$)/g, '')
    .replace(/^(?:lata\s+)?(?:cj\.\s*|cerveja\s+(?:(?:artesanal|brasileira|belga|alema|inglesa|dinamarquesa|escocesa|tcheca)\s+)?)/, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|cl|litros?|l)\b\.?/g, ' ')
    .replace(/\b(?:lata|garrafa|long\s*neck|gfa|lt|ln)\b/g, ' ')
    .replace(/\(((?:19|20)\d{2}|sem gluten|sem alcool)\)/g, '$1')
    .replace(/[\s–—-]+/g, ' ').trim();
  // Match a full producer at one edge only. Keep the rest, including collaborations and recipe qualifiers.
  const brands = brewery === 'imigracao' && imigracaoSeries.test(clean)
    ? ['imigracao 1824', '1824 imigracao', 'imigracao']
    : producerNames.get(brewery) ?? [brewery.replace(/[\s–—-]+/g, ' ')];
  for (const brand of brands) {
    if (clean.endsWith(' (' + brand + ')')) return clean.slice(0, -brand.length - 3);
    if (clean.startsWith(brand + ' ')) return clean.slice(brand.length + 1);
    if (clean.endsWith(' ' + brand)) return clean.slice(0, -brand.length - 1);
  }
  return clean;
}

function bucket<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    const group = groups.get(id) ?? [];
    group.push(item);
    groups.set(id, group);
  }
  return [...groups.values()];
}

// Missing data can join a single consistent group. Never use it to bridge two versions.
const styleAliases: Record<string, string> = {
  'grape ale - italian': 'italian grape ale', 'belgian tripel': 'tripel',
  'pilsener': 'pilsner', 'ipa - new england / hazy': 'hazy ipa',
  'ipa - session': 'session ipa', 'ipa - american': 'american ipa',
  'ipa - imperial / double new england / hazy': 'double hazy ipa',
};
const styleKey = (name: string) => styleAliases[normalize(name)] ?? normalize(name);
const provisional = (x: RetailLabel) => x.rating?.needsReview || x.rating?.statusUntappd === 'revisao';

// Only reviewed producer spellings. A general removal of "Cervejaria" can change the brand.
const breweryAliases = new Map([
  ['cervejaria dortmund', 'dortmund'], ['cervejaria dadiva', 'dadiva'],
  ['cervejaria invicta', 'invicta'], ['la birra cervejaria', 'la birra'],
  ['salvador brewing co.', 'salvador'],
  ...['imigracao', 'campinas', 'hipnose', 'schornstein', 'vinil', 'juan caloto', 'blumenau', 'everbrew',
    'zev', 'octopus', 'araucaria'].map(name => ['cervejaria ' + name, name] as const),
  ['mafiosa cervejaria', 'mafiosa'], ['tarin cervejaria', 'tarin'], ['2cabecas', '2 cabecas'],
  ['cerveja barbarella', 'barbarella'],
  ['spartacus brewing', 'spartacus'], ['infected brewing', 'infected'],
  ['infected brewing co', 'infected'], ['infected brewing co.', 'infected'],
  ['brouwerij de halve maan', 'de halve maan'], ['brooklyn brewery', 'brooklyn'],
  ['seasons craft brewery', 'seasons'], ['molinarius brewing co.', 'molinarius'],
  ['greenhouse brewery', 'greenhouse'], ['green house', 'greenhouse'],
  ["fuller's", 'fullers'], ['all beers conspiracy', 'all beers'],
  ['delirium - huyghe brewery', 'huyghe'], ['schlenkerla ("heller-brau" trum)', 'schlenkerla'],
  ['aecht schlenkerla', 'schlenkerla'], ['dum cervejaria', 'dum'],
]);
// Keep the 1824 marker outside the reviewed ranges. Imperial Stout and Export have conflicting metadata.
const imigracaoSeries = /\b(?:lambic|lager zero carbo|pilsen premium)\b/;
function breweryKey(label: RetailLabel) {
  const producer = normalize(label.brewery ?? '');
  if ((producer === '1824 imigracao' || producer === 'imigracao 1824') && imigracaoSeries.test(normalize(label.name))) return 'imigracao';
  return breweryAliases.get(producer) ?? producer;
}
const producerNames = new Map<string, string[]>();
for (const [alias, producer] of breweryAliases) {
  const names = producerNames.get(producer) ?? [producer];
  names.push(alias.replace(/[\s–—-]+/g, ' '));
  producerNames.set(producer, names.sort((a, b) => b.length - a.length));
}

// Product 64371 explicitly lists 5.6%. Other packs have a different or unknown strength.
export function reviewedPunkStrength(offer: Pick<RetailOffer, 'url' | 'name'>) {
  if (offer.name === 'Cerveja BrewDog Punk IPA Lata 330ml' &&
    offer.url === 'https://www.clubedomalte.com.br/produto/cerveja-brewdog-punk-ipa-lata-330ml-64371') return 5.6;
}

// Correct only the display identity. Preserve the exact source records and fingerprints for audit.
const urquellProducers = new Set(['urquell', 'pilsner urquell', 'plzensky prazdroj', 'sabmiller - plzensky prazdroj']);
function reviewedIdentity(label: RetailLabel) {
  if (!label.brewery || label.edition) return label;
  const producer = normalize(label.brewery);
  const offers = label.presentations.flatMap(p => p.offers);
  if (!offers.length || offers.some(o => o.discoveryExcluded)) return label;
  const [offer] = offers;
  if (producer === 'brewdog' && offers.every(o => recipe(o.name, producer) === 'punk ipa')) {
    return { ...label, name: 'Punk IPA', brewery: 'BrewDog', untappdQuery: 'BrewDog Punk IPA',
      abv: label.abv ?? (offers.length === 1 ? offer.abv ?? reviewedPunkStrength(offer) : null) ?? null };
  }
  if (normalize(label.name) !== 'pilsner urquell' || !offers.every(o => recipe(o.name, '') === 'pilsner urquell')) return label;
  // Hop Door's brand field disagrees with its own product description. The brewery confirms 4.4%.
  // https://www.prazdroj.cz/en/znacka/pilsner-urquell
  const hopDoor = offers.length === 1 && producer === 'dadiva' && offer.name === 'Cerveja - Pilsner Urquell' &&
    offer.url === 'https://www.hopdoor.com.br/por-cervejaria/cerveja-pilsner-urquell' && offer.abv === 4.4;
  if (!hopDoor && !urquellProducers.has(producer)) return label;
  const bierbrau = offers.length === 1 && producer === 'urquell' && offer.name === 'PILSNER URQUELL Lata 473ML' &&
    offer.url === 'https://www.bierbrau.com.br/cervejas/pilsner-urquell-lt-473ml-1740' && offer.abv === 8.2 && label.abv === 8.2;
  if (!bierbrau && label.abv !== 4.4) return label;
  return { ...label, name: 'Pilsner Urquell', brewery: 'Plzeňský Prazdroj', abv: 4.4,
    untappdQuery: 'Plzeňský Prazdroj Pilsner Urquell',
    style: label.style === 'Pilsen' ? 'Pilsner - Czech / Bohemian' : label.style };
}
const styleDescriptors = new Map([
  ...['ipa', 'session ipa', 'double hazy ipa', 'hazy ipa', 'american ipa', 'west coast ipa', 'double west coast ipa',
    'double ipa', 'triple hazy ipa', 'imperial stout', 'american pale ale', 'doppelbock'].map(style => [style, style] as const),
  ['neipa', 'hazy ipa'], ['new england ipa', 'hazy ipa'], ['double neipa', 'double hazy ipa'],
  ['double ne ipa', 'double hazy ipa'], ['double new england ipa', 'double hazy ipa'],
  ['triple new england ipa', 'triple hazy ipa'], ['triple neipa', 'triple hazy ipa'],
  ['dipa', 'double ipa'], ['apa', 'american pale ale'],
]);
// A style is redundant only when the listing itself independently declares that exact style.
function withoutStyle(text: string, family: string) {
  for (const [descriptor, style] of styleDescriptors) {
    if (family === style && text.endsWith(' ' + descriptor)) return text.slice(0, -descriptor.length - 1);
  }
  return text;
}
function recipeName(label: RetailLabel, text: string) {
  const name = normalize(text).replace(/[\s–—-]+/g, ' ');
  if (label.abv === 8.5 && label.style && styleKey(label.style) === 'doppelbock' && breweryKey(label) === 'escafandrista') {
    return name.replace(/^doppel ganger(?= doppelbock$|$)/, 'doppelganger');
  }
  return name;
}

// Compare already compatible groups. Never infer a missing strength or style from the other group.
function equivalentRecipe(group: RetailLabel[], isolated: Set<string>) {
  const first = group[0];
  if (!first.brewery) return first.id;
  const brewery = breweryKey(first);
  const abv = group.find(x => x.abv != null)?.abv;
  const style = group.find(x => x.style)?.style;
  if (abv == null || !style) return first.id;
  const family = styleKey(style);
  const name = withoutStyle(recipeName(first, first.name), family);
  if (!name) return first.id;
  for (const label of group) {
    if (isolated.has(label.id) || withoutStyle(recipeName(label, label.name), family) !== name ||
        (label.abv != null && label.abv !== abv) || (label.style && styleKey(label.style) !== family)) return first.id;
    for (const pack of label.presentations) for (const offer of pack.offers) {
      if (offer.discoveryExcluded || (offer.abv != null && offer.abv !== abv)) return first.id;
      const raw = recipeName(label, recipe(offer.name, brewery));
      if (raw === name) continue;
      if (!raw.startsWith(name + ' ')) return first.id;
      const suffix = raw.slice(name.length + 1);
      const descriptor = suffix.endsWith(' ' + brewery) ? suffix.slice(0, -brewery.length - 1) : suffix;
      // Only a declared style can trail the full label. Keep ingredients, years and batch numbers.
      if (styleDescriptors.get(descriptor) !== family) return first.id;
    }
  }
  return JSON.stringify([brewery, name, first.edition, abv, family]);
}

function compatible(group: RetailLabel[]) {
  const strength = new Set(group.flatMap(x => x.abv == null ? [] : [x.abv]));
  const ids = new Set(group.flatMap(x => x.rating ? [x.rating.beerId] : []));
  const styles = new Set(group.flatMap(x => x.style ? [styleKey(x.style)] : []));
  // A generic IPA is compatible with a single more specific IPA, never two different substyles.
  for (const style of ['ipa', 'stout', 'lager', 'sour', 'porter', 'pilsner', 'tripel']) {
    if ([...styles].some(s => s.endsWith(' ' + style))) styles.delete(style);
  }
  return bucket(group, x => JSON.stringify([
    strength.size > 1 ? x.abv : null,
    ids.size > 1 ? x.rating?.beerId : null,
    styles.size > 1 && x.style ? styleKey(x.style) : null,

  ]));
}

export function consolidateLabels(labels: RetailLabel[], isolated = new Set<string>()) {
  const groups = bucket(labels.map(label => isolated.has(label.id) ? label : reviewedIdentity(label)), label => {
    if (!label.brewery || isolated.has(label.id)) return label.id;
    // Both 5.4% and 5.6% are sold under this name. A stock change must not assign an unknown pack to either.
    if (label.brewery === 'BrewDog' && label.name === 'Punk IPA' && label.abv == null) return label.id;
    const brewery = breweryKey(label);
    const offers = label.presentations.flatMap(p => p.offers);
    if (offers.some(o => o.discoveryExcluded)) return label.id;
    const raw = new Set(offers.map(o => recipe(o.name, brewery)));
    const [single] = raw;
    return raw.size === 1 && single ? JSON.stringify([brewery, single, label.edition]) : label.id;
  });
  const candidates = bucket(groups.flatMap(compatible), group => equivalentRecipe(group, isolated));
  return candidates.flatMap(parts => {
    const members = parts.flat();
    const ids = new Set(members.flatMap(x => x.rating ? [x.rating.beerId] : []));
    return ids.size > 1 || members.some(provisional) ? parts : [members];
  }).map(group => {
    if (group.length === 1) return group[0];
    // A provisional URL stays in the source file for review. It cannot confer a score on a new shop.
    const verified = group.find(x => x.rating && !provisional(x))?.rating;
    const mixed = group.some(provisional) && group.some(x => !x.rating);
    const rank = (x: RetailLabel) => x.rating ? provisional(x) ? 1 : 2 : 0;
    const [main, ...others] = group.sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id));
    const aliases = new Set(main.aliasIds);
    for (const other of others) {
      aliases.add(other.id);
      other.aliasIds?.forEach(id => aliases.add(id));
      main.style ??= other.style;
      main.abv ??= other.abv;
      main.imageUrl ??= other.imageUrl;
      if (other.indexedAt < main.indexedAt) main.indexedAt = other.indexedAt;
      if (other.rating && (!main.rating || (other.rating.verifiedAt ?? Date.parse(other.rating.checkedOn)) >
        (main.rating.verifiedAt ?? Date.parse(main.rating.checkedOn)))) main.rating = other.rating;
      for (const pack of other.presentations) {
        const same = pack.volumeMl && pack.container && main.presentations.find(p =>
          p.volumeMl === pack.volumeMl && p.container === pack.container);
        if (!same) main.presentations.push(pack);
        else {
          (same.aliasIds ??= []).push(pack.id, ...pack.aliasIds ?? []);
          same.offers.push(...pack.offers);
          same.offers.sort((a,b) => Number(b.stock === 'in_stock') - Number(a.stock === 'in_stock') || a.price - b.price);
        }
      }
    }
    if (verified && provisional(main)) main.rating = verified;
    else if (!verified && mixed) delete main.rating;
    aliases.delete(main.id);
    main.aliasIds = [...aliases];
    return main;
  });
}
