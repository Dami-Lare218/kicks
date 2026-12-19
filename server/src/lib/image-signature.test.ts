import { describe, expect, it } from '@jest/globals';

import { detectImageFormat, isAllowedImageMimeType } from './image-signature.js';

function bytes(...values: number[]): Uint8Array {
  return Uint8Array.from(values);
}

function ascii(text: string): number[] {
  return Array.from(Buffer.from(text, 'latin1'));
}

const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, ...ascii('JFIF'));
const PNG = bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00);
const WEBP = bytes(...ascii('RIFF'), 0x24, 0x00, 0x00, 0x00, ...ascii('WEBPVP8 '));

describe('detectImageFormat', () => {
  it.each([
    ['JPEG', JPEG, 'jpg'],
    ['PNG', PNG, 'png'],
    ['WebP', WEBP, 'webp'],
  ])('recognises a %s file by its signature', (_name, file, format) => {
    expect(detectImageFormat(file)).toBe(format);
  });

  it.each([
    ['a PDF', bytes(...ascii('%PDF-1.7\n'))],
    ['a GIF', bytes(...ascii('GIF89a'), 0x01, 0x00)],
    ['an SVG (text)', bytes(...ascii('<svg xmlns="http://www.w3.org/2000/svg">'))],
    ['a WAV (RIFF but not WEBP)', bytes(...ascii('RIFF'), 0x24, 0, 0, 0, ...ascii('WAVEfmt '))],
    ['a ZIP', bytes(0x50, 0x4b, 0x03, 0x04)],
    ['an HTML page', bytes(...ascii('<!DOCTYPE html>'))],
    ['an empty file', bytes()],
    ['a truncated JPEG signature', bytes(0xff, 0xd8)],
    ['a truncated PNG signature', bytes(0x89, 0x50, 0x4e, 0x47)],
    ['a truncated WebP header', bytes(...ascii('RIFF'), 0x24, 0, 0)],
  ])('refuses %s', (_name, file) => {
    expect(detectImageFormat(file)).toBeNull();
  });

  it('only looks at the bytes, so a renamed PDF is still refused', () => {
    const pdfNamedShoeJpg = Buffer.from('%PDF-1.4 renamed to shoe.jpg');

    expect(detectImageFormat(pdfNamedShoeJpg)).toBeNull();
  });
});

describe('isAllowedImageMimeType', () => {
  it.each(['image/jpeg', 'image/png', 'image/webp', 'IMAGE/JPEG'])('accepts %s', (type) => {
    expect(isAllowedImageMimeType(type)).toBe(true);
  });

  it.each(['application/pdf', 'image/gif', 'image/svg+xml', 'text/html', 'image/jpg', ''])(
    'refuses %p',
    (type) => {
      expect(isAllowedImageMimeType(type)).toBe(false);
    },
  );
});
