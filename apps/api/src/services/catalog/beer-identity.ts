import { packageStrength } from '../catalog-adapters/beer-metadata';

// Verified spelling variants of producers in our catalogue. Shop names and importers do not belong here.
const breweryAliases: Record<string, string[]> = {
  '1824 Imigração': [],
  'Al Fero': [], 'Maria Santa': [], Königs: ['Konigs'], 'Herdt Bier': [], Huyghe: [],
  Infected: ['Infected Brewing'],
  'La Birra': [], LayBack: ['LayBack Beer'], 'Dádiva': [], Invicta: [], Blumenau: [],
  Stormy: ['Stormy Brewing'],
  Ignorus: [], Leopoldina: ['Brewine Leopoldina'], 'EH Brewing': [], Trilha: [], ZEV: [], Everbrew: [],
  Geezer: [], Luci: [], Fumaçônica: [], 'Fermentaria Local': [], Japas: [], Tábuas: [],
  Tarantino: [], Dilema: [], 'Ballast Point': [], Adnams: [], Meantime: [], Mikkeller: [],
  Paulaner: ['Paulaner Brauerei'],
  'Seven Hands': ['Cervejaria Seven Hands', 'Seven Hands Brewery', 'Seven Hands Cervejaria Artesanal'],
  'Hocus Pocus': ['Cervejaria Hocus Pocus'],
  Tesla: ['Tesla Cervejaria', 'Cervejaria Tesla'],
  Dogma: ['Cervejaria Dogma'],
  Escafandrista: ['Cervejaria Escafandrista'],
  Kaiserdom: ['Privatbrauerei Kaiserdom', 'Kaiserdom-Privatbrauerei Bamberg'],
  Buckel: ['Cervejaria Monte Buckel'],
  'Old Boys': ['Old Boys Cervejaria'],
  'Mutt Brewery': [],
  'Roleta Russa': [],
  'Doktor Brau': [],
  Robinsons: ['Robinsons Brewery'],
  Schornstein: [],
  Demonho: [],
  Moondri: [],
  Salvador: ['Cervejaria Salvador'],
  Chainsaw: [],
  Bodebrown: [],
  Elementum: [],
  Veterana: ['Veterana Cerveja Artesanal'],
};

const spellings = Object.entries(breweryAliases).flatMap(([display, aliases]) =>
  [display, ...aliases].map(alias => ({ alias, display }))).sort((a, b) => b.alias.length - a.alias.length);
const volume = /(?<![\p{L}\d])\d+(?:[.,]\d+)?\s*(?:m\.?l\.?|cl|litros?|l)(?![\p{L}\d])/giu;
const packageName = /(?:long[\s-]+neck|lata(?:\s+(?:slim|sleek))?|garrafa|growler(?:\s+pet)?)/;
const bottleSuffix = new RegExp('(?:[\\s–—-]+' + packageName.source + '\\b|\\s*\\(\\s*' + packageName.source + '\\s*\\))\\s*$', 'i');
const bottlePrefix = new RegExp('^' + packageName.source + '\\b(?:\\s+de(?!\\p{L}))?[\\s/–—-]+', 'iu');
const bottleAnnotation = new RegExp('\\s*\\(\\s*(?:' + packageName.source + ')?\\s*\\)\\s*', 'gi');
const description = /\s*\((?:smoothie\s+sour|pastry\s+sour|fruit\s+sour)\s*[-–—:]\s*[^()]+\)/gi;
const breakAt = /\s+[-–—]\s+/;
const hazeStyle = /(?:^|\s)(?:(double|triple)\s+)?(?:neipa|hazy ipa)$/i;

const identityCollator = new Intl.Collator('pt-BR', { sensitivity: 'base' });
// Each offer compares its producer with several aliases. Reuse the same locale rules for every comparison.
const matches = (a: string, b: string) => identityCollator.compare(a, b) === 0;
const startsWithBrewery = (value: string, prefix: string) =>
  matches(value.slice(0, prefix.length), prefix) && /^[\s/–—-]|^$/.test(value.slice(prefix.length));

function tidyName(value: string) {
  // The retailer's delivery restriction stays with the offer and is not part of the beer's identity.
  return value.replace(/\s+[-–—]\s+somente\s+(?:para\s+)?(?:porto alegre)\s*$/i, '')
    .replace(volume, '').replace(description, '')
    .replace(bottleAnnotation, ' ')
    .replace(/\s*\(cerveja viva\)\s*$/i, '').trim()
    .replace(bottleSuffix, '').replace(/(?:\s+[-–—/])+\s*$/, '').replace(/\s+/g, ' ').trim();
}

