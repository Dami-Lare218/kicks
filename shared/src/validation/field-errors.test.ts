import { describe, expect, it } from '@jest/globals';
import { z } from 'zod';

import { adminProductCreateSchema } from '../schemas/product.js';
import { fieldErrorsByPath, FORM_ERROR_KEY } from './field-errors.js';

describe('fieldErrorsByPath', () => {
  it('keys errors by their full path so each variant row gets its own message', () => {
    const result = adminProductCreateSchema.safeParse({
      name: 'Lagos Pacer',
      slug: 'lagos-pacer',
      category: 'running',
      price: -1,
      variants: [
        { size: 40, stock: 1 },
        { size: 40, stock: -1 },
      ],
    });
    expect(result.success).toBe(false);

    const errors = fieldErrorsByPath(result.error as z.ZodError);

    expect(errors).toEqual({
      price: ["Price can't be negative"],
      'variants.1.stock': ["Stock can't be negative"],
      'variants.1.size': ['EU 40 is listed more than once'],
    });
  });

  it('keeps an error about the whole list on the list itself', () => {
    const result = adminProductCreateSchema.safeParse({
      name: 'Lagos Pacer',
      slug: 'lagos-pacer',
      category: 'running',
      price: 0,
      variants: [],
    });

    expect(fieldErrorsByPath(result.error as z.ZodError)).toEqual({
      variants: ['Add at least one size'],
    });
  });

  it('keeps several messages for one field in order', () => {
    const schema = z.object({
      code: z.string().min(3, { error: 'Too short' }).regex(/^\d+$/, { error: 'Digits only' }),
    });
    const result = schema.safeParse({ code: 'a' });

    expect(fieldErrorsByPath(result.error as z.ZodError)).toEqual({
      code: ['Too short', 'Digits only'],
    });
  });

  it('puts an error about the whole input under the form key', () => {
    const result = z.string().safeParse(5);

    expect(Object.keys(fieldErrorsByPath(result.error as z.ZodError))).toEqual([FORM_ERROR_KEY]);
  });
});
