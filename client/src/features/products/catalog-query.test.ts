import { describe, expect, it } from '@jest/globals';

import { parseCatalogQuery, toCatalogSearch, toProductsPath } from './catalog-query';

describe('parseCatalogQuery', () => {
  it('returns the default sort and no category for an empty URL', () => {
    expect(parseCatalogQuery(new URLSearchParams())).toEqual({ sort: 'newest' });
  });

  it('reads a valid category and sort', () => {
    expect(parseCatalogQuery(new URLSearchParams('category=running&sort=price-asc'))).toEqual({
      category: 'running',
      sort: 'price-asc',
    });
  });

  it('falls back to all categories for an unknown category, keeping a valid sort', () => {
    expect(parseCatalogQuery(new URLSearchParams('category=sandals&sort=price-desc'))).toEqual({
      sort: 'price-desc',
    });
  });

  it('falls back to the newest sort for an unknown sort, keeping a valid category', () => {
    expect(parseCatalogQuery(new URLSearchParams('category=training&sort=cheap'))).toEqual({
      category: 'training',
      sort: 'newest',
    });
  });

  it('falls back to the defaults for an empty category and sort', () => {
    expect(parseCatalogQuery(new URLSearchParams('category=&sort='))).toEqual({ sort: 'newest' });
  });

  it('uses the first value of a repeated key', () => {
    expect(parseCatalogQuery(new URLSearchParams('category=basketball&category=running'))).toEqual({
      category: 'basketball',
      sort: 'newest',
    });
  });

  it('ignores unknown parameters', () => {
    expect(parseCatalogQuery(new URLSearchParams('page=2&q=shoes&sort=price-asc'))).toEqual({
      sort: 'price-asc',
    });
  });

  it('ignores a MongoDB operator string', () => {
    expect(parseCatalogQuery(new URLSearchParams('category=%24ne'))).toEqual({ sort: 'newest' });
  });
});

describe('toCatalogSearch', () => {
  it('is empty for the default query', () => {
    expect(toCatalogSearch({ sort: 'newest' })).toBe('');
  });

  it('includes only the category when the sort is the default', () => {
    expect(toCatalogSearch({ category: 'lifestyle', sort: 'newest' })).toBe('?category=lifestyle');
  });

  it('includes only the sort when there is no category', () => {
    expect(toCatalogSearch({ sort: 'price-desc' })).toBe('?sort=price-desc');
  });

  it('includes both the category and a non-default sort', () => {
    expect(toCatalogSearch({ category: 'running', sort: 'price-asc' })).toBe(
      '?category=running&sort=price-asc',
    );
  });
});

describe('toProductsPath', () => {
  it('is /products for the default query', () => {
    expect(toProductsPath({ sort: 'newest' })).toBe('/products');
  });

  it('matches the landing page category tile links', () => {
    expect(toProductsPath({ category: 'running', sort: 'newest' })).toBe(
      '/products?category=running',
    );
  });

  it('builds a path with the category and sort', () => {
    expect(toProductsPath({ category: 'basketball', sort: 'price-desc' })).toBe(
      '/products?category=basketball&sort=price-desc',
    );
  });

  it('round-trips through parseCatalogQuery', () => {
    const query = { category: 'training' as const, sort: 'price-asc' as const };
    const search = toProductsPath(query).split('?')[1] ?? '';

    expect(parseCatalogQuery(new URLSearchParams(search))).toEqual(query);
  });
});
