import { describe, expect, it } from 'vitest';
import { isIndividualBeer, readBeerMetadata } from '../../src/services/catalog-adapters/beer-metadata';
import { identifyRetailBeer } from '../../src/services/catalog/beer-identity';

it('keeps a local delivery restriction outside the label name and search query', () => {
  expect(identifyRetailBeer('Cerveja Seasons X-Bacon Rauchbock Lata 473ml - Somente Porto Alegre', 'Seasons')).toEqual({
    name: 'X-Bacon Rauchbock', brewery: 'Seasons', untappdQuery: 'Seasons X-Bacon Rauchbock',
  });
});

describe('beer identity used for display and Untappd review', () => {
  it('separates the Paulaner brewery and name from bottle format and volume', () => {
    expect(identifyRetailBeer('Paulaner Salvator - Long Neck 330ml', 'Paulaner')).toEqual({
      brewery: 'Paulaner', name: 'Salvator', untappdQuery: 'Paulaner Salvator',
    });
  });

  it('removes the retailer’s tasting description from the Pink Cream label', () => {
    expect(identifyRetailBeer('Cerveja Seven Hands - Pink Cream (Smoothie Sour - BANANA + GRAVIOLA -+ SORVETE MORANGO)')).toEqual({
      brewery: 'Seven Hands', name: 'Pink Cream', untappdQuery: 'Seven Hands Pink Cream',
    });
  });

  it('normalizes official brewery names while retaining an edition and alcohol-free variant', () => {
    expect(identifyRetailBeer('Pink Cream', 'Seven Hands Cervejaria Artesanal').untappdQuery).toBe('Seven Hands Pink Cream');
    expect(identifyRetailBeer('Cerveja Hocus Pocus - Overthinking (2026) - Lata 473 ml').name).toBe('Overthinking (2026)');
    expect(identifyRetailBeer('Paulaner Weissbier 0,0% Álcool - Lata 500ml').name).toBe('Weissbier 0,0% Álcool');
  });

  it('uses the producer named on the title when a shop lists the distributor as a brand', () => {
    expect(identifyRetailBeer('Cerveja Robinsons Trooper Fear Of The Dark - Lata 473ml', 'Bodebrow')).toEqual({
      brewery: 'Robinsons', name: 'Trooper Fear Of The Dark', untappdQuery: 'Robinsons Trooper Fear Of The Dark',
    });
  });

  it('does not make up a brewery when the offer never names one', () => {
    expect(identifyRetailBeer('Out of Office (2026) - Lata 473ml')).toEqual({
      brewery: null, name: 'Out of Office (2026)', untappdQuery: null,
    });
  });

  it('removes package descriptions before and after the beer name', () => {
    expect(identifyRetailBeer('CHOPP ELEMENTUM GROWLER PET PILSEN - 1L').name).toBe('Pilsen');
    expect(identifyRetailBeer('Cerveja Dogma IPA (Lata 473 mL)').name).toBe('IPA');
    expect(identifyRetailBeer('Paulaner Salvator - 330ml Long-Neck').name).toBe('Salvator');
  });

  it('uses the collaborators and keeps a retailer style suffix out of the search', () => {
    expect(identifyRetailBeer('Salvador/Escafandrista Frogman Double NEIPA 473ml', 'Salvador', 'Double Hazy IPA')).toEqual({
      brewery: 'Salvador / Escafandrista', name: 'Frogman', untappdQuery: 'Salvador Escafandrista Frogman',
    });
    expect(identifyRetailBeer('Salvador Triple NEIPA 473ml', 'Salvador', 'Triple Hazy IPA').name).toBe('Triple NEIPA');
  });
});

