import { describe, expect, it } from '@jest/globals';

import { getReturnPath, toReturnState } from './return-path';

describe('getReturnPath', () => {
  it.each([
    '/products/stride-runner-2',
    '/products/stride-runner-2?size=40',
    '/products?category=running&sort=price-asc',
    '/',
  ])('returns the safe local path %s', (from) => {
    expect(getReturnPath({ from })).toBe(from);
  });

  it.each([
    ['a full https URL', 'https://evil.example/products'],
    ['a full http URL', 'http://evil.example'],
    ['a protocol-relative URL', '//evil.example/products'],
    ['a backslash after the slash', '/\\evil.example'],
    ['a backslash later in the path', '/products\\..\\evil'],
    ['a javascript: URL', 'javascript:alert(1)'],
    ['a data: URL', 'data:text/html,hi'],
    ['a relative path', 'products/stride-runner-2'],
    ['a tab that browsers would strip', '/\t/evil.example'],
    ['a newline that browsers would strip', '/\n/evil.example'],
    ['a space', '/products/stride runner'],
    ['an empty string', ''],
  ])('falls back to the home page for %s', (_label, from) => {
    expect(getReturnPath({ from })).toBe('/');
  });

  it.each([
    ['no state', undefined],
    ['null state', null],
    ['a string state', '/products/stride-runner-2'],
    ['state without from', { size: 40 }],
    ['a number for from', { from: 42 }],
    ['an object for from', { from: { pathname: '/products' } }],
  ])('falls back to the home page for %s', (_label, state) => {
    expect(getReturnPath(state)).toBe('/');
  });
});

describe('toReturnState', () => {
  it('passes a safe local return path on unchanged', () => {
    expect(toReturnState({ from: '/products/ikoyi-low?size=41' })).toEqual({
      from: '/products/ikoyi-low?size=41',
    });
  });

  it('passes nothing on for an unsafe path', () => {
    expect(toReturnState({ from: '//evil.example' })).toBeUndefined();
  });

  it('passes nothing on when there is no return path', () => {
    expect(toReturnState(undefined)).toBeUndefined();
    expect(toReturnState({ from: '/' })).toBeUndefined();
  });
});
