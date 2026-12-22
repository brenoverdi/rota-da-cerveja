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

// Retail descriptions checked on 2026-12-22. Bind both label IDs and the entire set of
// source fingerprints (URL, original title, photo, brewery, style and ABV). No approximate matches.
type ReviewedSide = [labelId: string, ...sourceFingerprints: string[]];
const reviewedPairs: [abv: number, style: string, left: ReviewedSide, right: ReviewedSide][] = [
  // Flower APA • American Pale Ale, cítrica e floral, 350 ml
  [5.4, 'American Pale Ale',
    ['04cc849e453547d37fde6199',
      '6cb7063a29c0104099a4301f5bb47f3784742f6046beacaa130dec95451740d1'],
    ['d7ccaa26fc79001d2f4ae6ea',
      '6ee9ef8a4c4661fd19c4c6ebccb0f17a17774d69b4621a41089657f1be7928ac']],
  // Locals Only 7 anos • manga, goiaba, pitanga e terpeno
  [5.7, 'Smoothie Sour',
    ['0a7717e65cce777594db0067',
      '6b1c2f7eef0fc6415b6bea9fd47e303c43e15a8fb98c3dca4cf847d147133c3c',
      'dc8b2c5ccac5b43faedada5adc614872daae00619b9bd20366ee7c415b7aa37c'],
    ['b83caeebe1bfa60b04766502',
      'e153db8c3c9ccca17527e88a8d89ff8ae5f6e014fbf6e4f4a2251091327fb60e']],
  // As Promessas de Nikola • Brazilian Amber Lager de 5%
  [5, 'Lager',
    ['0ca1adc78dc1e111335bc484',
      '116baf24e9a644ed4b3488c70a829b792c1d9c64fb53c83dd9338a104c92fb4a'],
    ['a4a2d7f26e3ac277a67532b9',
      'b54cf55675d0b654e27f70fa93e3784a41dbe6683c67302a44a81ecd154fdec8']],
  // Eu Tenho um Plano • APA, referência a Descartes
  [5, 'American Pale Ale',
    ['113ef7990a7e008764b64983',
      '21c1bde5e9e94f04713a45426e6483bff70395499a44852c3c5005bb64b47a4d',
      'b86c5494fe297ed39cb2834476d651b4525bda3ddf2d65d4fda70e033b7420b9'],
    ['14f70ca0ae5a5cce2d6f770f',
      '72caf933177ec3dab9b89c61920334c3f56afdabebd8704d83a67ce46bff497b',
      'cd5e2a2a90c2503e08c0952a9257979a979ca401878bca246b7220018ba46781']],
  // Muddy Boots • Double NEIPA de 473 ml, homenagem às marchas de guerra
  [8, 'Double Hazy IPA',
    ['1a39fe1e3914ed297ef70050',
      '3b4339ef968b0362ca37a2e03690b10eb263a5f924553decda6c9d570c17ed0f'],
    ['e5ca6e1e2a120c23e7644bcf',
      '5247a635bc4c5edfe66cb2c5c4190ec2502091a5ab7450a835d0df8925d36804']],
  // Juicebox • manga, framboesa e tangerina
  [5.5, 'Sour',
    ['264cb26057ca11417a0dad5b',
      '3c5381c213719e22e10c7207257e9ee09d6e1bce39df137214c5fdb5661f8bd3'],
    ['49def2f247d244e2d43c1e4a',
      'c78a711caea4e0dcb32625b135baacef62789866b82ffc06c6fcf7b0a510061c']],
  // Squid Galaxy • café do Sul de Minas, missô e nove maltes
  [10.5, 'Imperial Stout',
    ['42aeef6f80467ad19962ed7a',
      '1008b4d7949e59213264d5e6cd58ef403d327d63f3c68ac3ce08073eba235d3e',
      '2bef569071f6296705e551f04f552394a890a00a50090df4afe510a419821ed0'],
    ['62f0d6c3d6dd1a97ca48e22b',
      'aa574ba364cc4e359d342b61801fabf46a901bbafe3555ea64218b382ba0e9fc']],
  // Sourmind • Berliner Weisse de manga e goiaba, 355 ml
  [4.1, 'Sour',
    ['4ad2ad4ddac8ce87bad40acc',
      '231adca5cf357cb4b422bdc5df1e1c2cec941b931005b1f83e1ded1b8b1b0edc',
      '824a888f5021cb7684b17b4d2442c2f4e9cbe9827966240ed36243cdc3a854c5'],
    ['5a8b7405699f84f3054eb8ce',
      '56d866c391460c8db09aa7a99ee15cb8a898ff4d456529e3cd5064d6bf9c94d6']],
  // Maori Battalion • NZ Pale Ale e homenagem aos guerreiros
  [5.5, 'Pale Ale',
    ['4c8a0d88eefcd08fe28edcdb',
      'ffb7eee9f8f1fa24527064ef00f72850ed94bf583c669a02d8b6f5fa7c327fab'],
    ['e52894191b97a21fc61448af',
      '3a903f7cc129fb6cb91769869c2fef635f4ecc67c2e07954177c1401824f9d45',
      'cd22e798d04afca85e33ca8a97fec03a852cebbb52453e7721bc127b09dc9808']],
  // Austral • Hazy Double IPA de 11 anos
  [8.3, 'Double IPA',
    ['5748e3a6ee2ffe45806b2dc4',
      '651ae72196db66760d0f7fda5d1daab7cd96a2a17252fc88f8e0eed125bd4fd8'],
    ['5f01bb1ed7b8e3b3c342ce25',
      'eb6f586e4da3608bb1a03daca20369e0b218c678098f7cdda76ef842f3290178']],
  // Onça Pintada • Citra, Enigma e Columbus
  [7.6, 'Double West Coast IPA',
    ['03eeeec51332a3aeb41a513e',
      'de691a8a6cbcf3f9b28d60c1211aaff986ec449c3f8d0163889bdc106ca5c169'],
    ['233d9085cacd0156eabe209e',
      '8e5d0ea7b7ed1485bd54cc0efc56c96271cabe2d5f6c3f74112b89da9d7a5f1a']],
  // Hype’n Slaves • morango, pêssego, leite de coco e maple syrup
  [5.8, 'Smoothie Sour',
    ['12b6491cd236219b02abac69',
      '1fcb62ead059c6f470a53e644422c0b667396c8a709bff9245e8fead36268a4f'],
    ['1620d4a9ac16ead506b48e48',
      'bf9cd4f142d72784d047a2091f36fcd993e2325778d043f729814f2b3187b056']],
  // Berry Booster • Imperial Sour de framboesa, morango e amora
  [7.2, 'Sour',
    ['162ad94d08e05231fe705fee',
      'aec104a9ed173ddf24398987daa36f9b0c04b46558b2669ff29d4064f9ffff2c'],
    ['dfca9fccdf7a2797d0346a71',
      '4c35ba38ac4879724dc8643d8a97cd2b71859c4bb3f3e57205a02e6170ccadcd']],
  // Penta 02 • Imperial Porter com café e colaboração com Nave
  [10.5, 'Porter',
    ['50030c40cba731b98d1f9574',
      'dc33b16bacff59088f9f857ed51ea165c0c7346e1808d920f295b0c1f2258e13'],
    ['58df44385eefb8a00f7a1848',
      '181df047ad084602f866a88f8ad36b2242168c7e3c7497d18a41ff1be8c81afc']],
  // Haka • Double Hazy IPA de 8%, Riwaka, sem o anúncio misto da Cerveja Lenta
  [8, 'Double Hazy IPA',
    ['54738e5f7f44b458ef844040',
      'e7fefdb5d751e48efac4f8776876bccc7cdaef5195421352f1c552bcbeb0d6b1'],
    ['c752ccf33d51ba9b26685e51',
      'e94a94aa5715ac07ac969f5e24c97fc33bc7db6586fdf70bc07d68f90620cb37']],
  // Never Ending Story • Imperial Sour de maracujá, manga e pêssego
  [8, 'Sour',
    ['7d05d31028428fce9a56f342',
      'a2a8d04dddd771e3c922279655947a411e6129f2b5b32967c6bf8ee9fd9f6ebf'],
    ['ac8ea0d9766746175592e688',
      '2b860726907cba0526e2462410e96066649c966d385e5415ca3135b11c1a7dcc']],
  // Baden Baden Golden • canela e frutas vermelhas, duas apresentações
  [4.5, 'Golden Ale',
    ['8b0e3eee96d609f74d83f150',
      'a2dbef35a303d3fbbcd690215a05bc4238336bede23afe10a9439be8e792e969'],
    ['9d7632ac32941cde4d9e0800',
      '463a9b96713b47aaa52f2a5031448ae4d79bd9627c9088fcaadcc5fcdf4c8c00']],
  // The Price of the Sun • TDH, Nectaron, Riwaka e Riwaka Hop Kief
  [7, 'Double Hazy IPA',
    ['91c52d52c7e30a8903a59ac5',
      '7028fc0ea97a4f862eefac0aedf358d262d5f7c78568b3df0191c2e3b9f41900'],
    ['f4a5d18f3bfbf502404f0310',
      '266484537749884877006054554dc5d6264a952fa341b1f74200d16dac347052']],
];

