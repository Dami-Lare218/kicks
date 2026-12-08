import { describe, expect, it } from '@jest/globals';

import {
  LOW_STOCK_THRESHOLD,
  PRODUCT_CATEGORIES,
  PRODUCT_SORTS,
  productCategorySchema,
  productListQuerySchema,
  productSlugSchema,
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

describe('productSlugSchema', () => {
  it.each(['stride-runner-2', 'ikoyi-low', 'harbour-canvas', 'a', '42', 'air-2-go'])(
    'accepts the well-formed slug %s',
    (slug) => {
      expect(productSlugSchema.parse(slug)).toBe(slug);
    },
  );

  it('accepts a slug of exactly 100 characters', () => {
    const slug = 'a'.repeat(100);

    expect(productSlugSchema.safeParse(slug).success).toBe(true);
  });

  it('rejects a slug longer than 100 characters', () => {
    expect(productSlugSchema.safeParse('a'.repeat(101)).success).toBe(false);
  });

  it.each([
    ['an empty string', ''],
    ['upper-case letters', 'Stride-Runner-2'],
    ['a space', 'stride runner'],
    ['an underscore', 'stride_runner'],
    ['a leading hyphen', '-stride-runner'],
    ['a trailing hyphen', 'stride-runner-'],
    ['a double hyphen', 'stride--runner'],
    ['dots for a parent path', '..'],
    ['a slash', 'running/stride'],
    ['an encoded character', 'stride%20runner'],
    ['a MongoDB operator', '$ne'],
    ['punctuation', 'bad-slug!'],
  ])('rejects a slug with %s', (_label, slug) => {
    expect(productSlugSchema.safeParse(slug).success).toBe(false);
  });

  it.each([
    ['a number', 42],
    ['an operator object', { $ne: 'x' }],
    ['an array', ['ikoyi-low']],
    ['null', null],
  ])('rejects %s instead of a string', (_label, value) => {
    expect(productSlugSchema.safeParse(value).success).toBe(false);
  });
});

describe('LOW_STOCK_THRESHOLD', () => {
  it('is 3 pairs, as the product detail page promises', () => {
    expect(LOW_STOCK_THRESHOLD).toBe(3);
  });
});
