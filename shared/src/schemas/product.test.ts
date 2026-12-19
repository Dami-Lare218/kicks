import { describe, expect, it } from '@jest/globals';

import { MAX_SIZE } from './cart.js';
import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminVariantSchema,
  LOW_STOCK_THRESHOLD,
  MAX_EXTRA_PRODUCT_IMAGES,
  MAX_PRODUCT_PRICE,
  MAX_PRODUCT_VARIANTS,
  MAX_VARIANT_STOCK,
  PRODUCT_CATEGORIES,
  PRODUCT_DESCRIPTION_MAX_LENGTH,
  PRODUCT_NAME_MAX_LENGTH,
  PRODUCT_SORTS,
  productCategorySchema,
  productImageUrlSchema,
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

// ---------------------------------------------------------------------------
// Admin product schemas
// ---------------------------------------------------------------------------

type IssuePath = readonly PropertyKey[];

/** The paths of every issue, joined like `variants.2.size`, for readable assertions. */
function issuePaths(result: {
  success: boolean;
  error?: { issues: { path: IssuePath }[] };
}): string[] {
  return (result.error?.issues ?? []).map((issue) => issue.path.map(String).join('.'));
}

function messagesAt(
  result: { error?: { issues: { path: IssuePath; message: string }[] } },
  path: string,
): string[] {
  return (result.error?.issues ?? [])
    .filter((issue) => issue.path.map(String).join('.') === path)
    .map((issue) => issue.message);
}

const CLOUDINARY_URL =
  'https://res.cloudinary.com/kicks-demo/image/upload/v1734000000/kicks/products/abc123.jpg';

function validCreateInput(): Record<string, unknown> {
  return {
    name: 'Lagos Pacer',
    slug: 'lagos-pacer',
    description: 'A light daily trainer.',
    category: 'running',
    price: 8_500_000,
    imageUrl: '/images/products/stride-runner-2.jpg',
    images: [CLOUDINARY_URL],
    variants: [
      { size: 40, stock: 5 },
      { size: 41, stock: 0 },
    ],
  };
}

function validUpdateInput(): Record<string, unknown> {
  const { slug: _slug, ...details } = validCreateInput();
  return {
    ...details,
    revision: 3,
    expectedVariants: [
      { size: 40, stock: 5 },
      { size: 41, stock: 0 },
    ],
  };
}

describe('adminVariantSchema', () => {
  it('accepts a whole size and zero or more pairs', () => {
    expect(adminVariantSchema.parse({ size: 42, stock: 0 })).toEqual({ size: 42, stock: 0 });
    expect(adminVariantSchema.parse({ size: 42, stock: MAX_VARIANT_STOCK })).toEqual({
      size: 42,
      stock: MAX_VARIANT_STOCK,
    });
  });

  it('rejects negative stock', () => {
    const result = adminVariantSchema.safeParse({ size: 42, stock: -1 });

    expect(result.success).toBe(false);
    expect(messagesAt(result, 'stock')).toEqual(["Stock can't be negative"]);
  });

  it('rejects fractional stock', () => {
    const result = adminVariantSchema.safeParse({ size: 42, stock: 2.5 });

    expect(result.success).toBe(false);
    expect(messagesAt(result, 'stock')).toEqual(['Stock must be a whole number']);
  });

  it('rejects stock above the limit', () => {
    expect(adminVariantSchema.safeParse({ size: 42, stock: MAX_VARIANT_STOCK + 1 }).success).toBe(
      false,
    );
  });

  it('rejects stock sent as a string', () => {
    expect(adminVariantSchema.safeParse({ size: 42, stock: '5' }).success).toBe(false);
  });

  it('uses the same size range as the cart', () => {
    expect(adminVariantSchema.safeParse({ size: MAX_SIZE, stock: 1 }).success).toBe(true);
    expect(adminVariantSchema.safeParse({ size: MAX_SIZE + 1, stock: 1 }).success).toBe(false);
    expect(adminVariantSchema.safeParse({ size: 0, stock: 1 }).success).toBe(false);
  });

  it('rejects a half size', () => {
    const result = adminVariantSchema.safeParse({ size: 42.5, stock: 1 });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['size']);
  });
});

