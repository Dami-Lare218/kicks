import { z } from 'zod';

/**
 * A Flutterwave webhook delivery. Only the fields Kicks reads are declared;
 * unknown keys are dropped. The body is never trusted: for `charge.completed`
 * the server verifies the transaction `data.id` with Flutterwave's API.
 * `data` fields are optional because other event types have other shapes.
 */
export const flutterwaveWebhookSchema = z.object({
  event: z.string().min(1),
  data: z
    .object({
      id: z.union([z.number().int().positive(), z.string().regex(/^\d{1,20}$/)]).optional(),
      tx_ref: z.string().optional(),
      status: z.string().optional(),
    })
    .optional(),
});

export type FlutterwaveWebhook = z.infer<typeof flutterwaveWebhookSchema>;
