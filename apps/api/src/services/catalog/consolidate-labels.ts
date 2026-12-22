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

// Retail descriptions checked on 2026-12-22. Bind label IDs and the entire set of
// source fingerprints (URL, original title, photo, brewery, style and ABV). No approximate matches.
type ReviewedSide = [labelId: string, ...sourceFingerprints: string[]];
type ReviewedListing = ReviewedSide | { missing: 'abv' | 'style'; listing: ReviewedSide };
const reviewedGroups: [abv: number, style: string | null, ...listings: ReviewedListing[]][] = [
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
    ['7754ab8fba7a9db76067bbf0',
      'a3a0c87b19e0a88c47d006a2915d4fd5e631bc2ca89e90341f68634df60bf528'],
    ['91c52d52c7e30a8903a59ac5',
      '7028fc0ea97a4f862eefac0aedf358d262d5f7c78568b3df0191c2e3b9f41900'],
    ['f4a5d18f3bfbf502404f0310',
      '266484537749884877006054554dc5d6264a952fa341b1f74200d16dac347052']],
  // Trooper Run for Your Lives • Brasil Lager, 473 ml, 4,9%
  [4.9, 'Lager',
    { missing: 'style', listing: ['06581758b75de54442d64625',
      '124742df43ff560b9027a9fa1d5694764d63a72e3d358a0ca09f4ec7d8400d74'] },
    ['aadba705dbc4f3f0e94a5509',
      '4953c5facedf0cca9c61c0093d7e1f539ce7c348d4ff4b0e807f406cb55fac94']],
  // Till Death • frutas vermelhas, goiaba, tangerina, sorvete e terpeno Wedding Cake
  [5.5, 'Smoothie Sour',
    { missing: 'abv', listing: ['074a009159c11f13781164ab',
      'd60ff6973ba3fc35ec713b76f81577ecc9c5b9336e9c9f7f3b7b8a71918c7766'] },
    ['419129751eab94d23aa15771',
      '16d01bc76a7731bb20fb005540c7169b8ed487108557db525edc1055716ef718',
      '5f0952cf8f6994fa45692f4e6ab5f2cbc1bf2ad61bf63d24ded1bdcdee259895']],
  // Tesla Fui Convidado • a descrição da segunda loja confirma West Coast Pils de 5,5%, 473 ml
  [5.5, null,
    ['08c63cf1f431cee2206460ca',
      '70e5fa226f7f409169856b65f0ec9c6c1c6ee6008ee7bbe32ccf7d1bcbac5185'],
    { missing: 'abv', listing: ['12a4e139ae58b87262023260',
      '3d531be7bf292dbd22c5b832cd7d6b50a9514107b7fdb169db1caec43f64766b'] }],
  // Bière D'Cigogne • Bière d’Alsace de 5,1%, 473 ml, grafia com pontuação distinta
  [5.1, 'Lager',
    ['0cd82e92f6c8eb06636b826b',
      'aedafe6665096196f7409e873e040851ef4de660dd432b842e0f33dffb5ff757'],
    { missing: 'style', listing: ['32c9f72cdd4bf17e35e8b7c0',
      '62f2f9088d8667b9492d3e21d2f1979b6a2a57956e93debc9d09b8f055a12bcc'] }],
  // Midnight Blues • West Coast Double IPA com Cryo Mosaic, 473 ml
  [8.7, 'Double IPA',
    { missing: 'abv', listing: ['0dbc3499ae228b1e2a8ec7e7',
      '959dc29d9e67b5ae6c8a87c5b58c43570ca66f5df2216932057d718122210db3'] },
    ['ee727d1b24f5d15f542f6f0f',
      '465234fac41f690fd85d6d3448c4d618eecf110d0fc1234a2edb78f059ed6cc4']],
  // Trappistes Rochefort 8 • mesmo número, 9,2% e 330 ml
  [9.2, 'Belgian Strong Dark Ale',
    ['146fabfe5775d60b51de3764',
      '363fc95f0c7358704bbc88c915ae73f65ba61ae94d68c3c454d9cc2067ec9169'],
    { missing: 'style', listing: ['4eaefa8b8f0cdf8b77488d2a',
      'e693434bfd3d73cf68e1f18f8f13b0e69d3910a5eaaa389e7916bbf80570a262'] }],
  // Lupulus Hopera • Belgian IPA, 6%, 330 ml
  [6, 'Belgian IPA',
    ['8e5f9bed76fd07b5c0db48fb',
      'da95cf87fb3a110ddbd894786fb08dd41814f68f9f8e18a515545c1d37d6f745'],
    { missing: 'style', listing: ['bef3fb89144f9cd0bf2244c0',
      'd8efd3b1068ea3f40509b06ac38dd7e534aee50e8d22bb2d771e744f93c0bd07'] }],
  // Gran Reserva 16 • Strong Golden Ale de 16 anos da Dama, 750 ml
  [11.5, 'Golden Ale',
    ['9604f22046247e2a82848e56',
      '0a1747e7ff9120e42bdb96a94617c23a3be80f0fe4a0dca06701ff83aab9c57f'],
    { missing: 'abv', listing: ['c9cd7a21d3441dddfefdc0c5',
      '7ac3bdf3287596f1c5f2cf0d806357da361de4af4acdac47d7f282992e566b5d'] }],
  // Ápice • New England IPA de 6% da Dádiva, 473 ml
  [6, 'Hazy IPA',
    ['ba88a9d4e2fe2544f3eeae97',
      '511a8fbaee8781a4857cdd364b35a44daef5d7f561e0e8470fccd57ea6450300',
      '7703668402e6ddacef72897bacfaadaa2d195a84a7a9b759b14f544e1c999d0a'],
    { missing: 'style', listing: ['fbac2b88159768f9cd7340e9',
      '8275c3956a517a1ca774948af5c8cc02f9509ed11603d9c4c02dfa4b56737ed0'] }],
  // En La Ciudad de la Furia • Juicy Double IPA de 8,7%, 473 ml
  [8.7, 'Double IPA',
    ['0607f05718068458e5c4a504',
      '9dace0b711af8ac2e13736ddd5e427dbfda10331c6839ddc0d4d245b68da820b'],
    ['b27d0ab0e24ea0b3c02dd331',
      'b92759d93cb6b46f698a36e93d3db0d3a528dfdff1db28361ba0b3fc12ea65fa']],
  // Eat It Gringo • mirtilo, banana, laranja e café
  [5.5, 'Sour',
    ['0c061253819fe150a6d691ea',
      '1d4713d8692339268e4c6d9ad206d0a5716b8c78102434c8751a2b083a6561c3'],
    ['db10499202468477ca80cca3',
      '98c38f18b7acffd955a4a71ec8cb1714a09baa4ee11e775c4b4554657ba44a8f']],
  // St. Louis • Gueuze Fond Tradition, 375 ml, 5%
  [5, 'Gueuze',
    ['19d6b8f74d6388df3623016e',
      'a7bc9c9c6b7fad714d1e0c6a323ebe2b58b81d7c3dce64d7bb128be28f828479'],
    ['82c88114329b98ef31c5b8ed',
      'd5adb4a977926e389557f54f1f8735301a0827f3aa55fd7438942431869cce6d']],
  // IPA Todo Dia • Campinas confirma Session IPA, 4,4%, 40 IBU, 355 ml
  [4.4, 'Session IPA',
    ['1d29799ef6b0dadfb8cf4f2f',
      'a98f63427458b7c48e705385007672b89286a0e61821c8a9b9898ead65d7f792'],
    ['35cf1d35f8b471fbb7dbfb12',
      '5a52567af0e92e1a2c4a7d16b15ead8069bfe80a683e53dbf7d7e5c3b300bb3c'],
    ['ef657e8694906ef70fffd419',
      '9f04addc6797649aab0bd123c70e4ccda7b00cd9a7119b2582227b565ca695d2']],
  // Austral 11 Anos • edição de aniversário, Hazy Double IPA de 8,3%, 473 ml
  [8.3, 'Double IPA',
    ['5748e3a6ee2ffe45806b2dc4',
      '651ae72196db66760d0f7fda5d1daab7cd96a2a17252fc88f8e0eed125bd4fd8',
      'eb6f586e4da3608bb1a03daca20369e0b218c678098f7cdda76ef842f3290178'],
    ['eac13e806414b088a071cee7',
      '27256325395587a24bedb681016e656881f1500a6b0bad8bbfca55d8ed7a68d0']],
  // Mercy Denied • Ekuanot, El Dorado e mesma citação nas lojas
  [8, 'Double Hazy IPA',
    ['678ebe3393aaefcb4effdc3f',
      '59a0208708496b7d39a6b10ba094f8db04d8752aef7e73c23753a6b44a8456c8'],
    ['c80274b0b22f3d4a134847e6',
      '003358d5fb07a3c1b9869bb546989acec90273c4169d63a86488606315a3e02d']],
  // El Camino • West Coast Double IPA com Bravo, Centennial e maltes claros
  [8.1, 'Double IPA',
    ['8888e9f777227003c6309257',
      '1e958489096fc1f79b76be704b09ed34199995d69a9e6d1eeccbb7b15e1b9413',
      '49ec3ff4b20e650d23b32ab97de841771ae62838d0db511c2c708f61bf6846d7'],
    ['9349386778d51ae5677ba726',
      '7e6fdeaf13951e1147b390ed4bdf824ab1b055e7f8edf2754b4c5a476633453e']],
  // Morse • caju, pitaya, hibisco e pimenta rosa
  [5, 'Sour',
    ['9f609679f51051eeb387e6b2',
      '07e9eff15d3757819d4299ec9aacf044413399dea1e6c88b67f65e5b29f94ba5',
      'ee543000161545513f995564621bd456fb681a0467f876c4e90e24243e8e2f14'],
    ['e3e5e09f44c45d196ab8b94d',
      '14a0618b1d85963c8482ad2785609f238f7e28d6b2c7e9aa619864cec30f5a17']],
];