describe('productImageUrlSchema', () => {
  it.each([
    '/images/products/ikoyi-low.jpg',
    '/images/products/new-shoe.webp',
    '/images/categories/running.jpg',
    CLOUDINARY_URL,
    'https://res.cloudinary.com/kicks-demo/image/upload/kicks/products/abc.png',
  ])('accepts %s', (url) => {
    expect(productImageUrlSchema.safeParse(url).success).toBe(true);
  });

  it.each([
    'https://example.com/shoe.jpg',
    'http://res.cloudinary.com/kicks-demo/image/upload/kicks/products/abc.jpg',
    'https://res.cloudinary.com.evil.test/x/image/upload/abc.jpg',
    'https://res.cloudinary.com/kicks-demo/video/upload/kicks/products/clip.mp4',
    '/images/products/../secret.jpg',
    '/images/other/shoe.jpg',
    'javascript:alert(1)',
    '',
  ])('rejects %s', (url) => {
    const result = productImageUrlSchema.safeParse(url);

    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('Choose a photo uploaded to Kicks');
  });

  it('trims surrounding spaces', () => {
    expect(productImageUrlSchema.parse('  /images/products/ikoyi-low.jpg  ')).toBe(
      '/images/products/ikoyi-low.jpg',
    );
  });
});

describe('adminProductCreateSchema', () => {
  it('accepts a complete product and keeps its slug', () => {
    const result = adminProductCreateSchema.parse(validCreateInput());

    expect(result).toEqual(validCreateInput());
  });

  it('accepts a price of zero', () => {
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), price: 0 });

    expect(result.success).toBe(true);
  });

  it('rejects a negative price', () => {
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), price: -100 });

    expect(result.success).toBe(false);
    expect(messagesAt(result, 'price')).toEqual(["Price can't be negative"]);
  });

  it('rejects a price that is not a whole number of kobo', () => {
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), price: 0.5 });

    expect(result.success).toBe(false);
    expect(messagesAt(result, 'price')).toEqual(['Price must be a whole number of kobo']);
  });

  it('rejects a price above the limit', () => {
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      price: MAX_PRODUCT_PRICE + 1,
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['price']);
  });

  it('trims the name and description and defaults them sensibly', () => {
    const input = validCreateInput();
    delete input.description;
    delete input.images;
    delete input.imageUrl;

    const result = adminProductCreateSchema.parse({ ...input, name: '  Lagos Pacer  ' });

    expect(result.name).toBe('Lagos Pacer');
    expect(result.description).toBe('');
    expect(result.images).toEqual([]);
    expect(result.imageUrl).toBeUndefined();
  });

  it('rejects a blank name', () => {
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), name: '   ' });

    expect(result.success).toBe(false);
    expect(messagesAt(result, 'name')).toEqual(['Enter a product name']);
  });

  it('rejects a name or description that is too long', () => {
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      name: 'x'.repeat(PRODUCT_NAME_MAX_LENGTH + 1),
      description: 'x'.repeat(PRODUCT_DESCRIPTION_MAX_LENGTH + 1),
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result).sort()).toEqual(['description', 'name']);
  });

  it('accepts only the four fixed categories', () => {
    for (const category of PRODUCT_CATEGORIES) {
      expect(adminProductCreateSchema.safeParse({ ...validCreateInput(), category }).success).toBe(
        true,
      );
    }
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      category: 'sandals',
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['category']);
  });

  it('rejects a malformed slug', () => {
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      slug: 'Lagos Pacer',
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['slug']);
  });

  it('requires at least one size', () => {
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), variants: [] });

    expect(result.success).toBe(false);
    expect(messagesAt(result, 'variants')).toEqual(['Add at least one size']);
  });

  it('rejects more sizes than the limit', () => {
    const variants = Array.from({ length: MAX_PRODUCT_VARIANTS + 1 }, (_, index) => ({
      size: 30 + index,
      stock: 1,
    }));
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), variants });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['variants']);
  });

  it('accepts exactly the size limit', () => {
    const variants = Array.from({ length: MAX_PRODUCT_VARIANTS }, (_, index) => ({
      size: 30 + index,
      stock: 0,
    }));

    expect(adminProductCreateSchema.safeParse({ ...validCreateInput(), variants }).success).toBe(
      true,
    );
  });

  it('reports a duplicate size on each repeated row', () => {
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      variants: [
        { size: 42, stock: 1 },
        { size: 43, stock: 1 },
        { size: 42, stock: 2 },
        { size: 42, stock: 3 },
      ],
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['variants.2.size', 'variants.3.size']);
    expect(messagesAt(result, 'variants.2.size')).toEqual(['EU 42 is listed more than once']);
  });

  it('reports negative stock on the row it belongs to', () => {
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      variants: [
        { size: 40, stock: 1 },
        { size: 41, stock: -1 },
      ],
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['variants.1.stock']);
  });

  it('rejects more extra photos than the limit', () => {
    const images = Array.from(
      { length: MAX_EXTRA_PRODUCT_IMAGES + 1 },
      () => '/images/products/ikoyi-low.jpg',
    );
    const result = adminProductCreateSchema.safeParse({ ...validCreateInput(), images });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['images']);
  });

  it('rejects a photo from another host', () => {
    const result = adminProductCreateSchema.safeParse({
      ...validCreateInput(),
      imageUrl: 'https://example.com/shoe.jpg',
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['imageUrl']);
  });

  it('strips unknown keys such as reservations, archived and revision', () => {
    const result = adminProductCreateSchema.parse({
      ...validCreateInput(),
      reservations: [{ order: 'x', size: 40, quantity: 1 }],
      archived: true,
      revision: 9,
    });

    expect(result).not.toHaveProperty('reservations');
    expect(result).not.toHaveProperty('archived');
    expect(result).not.toHaveProperty('revision');
  });
});

