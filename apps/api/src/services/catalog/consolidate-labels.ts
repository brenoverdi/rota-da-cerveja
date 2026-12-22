import { packageStrength } from '../catalog-adapters/beer-metadata';
import type { RetailLabel } from './retail-snapshot';

const normalize = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Use the original titles. Display names may omit a fruit, vintage or batch.
function recipe(title: string, brewery: string) {
  const declared = packageStrength(title);
  const clean = normalize(declared && declared.abv > 0 ? declared.title : title)
    .replace(/\s+[-–—]\s+somente (?:para )?porto alegre$/, '')
    .replace(/!+(?=\s|$)/g, '')
    .replace(/^(?:lata\s+)?(?:cj\.\s*|cerveja\s+(?:(?:artesanal|brasileira|belga|alema|inglesa|dinamarquesa)\s+)?)/, '')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:ml|cl|litros?|l)\b/g, ' ')
    .replace(/\b(?:lata|garrafa|long\s*neck|gfa|lt|ln)\b/g, ' ')
    .replace(/[\s–—-]+/g, ' ').trim();
  const brand = brewery.replace(/[\s–—-]+/g, ' ');
  if (clean.startsWith(brand + ' ')) return clean.slice(brand.length + 1);
  if (clean.endsWith(' ' + brand)) return clean.slice(0, -brand.length - 1);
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
]);
const styleDescriptors = new Set(['ipa', 'session ipa', 'double neipa', 'double hazy ipa', 'hazy ipa', 'neipa', 'new england ipa']);
const recipeName = (label: RetailLabel) => normalize(label.name).replace(/[\s–—-]+/g, ' ');

// Compare already compatible groups. Never infer a missing strength or style from the other group.
function equivalentRecipe(group: RetailLabel[], isolated: Set<string>) {
  const first = group[0];
  if (!first.brewery) return first.id;
  const original = normalize(first.brewery);
  const brewery = breweryAliases.get(original) ?? original;
  const name = recipeName(first);
  const abv = group.find(x => x.abv != null)?.abv;
  const style = group.find(x => x.style)?.style;
  if (!name || abv == null || !style) return first.id;
  const family = styleKey(style);
  for (const label of group) {
    if (isolated.has(label.id) || recipeName(label) !== name ||
        (label.abv != null && label.abv !== abv) || (label.style && styleKey(label.style) !== family)) return first.id;
    for (const pack of label.presentations) for (const offer of pack.offers) {
      if (offer.discoveryExcluded || (offer.abv != null && offer.abv !== abv)) return first.id;
      const raw = recipe(offer.name, brewery);
      if (raw === name) continue;
      if (!raw.startsWith(name + ' ')) return first.id;
      const suffix = raw.slice(name.length + 1);
      const descriptor = suffix.endsWith(' ' + brewery) ? suffix.slice(0, -brewery.length - 1) : suffix;
      // Only a declared style can trail the full label. Keep ingredients, years and batch numbers.
      if (!styleDescriptors.has(descriptor) || descriptor.replace(/\b(?:neipa|new england ipa)$/, 'hazy ipa') !== family) return first.id;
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
  const groups = bucket(labels, label => {
    if (!label.brewery || isolated.has(label.id)) return label.id;
    const brewery = normalize(label.brewery);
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
    const [main, ...others] = group.sort((a, b) => Number(!!b.rating) - Number(!!a.rating) || a.id.localeCompare(b.id));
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
