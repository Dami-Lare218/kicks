import { describe, expect, it } from '@jest/globals';

import { MAX_PRODUCT_VARIANTS, type AdminProduct } from '@kicks/shared';

import {
  checkCreate,
  checkUpdate,
  emptyProductFormValues,
  firstErrors,
  isFieldPath,
  newVariantRow,
  slugify,
  toProductFormValues,
  type ProductFormValues,
} from './product-form-values';

const LOCAL_PHOTO = '/images/products/stride-runner-2.jpg';

function validValues(overrides: Partial<ProductFormValues> = {}): ProductFormValues {
  return {
    ...emptyProductFormValues(),
    name: 'Lagos Pacer',
    slug: 'lagos-pacer',
    category: 'running',
    description: 'Light road shoe.',
    price: '85000',
    variants: [newVariantRow('40', '5'), newVariantRow('41', '0')],
    ...overrides,
  };
}

const LOADED: AdminProduct = {
  id: '64b7f0c2a1b2c3d4e5f60900',
  name: 'Lagos Pacer',
  slug: 'lagos-pacer',
  description: 'Light road shoe.',
  category: 'running',
  price: 8_500_050,
  imageUrl: LOCAL_PHOTO,
  images: [],
  variants: [
    { size: 40, stock: 5 },
    { size: 42, stock: 1 },
  ],
  heldBySize: [{ size: 42, held: 1 }],
  archived: false,
  archivedAt: null,
  revision: 7,
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-12T09:00:00.000Z',
};

describe('slugify', () => {
  it('turns a name into lowercase words joined by single hyphens', () => {
    expect(slugify('Lagos Pacer 2')).toBe('lagos-pacer-2');
    expect(slugify('  Court -- Classic!  ')).toBe('court-classic');
  });

  it('drops accents and anything that is not a letter or digit', () => {
    expect(slugify('Éko Runner!')).toBe('eko-runner');
    expect(slugify('***')).toBe('');
  });

  it('keeps at most 100 characters without a trailing hyphen', () => {
    const slug = slugify(`${'a'.repeat(99)} b`);
    expect(slug.length).toBeLessThanOrEqual(100);
    expect(slug.endsWith('-')).toBe(false);
  });
});

