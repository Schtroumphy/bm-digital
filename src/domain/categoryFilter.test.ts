import { describe, expect, it } from 'vitest';
import { categoryFilterIds } from './categories';

const categories = [
  { id: 'snacks', name: 'Snacks', hue: 10 },
  { id: 'boulangerie', name: 'Boulangerie', hue: 20, parentId: 'snacks' },
  { id: 'resto', name: 'Restau', hue: 30 },
];

describe('catégories couvertes par un filtre (spec 0069)', () => {
  it('RG4 : sans sous-catégorie, ou sous-catégorie, ses seules dépenses', () => {
    expect([...categoryFilterIds(categories, 'resto')]).toEqual(['resto']);
    expect([...categoryFilterIds(categories, 'boulangerie')]).toEqual(['boulangerie']);
  });
  it('RG5 : une parente couvre aussi ses sous-catégories', () => {
    expect([...categoryFilterIds(categories, 'snacks')]).toEqual(['snacks', 'boulangerie']);
  });
  it('RG6 : « Non détaillé » ne couvre que le parent', () => {
    expect([...categoryFilterIds(categories, 'snacks', true)]).toEqual(['snacks']);
  });
});
