import { z } from 'zod';

/** The 36 Nigerian states and the Federal Capital Territory, for the delivery address. */
export const NIGERIAN_STATES = [
  'Abia',
  'Adamawa',
  'Akwa Ibom',
  'Anambra',
  'Bauchi',
  'Bayelsa',
  'Benue',
  'Borno',
  'Cross River',
  'Delta',
  'Ebonyi',
  'Edo',
  'Ekiti',
  'Enugu',
  'Federal Capital Territory',
  'Gombe',
  'Imo',
  'Jigawa',
  'Kaduna',
  'Kano',
  'Katsina',
  'Kebbi',
  'Kogi',
  'Kwara',
  'Lagos',
  'Nasarawa',
  'Niger',
  'Ogun',
  'Ondo',
  'Osun',
  'Oyo',
  'Plateau',
  'Rivers',
  'Sokoto',
  'Taraba',
  'Yobe',
  'Zamfara',
] as const;

export type NigerianState = (typeof NIGERIAN_STATES)[number];

const FULL_NAME_MAX_LENGTH = 80;
const ADDRESS_LINE_MAX_LENGTH = 120;
const CITY_MAX_LENGTH = 60;

/** A Nigerian mobile number: `+234` or `0`, then a 7/8/9 and 0/1, then 8 digits. */
const NIGERIAN_PHONE_PATTERN = /^(\+234|0)[789][01]\d{8}$/;

/** The delivery address entered at checkout. */
export const shippingAddressSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(1, { error: 'Enter the full name for delivery' })
    .max(FULL_NAME_MAX_LENGTH, {
      error: `Name must be at most ${FULL_NAME_MAX_LENGTH} characters`,
    }),
  phone: z
    .string()
    .transform((value) => value.replace(/\s+/g, ''))
    .pipe(
      z.string().regex(NIGERIAN_PHONE_PATTERN, {
        error: 'Enter a Nigerian mobile number, for example 0803 123 4567',
      }),
    ),
  addressLine1: z
    .string()
    .trim()
    .min(1, { error: 'Enter the street address' })
    .max(ADDRESS_LINE_MAX_LENGTH, {
      error: `Address must be at most ${ADDRESS_LINE_MAX_LENGTH} characters`,
    }),
  addressLine2: z
    .string()
    .trim()
    .max(ADDRESS_LINE_MAX_LENGTH, {
      error: `Address must be at most ${ADDRESS_LINE_MAX_LENGTH} characters`,
    })
    .transform((value) => (value ? value : undefined))
    .optional(),
  city: z
    .string()
    .trim()
    .min(1, { error: 'Enter the city or town' })
    .max(CITY_MAX_LENGTH, { error: `City must be at most ${CITY_MAX_LENGTH} characters` }),
  state: z.enum(NIGERIAN_STATES, { error: 'Choose a state' }),
});

export type ShippingAddressInput = z.input<typeof shippingAddressSchema>;
export type ShippingAddress = z.output<typeof shippingAddressSchema>;

/** How the customer pays: online through Flutterwave, or cash on delivery. */
export const PAYMENT_METHODS = ['flutterwave', 'cod'] as const;

export const paymentMethodSchema = z.enum(PAYMENT_METHODS, { error: 'Choose a payment method' });

export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/**
 * Body of `POST /api/orders`. `checkoutKey` is a UUID the client creates for
 * each checkout attempt, so a repeated submit returns the same order.
 */
export const placeOrderSchema = z.object({
  checkoutKey: z.uuid({ error: 'Refresh the page and try again' }),
  shippingAddress: shippingAddressSchema,
  paymentMethod: paymentMethodSchema,
});

export type PlaceOrderInput = z.infer<typeof placeOrderSchema>;

/**
 * Body of `POST /api/orders/:orderId/payment/verify`, sent when the customer
 * returns from Flutterwave. Both values come from the redirect URL and are only
 * hints: the server always verifies the payment with Flutterwave itself.
 */
export const verifyPaymentSchema = z.object({
  transactionId: z
    .string()
    .regex(/^\d{1,20}$/, { error: 'Invalid transaction' })
    .optional(),
  redirectStatus: z.string().trim().max(32).optional(),
});

export type VerifyPaymentInput = z.infer<typeof verifyPaymentSchema>;
