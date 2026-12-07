import { describe, expect, it } from '@jest/globals';

import {
  PRODUCT_CATEGORIES,
  PRODUCT_SORTS,
  productCategorySchema,
  productListQuerySchema,
  productSortSchema,
} from './product.js';

describe('productListQuerySchema', () => {
  it('defaults the sort to newest and leaves the category out when the query is empty', () => {
    expect(productListQuerySchema.parse({})).toEqual({ sort: 'newest' });
  });

  it.each(PRODUCT_CATEGORIES)('accepts the %s category', (category) => {
    expect(productListQuerySchema.parse({ category })).toEqual({ category, sort: 'newest' });
  });

  it.each(PRODUCT_SORTS)('accepts the %s sort', (sort) => {
    expect(productListQuerySchema.parse({ sort })).toEqual({ sort });
  });

  it('accepts a category and a sort together', () => {
    expect(productListQuerySchema.parse({ category: 'running', sort: 'price-asc' })).toEqual({
      category: 'running',
      sort: 'price-asc',
    });
  });

  it('rejects an unknown category with a category field error', () => {
    const result = productListQuerySchema.safeParse({ category: 'sandals' });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['category']]);
  });

  it('rejects an unknown sort with a sort field error', () => {
    const result = productListQuerySchema.safeParse({ sort: 'cheap' });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['sort']]);
  });

  it('reports both fields when the category and the sort are invalid', () => {
    const result = productListQuerySchema.safeParse({ category: 'sandals', sort: 'cheap' });

    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path[0]).sort()).toEqual(['category', 'sort']);
  });

  it('rejects a repeated category, which Express parses as an array', () => {
    const result = productListQuerySchema.safeParse({ category: ['running', 'training'] });

    expect(result.success).toBe(false);
  });

  it('rejects a repeated sort, which Express parses as an array', () => {
    const result = productListQuerySchema.safeParse({ sort: ['price-asc', 'price-desc'] });

    expect(result.success).toBe(false);
  });

  it('rejects a MongoDB operator object as the category', () => {
    const result = productListQuerySchema.safeParse({ category: { $ne: 'running' } });

    expect(result.success).toBe(false);
  });

  it('rejects a MongoDB operator string as the category or sort', () => {
    expect(productListQuerySchema.safeParse({ category: '$ne' }).success).toBe(false);
    expect(productListQuerySchema.safeParse({ sort: '$where' }).success).toBe(false);
  });

  it('strips unknown keys, including bracketed operator keys left as plain names', () => {
    // Express 5's default "simple" parser turns `?category[$ne]=running` into this key.
    const parsed = productListQuerySchema.parse({
      'category[$ne]': 'running',
      page: '2',
      sort: 'price-desc',
    });

    expect(parsed).toEqual({ sort: 'price-desc' });
  });

  it('is case-sensitive, so an upper-case category is rejected', () => {
    expect(productListQuerySchema.safeParse({ category: 'Running' }).success).toBe(false);
  });

  it('rejects an empty category value', () => {
    expect(productListQuerySchema.safeParse({ category: '' }).success).toBe(false);
  });
});

describe('productCategorySchema and productSortSchema', () => {
  it('list exactly the supported categories and sorts', () => {
    expect(productCategorySchema.options).toEqual([
      'running',
      'lifestyle',
      'basketball',
      'training',
    ]);
    expect(productSortSchema.options).toEqual(['newest', 'price-asc', 'price-desc']);
  });
});
