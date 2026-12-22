import { expect, it } from 'vitest';
import { consolidateLabels } from '../../src/services/catalog/consolidate-labels';
import { groupRetailOffers, type RetailLabel, type RetailOffer } from '../../src/services/catalog/retail-snapshot';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';

function label(id: string, name: string, abv: number | null = 5): RetailLabel {
  const offer = { id, name, stock: 'in_stock', price: 12 } as RetailOffer;
  return { id, name: 'Teste', brewery: 'Casa', abv, style: 'IPA', edition: null, indexedAt: '2026-12-01',
    presentations: [{ id, volumeMl: 350, container: 'Lata', offers: [offer] }] };
}

it('keeps every offer and package alias, regardless of retailer syntax', () => {
  const a = label('a', 'Lata Cerveja Casa Teste 350 ml');
  const b = label('b', 'Cj. Casa - Teste Lt 350ml');
  const c = label('c', 'Teste 330ml Longneck - Casa');
  c.presentations[0].volumeMl = 330;
  c.presentations[0].container = 'Garrafa';
  const result = consolidateLabels([b, a, c]);
  expect(result).toHaveLength(1);
  expect(result[0].presentations).toHaveLength(2);
  expect(result[0].presentations[0].aliasIds).toEqual(['b']);
  expect(result[0].presentations.flatMap(p => p.offers.map(o => o.id)).sort()).toEqual(['a', 'b', 'c']);
  expect(result[0].aliasIds).toEqual(['b', 'c']);
});

it('does not bridge conflicting strengths using an unknown one', () => {
  expect(consolidateLabels([4.6, null, 3.8].map((v,i) => label(String(i), 'Casa Teste', v)))).toHaveLength(3);
});

it('recognizes the same producer at either end of a retail title without bridging Punk IPA editions', () => {
  const nono = () => ({ ...label('nono', 'Cerveja Escocesa BrewDog Punk IPA Lata 500ml', 5.4),
    name: 'Escocesa BrewDog Punk IPA', brewery: 'BrewDog' });
  const bier = () => ({ ...label('bier', 'PUNK IPA (BREWDOG) Lata 335ML', null),
    name: 'Punk IPA (Brewdog)', brewery: 'Brewdog' });
  const merged = consolidateLabels([nono(), { ...bier(), abv: 5.4 }]);
  expect(merged).toHaveLength(1);
  expect(merged[0]).toMatchObject({ name: 'Punk IPA', brewery: 'BrewDog', abv: 5.4 });
  const unknown = consolidateLabels([nono(), bier()]);
  expect(unknown).toHaveLength(2);
  expect(unknown.find(l => l.id === 'bier')).toMatchObject({ name: 'Punk IPA', brewery: 'BrewDog', abv: null });
  expect(consolidateLabels([nono(), bier(), { ...label('old', 'Brewdog Punk IPA Lt 330ml', 5.6),
    brewery: 'BrewDog', name: 'Punk IPA' }])).toHaveLength(3);
  for (const variant of ['(Manga)', '(BrewDog 2024)', 'Sem Álcool', 'Batch 2', '#1']) {
    const b = { ...bier(), abv: 5.4 };
    b.presentations[0].offers[0].name = 'BrewDog Punk IPA ' + variant;
    expect(consolidateLabels([nono(), b])).toHaveLength(2);
  }
});

it('matches only Pilsner Urquell under the reviewed producer names and preserves the verified rating', () => {
  const rating = { beerId: 37936, source: 'https://untappd.com/beer/37936', score: 3.38, count: 100, checkedOn: '2026-12-22' };
  const beer = (id: string, brewery: string, abv = 4.4) => ({
    ...label(id, 'PILSNER URQUELL Lata 473ML', abv), brewery, name: 'Pilsner Urquell', style: 'Pilsen',
  });
  const confirmed = () => ({ ...beer('c', 'Plzeňský Prazdroj'), style: 'Pilsner - Czech / Bohemian', rating });
  const provisional = { ...beer('a', 'Urquell'), rating: { ...rating, score: 4.11, needsReview: true, checkedOn: '2026-12-23' } };
  const result = consolidateLabels([provisional, beer('b', 'Pilsner Urquell'), confirmed()]);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ id: 'c', brewery: 'Plzeňský Prazdroj', rating });
  expect(result[0].aliasIds?.sort()).toEqual(['a', 'b']);
  expect(consolidateLabels([confirmed(), beer('d', 'Urquell', 8.2)])).toHaveLength(2);
  expect(consolidateLabels([confirmed(), beer('e', 'Outro')])).toHaveLength(2);
  expect(consolidateLabels([confirmed(), { ...beer('f', 'Urquell'), edition: '2026' }])).toHaveLength(2);
  expect(consolidateLabels([confirmed(), beer('g', 'Urquell')], new Set(['g']))).toHaveLength(2);
});

