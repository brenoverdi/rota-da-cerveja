// Repair a lossless UTF-8 misdecode while keeping the original shop value for matching fingerprints.
export function repairRetailText(value: string) {
  if (!/[ÃÂâ]/.test(value)) return value;
  const windowsBytes = new Map(Array.from({ length: 32 }, (_, index) => {
    const byte = 0x80 + index;
    return [new TextDecoder('windows-1252').decode(Uint8Array.of(byte)), byte] as const;
  }));
  const bytes = [...value].map(character => windowsBytes.get(character) ?? character.codePointAt(0)!);
  if (bytes.some(byte => byte > 255)) return value;
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bytes));
    return /[\u0000-\u001f\ufffd]/.test(decoded) ? value : decoded;
  } catch {
    return value;
  }
}

// Match the retailer's own title or specification, starting with the specific styles.
const styles: [RegExp, string][] = [
  [/\b(?:double|imperial) west coast ipa\b/i, 'Double West Coast IPA'],
  [/\brussian imperial stout\b/i, 'Russian Imperial Stout'],
  [/\b(?:english ipa|english india pale ale)\b/i, 'English IPA'],
  [/\bbelgian ipa\b/i, 'Belgian IPA'],
  [/\bblack ipa\b/i, 'Black IPA'],
  [/\bcold ipa\b/i, 'Cold IPA'],
  [/\btriple ipa\b/i, 'Triple IPA'],
  [/\b(?:smoothie sour|sour smoothie)\b/i, 'Smoothie Sour'],
  [/\bvienna lager\b/i, 'Vienna Lager'],
  [/\birish red ale\b/i, 'Irish Red Ale'],
  ...['Red Ale', 'Cream Ale', 'Amber Ale', 'Brown Ale', 'Scotch Ale', 'Strong Ale', 'Blonde Ale',
    'Golden Ale', 'Italian Grape Ale', 'Leichtbier', 'Rauchbier', 'Kellerbier', 'Schwarzbier', 'Eisbock', 'Grisette', 'Gueuze',
    'Lambic', 'Bitter', 'Dunkel', 'Radler', 'Kölsch', 'Weizenbock']
    .map((style): [RegExp, string] => [new RegExp('\\b' + style + '\\b', 'i'), style]),
  [/\b(?:sextuple|s[eê]xtupla)\s+(?:neipa|hazy ipa|new england ipa)\b/i, 'Sextuple Hazy IPA'],
  [/\b(?:triple|tripla)\s+(?:neipa|hazy ipa|new england ipa)\b/i, 'Triple Hazy IPA'],
  [/\b(?:double|dupla|imperial)\s+(?:neipa|hazy ipa|new england ipa)\b/i, 'Double Hazy IPA'],
  [/\b(?:sour\s*ipa|sour\s*neipa)\b/i, 'Sour IPA'],
  [/\b(?:double|dupla|imperial)\s+ipa\b|\bdipa\b/i, 'Double IPA'],
  [/\b(?:hazy ipa|neipa|new england ipa)\b/i, 'Hazy IPA'],
  [/\b(?:session ipa|sessionip[a])\b/i, 'Session IPA'],
  [/\bwest coast ipa\b/i, 'West Coast IPA'],
  [/\bamerican ipa\b/i, 'American IPA'],
  [/\bipa\b|\bindia pale ale\b/i, 'IPA'],
  [/\b(?:imperial stout|imperial pastry stout|ris)\b/i, 'Imperial Stout'],
  [/\boatmeal stout\b/i, 'Oatmeal Stout'],
  [/\b(?:dry stout|irish stout)\b/i, 'Dry Stout'],
  [/\bstout\b/i, 'Stout'],
  [/\bporter\b/i, 'Porter'],
  [/\b(?:double bock|doppelbock)\b/i, 'Doppelbock'],
  [/\bbock\b/i, 'Bock'],
  [/\bstarkbier\b/i, 'Starkbier'],
  [/\b(?:pilsen|pilsner|pilsener)\b/i, 'Pilsen'],
  [/\b(?:weissbier|weizen|hefeweizen|weiss)\b/i, 'Weissbier'],
  [/\b(?:witbier|wit beer)\b/i, 'Witbier'],
  [/\b(?:american pale ale|apa)\b/i, 'American Pale Ale'],
  [/\bpale ale\b/i, 'Pale Ale'],
  [/\b(?:berliner weisse|gose|sour)\b/i, 'Sour'],
  [/\b(?:american premium lager|premium lager)\b/i, 'Premium Lager'],
  [/\b(?:helles|lager)\b/i, 'Lager'],
  [/\bsaison\b/i, 'Saison'],
  [/\b(?:tripel|trippel)\b/i, 'Tripel'],
  [/\bdubbel\b/i, 'Dubbel'],
  [/\bquadrupel\b/i, 'Quadrupel'],
  [/\bbarley\s?wine\b/i, 'Barleywine'],
  [/\baltbier\b/i, 'Altbier'],
];