function displayCase(value: string) {
  if (value !== value.toLocaleUpperCase('pt-BR')) return value;
  return value.replace(/\p{L}+/gu, word => /^(?:IPA|NEIPA|APA|ABV|QDH|RIS|PET|[IVXL]+)$/.test(word)
    ? word : word[0] + word.slice(1).toLocaleLowerCase('pt-BR'));
}

function breweryName(value: string) {
  return spellings.find(({ alias }) => matches(value, alias))?.display ?? displayCase(value);
}

export function identifyRetailBeer(title: string, declaredBrewery?: string | null, style?: string | null) {
  const plain = title.trim().replace(/^cj\.\s*/i, '').replace(/^lata\s+(?=cerveja\s)/i, '').replace(/^(?:cerveja|chopp)\s+(?:artesana{1,2}l\s+)?/i, '').replace(/^growler(?:\s+pet)?\s+/i, '');
  const retailTitle = (packageStrength(plain)?.title ?? plain)
    .replace(/\s+(?:lt|gfa|ln|longneck)\s+(?=\d+\s*ml\b)/i, ' ');
  // Some shops put the producer after the package size. Use this only for known producers.
  const tail = /(?:\d+\s*(?:ml|cl|l))\s*[-–—]\s*(.+)$/i.exec(retailTitle);
  const knownTail = tail && spellings.find(({ alias }) => matches(tail[1].trim(), alias));
  const splitTail = knownTail && (!declaredBrewery || matches(breweryName(declaredBrewery), knownTail.display));
  const withoutStrength = tidyName(splitTail ? retailTitle.slice(0, tail.index) : retailTitle);
  const localName = withoutStrength.replace(/^(?:inglesa|brasileira|belga|alemã|dinamarquesa|holandesa|italiana|americana|tcheca)\s+/i, '');
  // Keep a country that's part of the beer name unless it precedes the identified producer.
  const cleaned = localName !== withoutStrength && (declaredBrewery
    ? startsWithBrewery(localName, declaredBrewery)
    : spellings.some(({ alias }) => startsWithBrewery(localName, alias))) ? localName : withoutStrength;
  const producer = declaredBrewery?.trim() || (splitTail ? knownTail.display : null);
  const collaboration = cleaned.split(breakAt, 1)[0].split('/');
  const firstBrewery = spellings.find(({ alias }) => startsWithBrewery(cleaned, alias));
  let brewery = producer ? breweryName(producer) : null;
  let label = cleaned;

  if (collaboration.length === 2 && firstBrewery) {
    const collaborator = spellings.find(({ alias }) => startsWithBrewery(collaboration[1].trim(), alias));
    if (collaborator) {
      brewery = firstBrewery.display + ' / ' + collaborator.display;
      label = cleaned.slice(cleaned.indexOf('/') + 1).trimStart().slice(collaborator.alias.length);
    }
  }
  if (label === cleaned && firstBrewery) {
    brewery = firstBrewery.display;
    label = cleaned.slice(firstBrewery.alias.length);
  } else if (label === cleaned && producer && startsWithBrewery(cleaned, producer)) {
    label = cleaned.slice(producer.length);
  } else if (!brewery && /^(?:cerveja|chopp)\s+/i.test(title.trim())) {
    const [brand, ...rest] = cleaned.split(breakAt);
    if (rest.length && brand && (!style || !matches(brand, style))) {
      brewery = breweryName(brand.trim());
      label = rest.join(' - ');
    }
  }

  label = label.replace(/^[\s–—-]+/, '') || cleaned;
  const pieces = label.split(breakAt);
  if (pieces.length > 1 && !/^#\d+$/.test(pieces[0]) && style && matches(pieces.at(-1)!, style)) pieces.pop();
  const withoutPackaging = tidyName(pieces.join(' - ')).replace(bottlePrefix, '');
  const listedHazeStyle = style?.match(hazeStyle);
  const trailingHazeStyle = withoutPackaging.match(hazeStyle);
  // Strip a retailer's appended style only when it describes the separately listed variant.
  const withoutStyle = listedHazeStyle && trailingHazeStyle?.index &&
    matches(listedHazeStyle[1] ?? '', trailingHazeStyle[1] ?? '')
    ? withoutPackaging.slice(0, trailingHazeStyle.index).trimEnd() : withoutPackaging;
  const name = displayCase(withoutStyle) || cleaned;
  return {
    name,
    brewery,
    untappdQuery: brewery && name ? brewery.replace(/\s*\/\s*/g, ' ') + ' ' + name : null,
  };
}