it('uses the strength listed by Clube do Malte only for the exact Punk IPA listing with no ABV', () => {
  const url = 'https://www.clubedomalte.com.br/produto/cerveja-brewdog-punk-ipa-lata-330ml-64371';
  const beer = (id: string, abv: number | null, link = url) => {
    const l = { ...label(id, 'Cerveja BrewDog Punk IPA Lata 330ml', abv), brewery: 'BrewDog', name: 'Punk IPA' };
    l.presentations[0].offers[0].url = link;
    return l;
  };
  const result = consolidateLabels([beer('a', null), beer('b', 5.6, 'b'), beer('c', 5.4, 'c'), beer('d', null, 'd')]);
  expect(result).toHaveLength(3);
  expect(result.find(l => l.id === 'a')).toMatchObject({ abv: 5.6, aliasIds: ['b'] });
  expect(result.find(l => l.id === 'd')?.abv).toBeNull();
  expect(consolidateLabels([beer('e', 5.4)])[0].abv).toBe(5.4);
});

it('cannot infer the edition of the Bierbrau listing from the Untappd candidate itself', () => {
  const url = 'https://www.bierbrau.com.br/cervejas/punk-ipa-brewdog-lt-335ml-2390';
  const shop = publicCatalogSources.find(s => new URL(s.listing).origin === new URL(url).origin)!;
  const offer = { name: 'PUNK IPA (BREWDOG) Lata 335ML', url, brewery: 'BREWDOG', price: 43, stock: 'in_stock' as const };
  const snapshot = { schemaVersion: 2, collectedAt: '2026-12-22T00:00:00Z',
    stores: [{ name: shop.name, listing: shop.listing, offers: [offer] }] };
  const candidate = { beerId: 5702, beerName: 'Punk IPA', brewery: 'BrewDog', source: 'https://untappd.com/beer/5702',
    score: 3.7, count: 100, checkedOn: '2026-12-22', statusUntappd: 'confirmada' as const, offerName: offer.name, abv: 5.4 };
  const [unconfirmed] = groupRetailOffers(snapshot, {}, { [url]: candidate });
  expect(unconfirmed).toMatchObject({ name: 'Punk IPA', abv: null, rating: { needsReview: true, statusUntappd: 'revisao' } });
  const [confirmed] = groupRetailOffers({ ...snapshot,
    stores: [{ ...snapshot.stores[0], offers: [{ ...offer, abv: 5.4 }] }] }, {}, { [url]: candidate });
  expect(confirmed).toMatchObject({ name: 'Punk IPA', abv: 5.4, rating: { statusUntappd: 'confirmada' } });
});

it('limits the Urquell corrections to the two reviewed listings and keeps the original evidence', () => {
  const listing = (id: string, name: string, brewery: string, abv: number, url: string) => {
    const l = { ...label(id, name, abv), name: 'Pilsner Urquell', brewery, style: 'Pilsen' };
    Object.assign(l.presentations[0].offers[0], { url, abv, sourceFingerprint: id });
    return l;
  };
  const bier = 'https://www.bierbrau.com.br/cervejas/pilsner-urquell-lt-473ml-1740';
  const hop = 'https://www.hopdoor.com.br/por-cervejaria/cerveja-pilsner-urquell';
  const original = listing('a', 'PILSNER URQUELL Lata 473ML', 'Urquell', 8.2, bier);
  const result = consolidateLabels([original, listing('b', 'Cerveja - Pilsner Urquell', 'Dádiva', 4.4, hop)]);
  expect(result).toHaveLength(1);
  expect(result[0]).toMatchObject({ brewery: 'Plzeňský Prazdroj', abv: 4.4 });
  expect(result[0].presentations[0].offers[0]).toMatchObject({ url: bier, abv: 8.2, sourceFingerprint: 'a' });
  for (const other of [
    listing('c', 'PILSNER URQUELL Lata 473ML', 'Urquell', 8.2, bier + '-other'),
    listing('d', 'PILSNER URQUELL Lata 473ML', 'Urquell', 6.0, bier),
    listing('e', 'PILSNER URQUELL #2 Lata 473ML', 'Urquell', 8.2, bier),
    listing('f', 'Cerveja - Pilsner Urquell', 'Dádiva', 4.4, hop + '-other'),
  ]) expect(consolidateLabels([other])[0]).toBe(other);
});

