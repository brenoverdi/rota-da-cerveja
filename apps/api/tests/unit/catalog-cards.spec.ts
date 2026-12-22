import { expect, it } from 'vitest';
import { catalogCards } from '../../src/modules/catalog/use-cases/catalog-view';

it('groups identical headings before pagination without transferring edition data', () => {
  const a = { id: 'a', brewery: 'BrewDog', name: 'Punk IPA', abv: 5.4, rating: 3.7, price: 26.95 };
  const b = { id: 'b', brewery: 'Brewdog', name: 'Punk IPA', abv: null, price: 43 };
  const c = { ...a, id: 'c', abv: 5.6, price: 33 };
  const zero = { ...a, id: 'zero', name: 'Punk IPA Sem Álcool', abv: 0.5 };
  const other = { ...b, id: 'other', brewery: 'Outra' };
  const unknown = { ...b, id: 'd', brewery: null };
  const rows = [a, zero, other, unknown, b, c];
  const cards = catalogCards(rows);
  expect(cards).toEqual([{ ...a, otherEditions: [b, c] }, zero, other, unknown]);
  expect(a).not.toHaveProperty('otherEditions');
  expect(catalogCards([b, a])).toEqual([{ ...b, otherEditions: [a] }]);
  expect(catalogCards([unknown, { ...unknown, id: 'e' }])).toHaveLength(2);
});
