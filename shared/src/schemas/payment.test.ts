import { describe, expect, it } from '@jest/globals';

import { flutterwaveWebhookSchema } from './payment.js';

describe('flutterwaveWebhookSchema', () => {
  it('keeps only the fields Kicks reads', () => {
    expect(
      flutterwaveWebhookSchema.parse({
        event: 'charge.completed',
        'event.type': 'CARD_TRANSACTION',
        data: { id: 4_815_162, tx_ref: 'KICKS-1', status: 'successful', amount: 1, card: {} },
      }),
    ).toEqual({
      event: 'charge.completed',
      data: { id: 4_815_162, tx_ref: 'KICKS-1', status: 'successful' },
    });
  });

  it('accepts other events without data', () => {
    expect(flutterwaveWebhookSchema.safeParse({ event: 'transfer.completed' }).success).toBe(true);
  });

  it.each([
    ['a missing event', { data: { id: 1 } }],
    ['an empty event', { event: '' }],
    ['a fractional ID', { event: 'charge.completed', data: { id: 1.5 } }],
    ['a zero ID', { event: 'charge.completed', data: { id: 0 } }],
    ['an ID that is not digits', { event: 'charge.completed', data: { id: '1; drop' } }],
    ['an ID object', { event: 'charge.completed', data: { id: { $gt: 0 } } }],
  ])('rejects %s', (_label, body) => {
    expect(flutterwaveWebhookSchema.safeParse(body).success).toBe(false);
  });
});