it('keeps recipe markers even when the display name is the same', () => {
  const variants = ['', '2024', '2025', '#1', '#2', '0,0% 350ml', 'Sem Glúten', 'Manga', 'Goiaba', 'Batch 4'];
  expect(consolidateLabels(variants.map((v,i) => label(String(i), 'Casa Teste ' + v)))).toHaveLength(variants.length);
});

it('does not propagate an unconfirmed score across shops or join conflicting beer IDs', () => {
  const a = label('a', 'Casa Teste');
  a.rating = { beerId: 1, source: 'https://untappd.com/beer/1', score: 4, count: 50, checkedOn: '2026-12-01', needsReview: true };
  const b = label('b', 'Casa Teste');
  b.rating = { ...a.rating, beerId: 2 };
  expect(consolidateLabels([a,b])).toHaveLength(2);
  const merged = consolidateLabels([a,label('c', 'Casa Teste')]);
  expect(merged).toHaveLength(1);
  expect(merged[0].rating).toBeUndefined();
});

it('matches reviewed producer spellings with the same full recipe, strength and style', () => {
  const a = { ...label('a', 'Cerveja Dortmund Pils 600ml', 4.5), brewery: 'Dortmund', name: 'Pils', style: 'Premium Lager' };
  const b = { ...label('b', 'Cerveja Dortmund Pils 600ml', 4.5), brewery: 'Cervejaria Dortmund', name: 'Pils', style: 'Premium Lager',
    rating: { beerId: 273459, source: 'https://untappd.com/beer/273459', score: 3.7, count: 100, checkedOn: '2026-12-22' } };
  const result = consolidateLabels([a, b]);
  expect(result).toHaveLength(1);
  expect(result[0].id).toBe('b');
  expect(result[0].aliasIds).toContain('a');
  expect(result[0].presentations.flatMap(p => p.offers.map(o => o.id)).sort()).toEqual(['a', 'b']);
});

it('recognizes full producer aliases at either edge without swallowing release numbers or collaboration names', () => {
  const left = () => ({ ...label('a', 'Churros (2026) – Tarin Cervejaria', 8),
    name: 'Churros (2026) - Tarin Cervejaria', brewery: 'Tarin', edition: '2026', style: 'Double IPA' });
  const right = (name = 'Tarin Churros - 2026') => ({ ...label('b', name, 8),
    name: 'Churros (2026)', brewery: 'Tarin Cervejaria', edition: '2026', style: 'Double IPA' });
  expect(consolidateLabels([left(), right()])).toHaveLength(1);
  for (const suffix of [' #2', ' com cacau', ' + Octopus', ' TDH', ' Sem Glúten']) {
    expect(consolidateLabels([left(), right('Tarin Churros - 2026' + suffix)])).toHaveLength(2);
  }
  const lambic = (id: string, name: string) => ({ ...label(id,name,5.5), brewery: 'Imigração', style: 'Lambic' });
  expect(consolidateLabels([lambic('a','Imigração 1824 Hibiscus Lambic 375ml'), lambic('b','Imigração Hibiscus Lambic 375ml'),
    lambic('c','1824 Imigração Hibiscus Lambic 375ml'), lambic('d','Imigração Hibiscus Lambic 2024 375ml')])).toHaveLength(2);
  const stout = (id: string, marker: string) => ({ ...label(id, 'Imigração ' + marker + 'Imperial Stout 500ml', 9.6),
    name: marker + 'Imperial Stout', brewery: 'Imigração', style: 'Imperial Stout' });
  expect(consolidateLabels([stout('a',''), stout('b','1824 ')])).toHaveLength(2);
});

it('keeps ingredients and both versions when reducing an explicit matching style suffix', () => {
  const beer = (id: string, suffix: string, abv: number | null = 12) => ({
    ...label(id, 'Haunted The Abyss' + suffix + ' Lata 350ml', abv), name: 'The Abyss' + suffix, brewery: 'Haunted', style: 'Imperial Stout',
  });
  expect(consolidateLabels([beer('a',''), beer('b',' Imperial Stout')])).toHaveLength(1);
  expect(consolidateLabels([beer('a',''), beer('b',' Imperial Stout', null)])).toHaveLength(2);
  expect(consolidateLabels([beer('a',''), beer('b',' Imperial Stout', 11.5)])).toHaveLength(2);
  for (const suffix of [' Coffee Imperial Stout', ' Imperial Stout com Café', ' #01 Imperial Stout', ' 2026 Imperial Stout']) {
    expect(consolidateLabels([beer('a',''), beer('b', suffix)])).toHaveLength(2);
  }
  const doppel = (id: string, name: string, brewery = 'Escafandrista') => ({
    ...label(id, name + ' 473ml', 8.5), name, brewery, style: 'Doppelbock',
  });
  expect(consolidateLabels([doppel('a', 'Doppel Ganger Doppelbock'), doppel('b', 'Doppelganger')])).toHaveLength(1);
  expect(consolidateLabels([doppel('a', 'Doppel Ganger', 'Outro'), doppel('b', 'Doppelganger', 'Outro')])).toHaveLength(2);
});