describe('adminProductUpdateSchema', () => {
  it('accepts the details with the loaded revision and stock', () => {
    const result = adminProductUpdateSchema.parse(validUpdateInput());

    expect(result.revision).toBe(3);
    expect(result.expectedVariants).toEqual([
      { size: 40, stock: 5 },
      { size: 41, stock: 0 },
    ]);
  });

  it('never carries a slug, so a slug can never be changed', () => {
    const result = adminProductUpdateSchema.parse({ ...validUpdateInput(), slug: 'new-slug' });

    expect(result).not.toHaveProperty('slug');
  });

  it('strips reservations and the archived flag', () => {
    const result = adminProductUpdateSchema.parse({
      ...validUpdateInput(),
      reservations: [],
      archived: true,
    });

    expect(result).not.toHaveProperty('reservations');
    expect(result).not.toHaveProperty('archived');
  });

  it('accepts a price of zero and rejects a negative one', () => {
    expect(adminProductUpdateSchema.safeParse({ ...validUpdateInput(), price: 0 }).success).toBe(
      true,
    );
    expect(adminProductUpdateSchema.safeParse({ ...validUpdateInput(), price: -1 }).success).toBe(
      false,
    );
  });

  it('requires the revision the admin loaded', () => {
    const input = validUpdateInput();
    delete input.revision;
    const result = adminProductUpdateSchema.safeParse(input);

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['revision']);
  });

  it('rejects a negative or fractional revision', () => {
    expect(
      adminProductUpdateSchema.safeParse({ ...validUpdateInput(), revision: -1 }).success,
    ).toBe(false);
    expect(
      adminProductUpdateSchema.safeParse({ ...validUpdateInput(), revision: 1.5 }).success,
    ).toBe(false);
  });

  it('requires the stock the admin loaded', () => {
    const input = validUpdateInput();
    delete input.expectedVariants;
    const result = adminProductUpdateSchema.safeParse(input);

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['expectedVariants']);
  });

  it('rejects invalid loaded stock', () => {
    const result = adminProductUpdateSchema.safeParse({
      ...validUpdateInput(),
      expectedVariants: [{ size: 40, stock: -1 }],
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['expectedVariants.0.stock']);
  });

  it('applies the same duplicate-size rule as create', () => {
    const result = adminProductUpdateSchema.safeParse({
      ...validUpdateInput(),
      variants: [
        { size: 40, stock: 1 },
        { size: 40, stock: 2 },
      ],
    });

    expect(result.success).toBe(false);
    expect(issuePaths(result)).toEqual(['variants.1.size']);
  });
});