// Some shops put ABV immediately after the package size. A discount elsewhere in the title
// or multiple percentages make that convention ambiguous, so keep the original text then.
export function packageStrength(title: string) {
  if (title.split('%').length !== 2 || /\b(?:desconto|off|promo[cç][aã]o|cashback)\b/i.test(title)) return;
  const match = /\b(\d{1,2}(?:[.,]\d+)?)\s*%/.exec(title);
  if (!match || /[\d.,]/.test(title[match.index - 1] ?? '')) return;
  const before = title.slice(0, match.index).trimEnd();
  const after = title.slice(match.index + match[0].length).trimStart();
  const followsVolume = /\b\d+(?:[.,]\d+)?\s*(?:ml|cl|l)(?:\s+(?:lata|garrafa|artesanal|puro malte|sem [aá]lcool|sem gl[uú]ten|trapista))*[\s–—-]*$/i.test(before);
  const precedesVolume = /^\d+(?:[.,]\d+)?\s*(?:ml|cl|l)$/i.test(after);
  if (!(followsVolume && !after) && !precedesVolume) return;
  const abv = Number(match[1].replace(',', '.'));
  if (abv <= 25) return { abv, title: (before + ' ' + after).trim() };
}

export function readBeerMetadata(title: string, specification: string) {
  const text = title + '\n' + specification;
  const abvValue = /\b(?:abv|teor alco[oó]lico|gradua[cç][aã]o alco[oó]lica|[aá]lcool)\s*(?:de\s+|[:–-]\s*)?(\d{1,2}(?:[.,]\d+)?)\s*%/i.exec(text)?.[1]
    ?? /\b(\d{1,2}(?:[.,]\d+)?)\s*%\s*(?:ABV|vol\.|(?:de\s+)?(?:teor alco[oó]lico|[aá]lcool)\b)/i.exec(text)?.[1]
    ?? /\bALC\s*%\s*:\s*(\d{1,2}(?:[.,]\d+)?)/i.exec(specification)?.[1];
  const abv = abvValue === undefined ? packageStrength(title)?.abv : Number(abvValue.replace(',', '.'));
  const declaredStyle = /(?:^|\n|\s)(?:estilo|style)\s*[:–-]\s*([^\n]{2,70})/i.exec(specification)?.[1]?.trim()
    ?? /(?:^|\n)(?:estilo|style)\s+([^\n]{2,50})/i.exec(specification)?.[1]?.trim();
  // Some pages put ABV and style in the same opening tasting note instead of separate fields.
  const intro = abvValue === undefined ? '' : specification.trim().slice(0, 100);
  const style = styles.find(([pattern]) => pattern.test(declaredStyle ?? title))?.[1]
    ?? styles.find(([pattern]) => pattern.test(intro))?.[1]
    ?? styles.find(([pattern]) => pattern.test(title))?.[1];
  return {
    ...(abv !== undefined && abv >= 0 && abv <= 100 && { abv }),
    ...(style && { style }),
  };
}

export function isIndividualBeer(title: string): boolean {
  const name = title.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const bundle = /\b(?:kits?|combos?|cestas?|packs?|multi[ -]?packs?|fardos?|bundles?|sextetos?|trios?|duos?)\b|\b(?:caixa|box|conjunto|sortido)\s+(?:com\b|de\b|\d)|^(?:caixa|box)\b/;
  // 'Duvel 666 Garrafa 330ml' is a label, while '6 garrafas' describes a pack.
  const multipleUnits = /\b(?:0*[2-9]|[1-9]\d+)\s*(?:[x×](?=\s*(?:\d|latas?\b|garrafas?\b|un\b))|latas\b|garrafas\b|un(?:id(?:ades?)?)?\b|cervejas?\b|rotulos?\b)/;
  const singularPack = /\b(?:0*[2-9]|[1-9]\d)\s*(?:lata|garrafa)\b/;
  const otherProduct = /^(?:embalage(?:m|ns) (?:para |de )?presente|chaveiros?|assinatura|clube|copos?|tacas?|canecas?|camisetas?|vale[- ]presente|abridores?|growler vazio|curso|degustacao|experiencia)\b|(?:\b(?:acompanha|e)\s+|\+\s*)(?:um\s+)?(?:copo|taca|caneca)\b|\b(?:produto|cerveja)\s+(?:de\s+)?teste\b/;
  const conditional = /\b(?:leve|compre)\s+\d+\s*(?:e\s*)?pague\s+\d+\b/;
  return !bundle.test(name) && !conditional.test(name) && !multipleUnits.test(name) && !singularPack.test(name) && !otherProduct.test(name);
}