function applyReviewedPairs(groups: RetailLabel[][], isolated: Set<string>) {
  const index = new Map(groups.flatMap(group => group.map(label => [label.id, group] as const)));
  for (const [abv, style, left, right] of reviewedPairs) {
    const a = index.get(left[0]);
    const b = index.get(right[0]);
    if (!a?.length || !b?.length || a === b) continue;
    const matches = (group: RetailLabel[], [, ...expected]: ReviewedSide) => {
      if (!group.some(l => l.abv === abv) || !group.some(l => l.style === style)) return false;
      if (group.some(l => isolated.has(l.id) || l.edition != null ||
        (l.abv != null && l.abv !== abv) || (l.style && l.style !== style))) return false;
      const offers = group.flatMap(l => l.presentations.flatMap(p => p.offers));
      if (offers.some(o => o.discoveryExcluded || (o.abv != null && o.abv !== abv))) return false;
      return offers.length === expected.length &&
        offers.map(o => o.sourceFingerprint).sort().every((value, i) => value === expected[i]);
    };
    if (!matches(a, left) || !matches(b, right)) continue;
    // Ratings can veto a conflict but are never evidence that two listings are identical.
    if (new Set([...a, ...b].flatMap(l => l.rating ? [l.rating.beerId] : [])).size > 1) continue;
    a.push(...b);
    b.length = 0;
  }
  return groups.filter(group => group.length);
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
  const resolved = candidates.flatMap(parts => {
    const members = parts.flat();
    const ids = new Set(members.flatMap(x => x.rating ? [x.rating.beerId] : []));
    return ids.size > 1 || members.some(provisional) ? parts : [members];
  });
  return applyReviewedPairs(resolved, isolated).map(group => {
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