it('binds only the two reviewed Haka listings and never promotes the 8% edition from a provisional rating', () => {
  const rating = { beerId: 6080174, source: 'https://untappd.com/beer/6080174', score: 4, count: 100, checkedOn: '2026-12-22' };
  const pair = () => {
    const a = label('54738e5f7f44b458ef844040', 'Cerveja Seven Hands Haka Double Hazy IPA 473 ml', 8);
    const b = label('c752ccf33d51ba9b26685e51', 'Cerveja Seven Hands - Haka', 8);
    for (const beer of [a, b]) Object.assign(beer, { brewery: 'Seven Hands', name: 'Haka', style: 'Double Hazy IPA' });
    a.presentations[0].offers[0].sourceFingerprint = 'e7fefdb5d751e48efac4f8776876bccc7cdaef5195421352f1c552bcbeb0d6b1';
    b.presentations[0].offers[0].sourceFingerprint = 'e94a94aa5715ac07ac969f5e24c97fc33bc7db6586fdf70bc07d68f90620cb37';
    // Keep the listing's real review status so the independent style-only rule is not eligible.
    a.rating = { ...rating, needsReview: true };
    return [a, b] as const;
  };
  const [a,b] = pair();
  const merged = consolidateLabels([a,b]);
  expect(merged).toHaveLength(1);
  expect(merged[0].rating).toBeUndefined();
  expect(merged[0].aliasIds).toContain(b.id);
  expect(merged[0].presentations.flatMap(p => p.offers)).toHaveLength(2);
  const [c,d] = pair();
  d.rating = rating;
  expect(consolidateLabels([c,d])[0].rating).toEqual(rating);
  const [e,f] = pair();
  e.rating = rating;
  f.rating = { ...rating, beerId: 123 };
  expect(consolidateLabels([e,f])).toHaveLength(2);
  for (const change of [{ id: 'other' }, { abv: 7 }, { abv: null }, { edition: '2024' }, { style: 'Hazy IPA' }]) {
    const [left,right] = pair();
    expect(consolidateLabels([left, { ...right, ...change }])).toHaveLength(2);
  }
  for (const change of [{ sourceFingerprint: 'changed' }, { discoveryExcluded: true }, { abv: 7 }]) {
    const [left,right] = pair();
    Object.assign(right.presentations[0].offers[0], change);
    expect(consolidateLabels([left,right])).toHaveLength(2);
  }
  const [left,right] = pair();
  expect(consolidateLabels([left,right], new Set([left.id]))).toHaveLength(2);
  right.presentations[0].offers.push({ ...right.presentations[0].offers[0], id: 'new', sourceFingerprint: 'not-reviewed' });
  expect(consolidateLabels([left,right])).toHaveLength(2);
});

it('recognizes the explicit style suffix without erasing unverified variants', () => {
  const first = () => ({ ...label('a', 'Cerveja Casa - Teste', 8.6), style: 'Double Hazy IPA' });
  const second = (variant = '') => ({ ...label('b', 'Casa Teste ' + variant + ' Double NEIPA 473ml', 8.6), style: 'Double Hazy IPA' });
  expect(consolidateLabels([first(), second()])).toHaveLength(1);
  for (const variant of ['2025', '#16', 'Pêssego', 'Lote 3', 'Sem Álcool', 'Sem Glúten', 'Barrel Aged', 'Leve 3 e pague 2']) {
    expect(consolidateLabels([first(), second(variant)])).toHaveLength(2);
  }
  for (const conflict of [{ style: 'Hazy IPA' }, { style: null }, { abv: null }, { abv: 8.5 }, { edition: '2026' },
    { brewery: 'Cervejaria Casa' }, { name: 'Outro' }]) {
    expect(consolidateLabels([first(), { ...second(), ...conflict }])).toHaveLength(2);
  }
  expect(consolidateLabels([first(), second()], new Set(['a']))).toHaveLength(2);
  const excluded = first();
  excluded.presentations[0].offers[0].discoveryExcluded = true;
  expect(consolidateLabels([excluded, second()])).toHaveLength(2);
  const rating = { beerId: 1, source: 'https://untappd.com/beer/1', score: 4, count: 50, checkedOn: '2026-12-22' };
  expect(consolidateLabels([{ ...first(), rating: { ...rating, needsReview: true } }, second()])).toHaveLength(2);
  expect(consolidateLabels([{ ...first(), rating }, { ...second(), rating: { ...rating, beerId: 2 } }])).toHaveLength(2);
  const pending = { ...label('c', 'Casa Teste Double Hazy IPA 473ml', 8.6), style: 'Double Hazy IPA',
    rating: { ...rating, beerId: 2, needsReview: true } };
  expect(consolidateLabels([{ ...first(), rating }, second(), pending])).toHaveLength(3);
});

