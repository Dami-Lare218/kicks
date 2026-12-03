# Payments

## Supported Payment Methods

Kicks supports two payment methods:

- Stripe.
- Cash on Delivery (COD).

## Stripe Payments

The Stripe payment flow must work as follows:

1. The server creates a Stripe PaymentIntent.
2. The client confirms the payment using Stripe Elements.
3. Stripe confirms the payment through a webhook.
4. The order is marked as paid only after the server receives and verifies Stripe's webhook confirmation.

Important security rule:

- Never mark an order as paid based solely on a confirmation or response from the client.

## Cash on Delivery (COD)

- A COD order is placed immediately.
- Its payment status starts as `pending`.
- An admin marks the payment as paid after delivery.

## Order Status

Order status must use the following fixed set of states. Do not introduce additional order states.

- `pending`
- `paid`
- `processing`
- `shipped`
- `delivered`
- `cancelled`

## Separate Payment and Order Status

- Payment status and order status must be maintained as separate fields.
- Payment status represents whether the payment has been completed.
- Order status represents the progress of fulfilling the order.

## Stripe Webhook Security

- Always verify Stripe webhook signatures before processing webhook events.
- Never trust an unverified webhook event.