describe('toProductFormValues', () => {
  it('shows the stored kobo price in naira and the sizes as rows', () => {
    const values = toProductFormValues(LOADED);

    expect(values.price).toBe('85000.5');
    expect(values.slugEdited).toBe(true);
    expect(values.imageUrl).toBe(LOCAL_PHOTO);
    expect(values.variants.map(({ size, stock }) => ({ size, stock }))).toEqual([
      { size: '40', stock: '5' },
      { size: '42', stock: '1' },
    ]);
  });

  it('gives every row its own key', () => {
    const keys = toProductFormValues(LOADED).variants.map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('checkCreate', () => {
  it('converts naira to whole kobo and accepts a valid product', () => {
    const result = checkCreate(validValues({ price: '85,000.50' }));

    expect(result).toEqual({
      ok: true,
      data: expect.objectContaining({
        slug: 'lagos-pacer',
        price: 8_500_050,
        variants: [
          { size: 40, stock: 5 },
          { size: 41, stock: 0 },
        ],
      }),
    });
  });

  it('accepts a price of 0', () => {
    const result = checkCreate(validValues({ price: '0' }));
    expect(result.ok && result.data.price).toBe(0);
  });

  it('asks for a price when it is blank, and for naira when it is not a number', () => {
    const blank = checkCreate(validValues({ price: ' ' }));
    const text = checkCreate(validValues({ price: 'free' }));

    expect(!blank.ok && blank.errors.price).toBe('Enter a price');
    expect(!text.ok && text.errors.price).toBe('Enter the price in naira, for example 85000');
  });

  it('rejects a negative price with the shared message', () => {
    const result = checkCreate(validValues({ price: '-1' }));
    expect(!result.ok && result.errors.price).toBe("Price can't be negative");
  });

  it('asks for a category when none is chosen', () => {
    const result = checkCreate(validValues({ category: '' }));
    expect(!result.ok && result.errors.category).toBe('Choose a category');
  });

  it('explains the web address rules for a blank or badly formed slug', () => {
    const blank = checkCreate(validValues({ slug: '' }));
    const bad = checkCreate(validValues({ slug: 'Lagos Pacer' }));

    expect(!blank.ok && blank.errors.slug).toBe('Enter a web address');
    expect(!bad.ok && bad.errors.slug).toMatch(/lowercase letters, numbers and single hyphens/);
  });

  it('reports negative, fractional and blank stock on the row and field it belongs to', () => {
    const result = checkCreate(
      validValues({
        variants: [newVariantRow('40', '-1'), newVariantRow('41', '2.5'), newVariantRow('42', '')],
      }),
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors['variants.0.stock']).toBe("Stock can't be negative");
      expect(result.errors['variants.1.stock']).toBe('Stock must be a whole number');
      expect(result.errors['variants.2.stock']).toBe('Stock must be a whole number');
    }
  });

  it('reports a repeated size on the repeated row', () => {
    const result = checkCreate(
      validValues({ variants: [newVariantRow('42', '1'), newVariantRow('42', '2')] }),
    );
    expect(!result.ok && result.errors['variants.1.size']).toBe('EU 42 is listed more than once');
  });

  it('needs at least one size, and at most the shared limit', () => {
    const none = checkCreate(validValues({ variants: [] }));
    const tooMany = checkCreate(
      validValues({
        variants: Array.from({ length: MAX_PRODUCT_VARIANTS + 1 }, (_, index) =>
          newVariantRow(String(index + 1), '1'),
        ),
      }),
    );

    expect(!none.ok && none.errors.variants).toBe('Add at least one size');
    expect(!tooMany.ok && tooMany.errors.variants).toMatch(/at most/);
  });

  it('refuses a photo that was not uploaded to Kicks', () => {
    const result = checkCreate(validValues({ imageUrl: 'https://example.com/shoe.jpg' }));
    expect(!result.ok && result.errors.imageUrl).toBe('Choose a photo uploaded to Kicks');
  });

  it('leaves the main photo out when there is none', () => {
    const result = checkCreate(validValues({ imageUrl: null }));
    expect(result.ok && 'imageUrl' in result.data).toBe(false);
  });
});

describe('checkUpdate', () => {
  it('sends the loaded revision and stock for the compare-and-set, and no slug', () => {
    const values = { ...toProductFormValues(LOADED), name: 'Lagos Pacer II' };
    const result = checkUpdate(values, LOADED);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.revision).toBe(7);
      expect(result.data.expectedVariants).toEqual([
        { size: 40, stock: 5 },
        { size: 42, stock: 1 },
      ]);
      expect(result.data).not.toHaveProperty('slug');
      expect(result.data.name).toBe('Lagos Pacer II');
    }
  });

  it('ignores a changed slug value, because slugs never change', () => {
    const result = checkUpdate({ ...toProductFormValues(LOADED), slug: 'new-slug' }, LOADED);
    expect(result.ok && 'slug' in result.data).toBe(false);
  });
});

describe('firstErrors', () => {
  it('keeps the first message for each path', () => {
    expect(firstErrors({ price: ['first', 'second'], 'variants.0.size': ['size'] })).toEqual({
      price: 'first',
      'variants.0.size': 'size',
    });
  });
});

describe('isFieldPath', () => {
  it('accepts the paths the form shows beside an input', () => {
    for (const path of [
      'name',
      'slug',
      'category',
      'description',
      'price',
      'imageUrl',
      'images',
      'images.2',
      'variants',
      'variants.3.size',
      'variants.3.stock',
    ]) {
      expect(isFieldPath(path)).toBe(true);
    }
  });

  it('rejects anything else, which is then shown as a form message', () => {
    for (const path of ['revision', 'expectedVariants', '_form', 'variants.3', 'image']) {
      expect(isFieldPath(path)).toBe(false);
    }
  });
});