function applyReviewedGroups(groups: RetailLabel[][], isolated: Set<string>) {
  const index = new Map(groups.flatMap(group => group.map(label => [label.id, group] as const)));
  for (const [abv, style, ...listings] of reviewedGroups) {
    // Missing metadata is part of the reviewed snapshot, never a wildcard.
    const active = listings.flatMap(entry => {
      const [id, ...expected] = Array.isArray(entry) ? entry : entry.listing;
      const group = index.get(id);
      const missing = Array.isArray(entry) ? null : entry.missing;
      return group?.length ? [{ group, expected, missing }] : [];
    });
    if (active.length < 2 || new Set(active.map(x => x.group)).size !== active.length) continue;
    const matches = active.every(({ group, expected, missing }) => {
      const strength = missing === 'abv' ? null : abv;
      const family = missing === 'style' ? null : style;
      if (!group.some(l => l.abv === strength) || !group.some(l => l.style === family)) return false;
      if (group.some(l => isolated.has(l.id) || l.edition != null ||
        (l.abv != null && l.abv !== strength) || (l.style && l.style !== family))) return false;
      const offers = group.flatMap(l => l.presentations.flatMap(p => p.offers));
      if (offers.some(o => o.discoveryExcluded || (o.abv != null && o.abv !== strength))) return false;
      return offers.length === expected.length &&
        offers.map(o => o.sourceFingerprint).sort().every((value, i) => value === expected[i]);
    });
    if (!matches) continue;
    // Ratings can veto a conflict but are never evidence that two listings are identical.
    const members = active.flatMap(x => x.group);
    if (new Set(members.flatMap(l => l.rating ? [l.rating.beerId] : [])).size > 1) continue;
    const [main, ...others] = active;
    for (const { group } of others) {
      main.group.push(...group);
      group.length = 0;
    }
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
  return applyReviewedGroups(resolved, isolated).map(group => {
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