it('matches only the reviewed Midnight Blues with missing ABV and refuses any new strength or edition', () => {
  const pair = () => {
    const a = label('0dbc3499ae228b1e2a8ec7e7', 'Cerveja Artesanal OCTOPUS WEST COAST MIDNIGHT BLUES West Coast Double IPA 473ML', null);
    const b = label('ee727d1b24f5d15f542f6f0f', 'Octopus West Coast Midnight Blues Lt 473ml', 8.7);
    for (const beer of [a, b]) Object.assign(beer, { brewery: 'Octopus', style: 'Double IPA' });
    a.presentations[0].offers[0].sourceFingerprint = '959dc29d9e67b5ae6c8a87c5b58c43570ca66f5df2216932057d718122210db3';
    b.presentations[0].offers[0].sourceFingerprint = '465234fac41f690fd85d6d3448c4d618eecf110d0fc1234a2edb78f059ed6cc4';
    return [a, b] as const;
  };
  const [a, b] = pair();
  const result = consolidateLabels([a, b]);
  expect(result).toHaveLength(1);
  expect(result[0].abv).toBe(8.7);
  expect(result[0].presentations[0].offers).toHaveLength(2);
  for (const change of [{ abv: 7 }, { style: 'IPA' }, { edition: '2025' }]) {
    const [left, right] = pair();
    expect(consolidateLabels([{ ...left, ...change }, right])).toHaveLength(2);
  }
  const [left, right] = pair();
  left.presentations[0].offers[0].sourceFingerprint = 'new-recipe';
  expect(consolidateLabels([left, right])).toHaveLength(2);
});

it('keeps all three IPA Todo Dia aliases and blocks conflicting editions across the whole group', () => {
  const trio = () => [
    ['1d29799ef6b0dadfb8cf4f2f', 'Cerveja Brasileira Campinas IPA Todo Dia Session IPA 355ml',
      'a98f63427458b7c48e705385007672b89286a0e61821c8a9b9898ead65d7f792'],
    ['35cf1d35f8b471fbb7dbfb12', 'Campinas Session Ipa Todo Dia 355ml',
      '5a52567af0e92e1a2c4a7d16b15ead8069bfe80a683e53dbf7d7e5c3b300bb3c'],
    ['ef657e8694906ef70fffd419', 'Cerveja Campinas IPA TODO DIA LN 355ml',
      '9f04addc6797649aab0bd123c70e4ccda7b00cd9a7119b2582227b565ca695d2'],
  ].map(([id, title, sourceFingerprint]) => {
    const beer = label(id, title, 4.4);
    Object.assign(beer, { brewery: 'Campinas', name: title, style: 'Session IPA' });
    beer.presentations[0].offers[0].sourceFingerprint = sourceFingerprint;
    return beer;
  });
  const beers = trio();
  const [main] = consolidateLabels(beers);
  expect([main.id, ...main.aliasIds ?? []].sort()).toEqual(beers.map(b => b.id).sort());
  expect(main.presentations.flatMap(p => p.offers)).toHaveLength(3);
  expect(consolidateLabels(trio().slice(1))).toHaveLength(1);
  const conflict = trio();
  conflict[2].edition = '2026';
  expect(consolidateLabels(conflict)).toHaveLength(3);
  const ratings = trio();
  const rating = { beerId: 1, source: 'https://untappd.com/beer/1', score: 4, count: 50, checkedOn: '2026-12-22' };
  ratings[0].rating = rating;
  ratings[2].rating = { ...rating, beerId: 2, source: 'https://untappd.com/beer/2' };
  expect(consolidateLabels(ratings)).toHaveLength(3);
});
