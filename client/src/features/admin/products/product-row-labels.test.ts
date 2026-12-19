import { describe, expect, it } from '@jest/globals';

import type { AdminProductRow } from '@kicks/shared';

import { productStatusLabel, stockSummary } from './product-row-labels';

function row(overrides: Partial<AdminProductRow>): AdminProductRow {
  return {
    id: '64b7f0c2a1b2c3d4e5f60900',
    name: 'Lagos Pacer',
    slug: 'lagos-pacer',
    category: 'running',
    price: 8_500_000,
    totalStock: 5,
    sizeCount: 3,
    soldOutSizes: 0,
    archived: false,
    updatedAt: '2026-12-12T09:00:00.000Z',
    ...overrides,
  };
}

describe('productStatusLabel', () => {
  it('shows Active in the in-progress tone and Archived in the closed tone', () => {
    expect(productStatusLabel(false)).toEqual({ label: 'Active', tone: 'progress' });
    expect(productStatusLabel(true)).toEqual({ label: 'Archived', tone: 'closed' });
  });
});

describe('stockSummary', () => {
  it('shows the total pairs and no sold-out note when every size has stock', () => {
    expect(stockSummary(row({ totalStock: 1 }))).toEqual({ total: '1 pair', soldOut: null });
    expect(stockSummary(row({}))).toEqual({ total: '5 pairs', soldOut: null });
  });

  it('counts sold-out sizes', () => {
    expect(stockSummary(row({ soldOutSizes: 1 })).soldOut).toBe('1 size sold out');
    expect(stockSummary(row({ soldOutSizes: 2 })).soldOut).toBe('2 sizes sold out');
  });

  it('says when every size is sold out', () => {
    expect(stockSummary(row({ totalStock: 0, soldOutSizes: 3 }))).toEqual({
      total: '0 pairs',
      soldOut: 'All sizes sold out',
    });
  });

  it('says when a product has no sizes', () => {
    expect(stockSummary(row({ totalStock: 0, sizeCount: 0 }))).toEqual({
      total: 'No sizes',
      soldOut: null,
    });
  });
});