it('recovers the producer and trailing ABV without eating editions or discounts', () => {
  const title = 'Cerveja Infected Brewing Antidote Double Hazy IPA 473ml 7,8%';
  expect(readBeerMetadata(title, '')).toEqual({ style: 'Double Hazy IPA', abv: 7.8 });
  expect(identifyRetailBeer(title)).toMatchObject({ brewery: 'Infected', name: 'Antidote Double Hazy IPA' });
  expect(identifyRetailBeer('Cerveja Stormy Rosa 2025 Lata 473 ml 6%').name).toBe('Rosa 2025');
  for (const bad of ['IPA 473ml desconto 10%', 'IPA 473ml 20% OFF', 'IPA 473ml 5% 7%', 'IPA 473ml 105%', 'IPA 473ml 6% cashback']) {
    expect(readBeerMetadata(bad, '').abv).toBeUndefined();
  }
  expect(identifyRetailBeer('Cerveja 1824 Imigração Weiss 500ml')).toMatchObject({ brewery: '1824 Imigração', name: 'Weiss' });
  expect(identifyRetailBeer('Cerveja Inglesa Adnams Southwold Bitter 500ml 4,1%').name).toBe('Southwold Bitter');
  expect(identifyRetailBeer('Cerveja Dogma Zero Sem Álcool 473ml 0,5%').name).toBe('Zero Sem Álcool');
});

it('preserves specific style qualifiers before generic IPA, stout, sour and lager', () => {
  for (const style of ['Russian Imperial Stout', 'Irish Red Ale', 'English IPA', 'Vienna Lager', 'Double West Coast IPA', 'Smoothie Sour']) {
    expect(readBeerMetadata('Cerveja ' + style, '').style).toBe(style);
  }
});

it('keeps the series number and removes only the store prefix on Chopp SM offers', () => {
  const title = 'CERVEJA ARTESANAL OCTOPUS DIG DEEP #15 SUPERDELIC 473ML';
  expect(identifyRetailBeer(title, 'Octopus').untappdQuery).toBe('Octopus Dig Deep #15 Superdelic');
});

it('excludes non-beer merchandise even if it carries a brewery name', () => {
  expect(isIndividualBeer('Embalagem para Presente')).toBe(false);
  expect(isIndividualBeer('Chaveiro Abridor de Garrafas Paulaner München Edição Fórmula 1')).toBe(false);
  expect(isIndividualBeer('Cerveja Paulaner Salvator 330ml')).toBe(true);
});

it('distinguishes a numbered label from a pack size', () => {
  expect(isIndividualBeer('DUVEL 666 Garrafa 330ML')).toBe(true);
  expect(isIndividualBeer('6 Garrafas Duvel 330ml')).toBe(false);
  expect(isIndividualBeer('Duvel 6 garrafa 330ml')).toBe(false);
  expect(identifyRetailBeer('BackBone - #05 - Irish Red Ale', 'BackBone', 'Irish Red Ale').name).toBe('#05 - Irish Red Ale');
});

it('accepts a measured alcohol percentage before the volume or after variant text', () => {
  const title = 'Cerveja ZEV Vienna Lager 5,2% 473ml';
  expect(readBeerMetadata(title, '').abv).toBe(5.2);
  expect(identifyRetailBeer(title).name).toBe('Vienna Lager');
  const zero = 'Cerveja Luci Maracuvaia Sour 355ml Sem Álcool 0,5%';
  expect(readBeerMetadata(zero, '').abv).toBe(0.5);
  expect(identifyRetailBeer(zero).name).toBe('Maracuvaia Sour Sem Álcool');
  expect(readBeerMetadata('Cerveja Dogma Hazy IPA', 'Com 6,2% de álcool, ela foi produzida...').abv).toBe(6.2);
  expect(readBeerMetadata('Desconto 5% 473ml', '').abv).toBeUndefined();
  expect(readBeerMetadata('IPA 105% 473ml', '').abv).toBeUndefined();
});

it('recognizes the known producer after a package size and keeps the edition', () => {
  expect(identifyRetailBeer('Vila Weissbier 2026 500ml - Blumenau')).toEqual({
    name: 'Vila Weissbier 2026', brewery: 'Blumenau', untappdQuery: 'Blumenau Vila Weissbier 2026',
  });
  expect(identifyRetailBeer('Colheita 500ml - Edição de Inverno').brewery).toBeNull();
});

it('reads a strength declared in a product description in Portuguese', () => {
  expect(readBeerMetadata('Cerveja', 'Um teor alcoólico de 11%.').abv).toBe(11);
  expect(readBeerMetadata('Cerveja', 'Com 7,0% de teor alcoólico e 49 IBU.').abv).toBe(7);
  expect(readBeerMetadata('Cerveja', 'Ganhe 10% de desconto.').abv).toBeUndefined();
});
