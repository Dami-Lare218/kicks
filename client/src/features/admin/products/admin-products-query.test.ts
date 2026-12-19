import { describe, expect, it } from '@jest/globals';

import { parseAdminProductStatus, toAdminProductsPath } from './admin-products-query';

describe('parseAdminProductStatus', () => {
  it('reads a known status from the URL', () => {
    expect(parseAdminProductStatus(new URLSearchParams('status=archived'))).toBe('archived');
    expect(parseAdminProductStatus(new URLSearchParams('status=all'))).toBe('all');
  });

  it('falls back to active when the status is missing or unknown', () => {
    expect(parseAdminProductStatus(new URLSearchParams())).toBe('active');
    expect(parseAdminProductStatus(new URLSearchParams('status=deleted'))).toBe('active');
  });
});

describe('toAdminProductsPath', () => {
  it('leaves out the default filter and adds the others', () => {
    expect(toAdminProductsPath('active')).toBe('/admin/products');
    expect(toAdminProductsPath('archived')).toBe('/admin/products?status=archived');
    expect(toAdminProductsPath('all')).toBe('/admin/products?status=all');
  });
});
