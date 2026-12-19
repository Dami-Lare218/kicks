# Payments

## Supported Payment Methods

Kicks supports two payment methods:

- **Flutterwave** (online, Test Mode in development). Flutterwave replaces Stripe, which is not available to Nigerian merchant accounts.
- **Cash on Delivery (COD).**

Checkout is a customer route (`POST /api/orders`, see `docs/api.md`). The server reads the cart from the database, checks it and the stock again, reserves the stock and creates the order. Prices and totals always come from the server.

## Flutterwave Payments

Kicks uses Flutterwave's **hosted checkout** (Flutterwave Standard) through its v3 REST API, without an SDK. All Flutterwave calls are server-side (`server/src/services/flutterwave-client.ts`). The browser never gets a Flutterwave key.

1. The server places the order with its stock held (`stockState: 'reserved'`) and calls `POST /v3/payments` with:
   - `tx_ref`: `KICKS-<orderId>`;
   - the amount and `currency: 'NGN'`;
   - `redirect_url`: `CLIENT_URL/checkout/confirmation/<orderId>`;
   - the customer's email, name and phone;
   - the session length.
2. The client sends the browser to the returned `data.link`. The cart is **not** cleared yet.
3. Flutterwave redirects back with `status`, `tx_ref` and `transaction_id`. These are only hints.
4. The order is confirmed only after the server verifies the transaction with Flutterwave (`GET /v3/transactions/{id}/verify`, or `GET /v3/transactions/verify_by_reference`). That happens through either of two triggers, both calling the same idempotent `confirmFlutterwavePayment()`:
   - the signed webhook (`POST /api/payments/flutterwave/webhook`);
   - the customer's return (`POST /api/orders/:orderId/payment/verify`).
5. A payment is accepted only if all of these hold:
   - `status === 'successful'`;
   - `tx_ref` matches the order;
   - the currency is `NGN`;
   - the amount covers the order total.

   Only then do the ordered pairs leave the cart and the order shows as paid.

Important security rule:

- Never mark an order as paid based solely on a confirmation, redirect or response from the client, or on an unverified webhook body.

### Amount Units (unverified assumption)

Kicks stores amounts in whole kobo. Flutterwave is assumed to take and return NGN amounts in **naira**. The official docs don't say so outright: their examples send `amount: '7500'` for NGN. A Test Mode payment is needed to confirm it; at the time of writing the sandbox returned a Cloudflare 504.

The conversion lives only in `server/src/services/flutterwave-amount.ts`. If the sandbox shows kobo, change `KOBO_PER_FLUTTERWAVE_UNIT` there; nothing else changes.

Two request field names also differ between Flutterwave's own pages and are to be confirmed in the sandbox:

- `customer.phone_number` vs `phonenumber`;
- `configuration` vs `configurations`.

The code follows the API reference.

### Test Mode Only

- Outside production the server refuses any `FLW_SECRET_KEY` without `_TEST`, so a live key can't be used by accident.
- Test cards:
  - success: `5531886652142950`, 09/32, CVV 564, PIN 3310, OTP 12345;
  - failure: `5143010522339965`.
- Use `localhost`, not `127.0.0.1`.

### ₦0 Orders

- Flutterwave can't charge ₦0. A cart whose total is ₦0 (for example a product priced at ₦0) can only be paid by cash on delivery.
- The checkout page disables the Flutterwave option ("Not available for a ₦0 order") and selects cash on delivery.
- If `flutterwave` is still sent, `POST /api/orders` answers `409 'Orders with a ₦0 total can only be paid with cash on delivery.'` and reserves nothing.

## Cash on Delivery (COD)

- A COD order is placed immediately and its ordered pairs leave the cart.
- Its payment status starts as `pending`, and its order status starts as `pending`.
- An admin marks the payment as paid after delivery.

## Order Status

Order status must use the following fixed set of states. Do not introduce additional order states.

- `pending`
- `paid`
- `processing`
- `shipped`
- `delivered`
- `cancelled`

## Payment Status

Payment status is kept separate from order status:

- `pending`: not paid yet (COD until delivery, or an online payment in progress);
- `paid`: verified with Flutterwave, or marked paid by an admin for COD;
- `failed`: the online payment failed, was cancelled or expired;
- `refund_pending`: a verified payment can't pay its order and must be refunded: it arrived after the order was cancelled, or was for the wrong amount or currency (see Payments Flagged for Refund);
- `refunded`: that refund was made.

## Separate Payment and Order Status

- Payment status and order status must be maintained as separate fields.
- Payment status represents whether the payment has been completed.
- Order status represents the progress of fulfilling the order.

## Fulfilment Rule

An order can be fulfilled only when `stockState === 'committed'` and `status` is not `cancelled`. A payment that arrives after an order was cancelled, or for the wrong amount or currency, never makes it fulfillable.

## Stock Reservation and Release

- Stock is reserved when the order is placed, with an atomic conditional update per line. Each hold is recorded on the product in the same update (see `docs/database.md`).
- **COD:** the holds are committed at once.
- **Flutterwave:** the holds last `CHECKOUT_PAYMENT_WINDOW_MINUTES` (default 30). The hosted link's session lasts as long.
- **Failed, cancelled or expired payments:** the order is cancelled and its stock is restored exactly once. The cart is untouched, and the checkout link is disabled (`POST /v3/payments/link/disable`, best effort).
- **The reservation sweeper** (`server/src/services/reservation-sweeper.ts`) runs once at startup and then every `RESERVATION_SWEEP_INTERVAL_SECONDS`. It always verifies with Flutterwave before releasing an expired online order.
  - A payment Flutterwave still reports as pending extends the hold by 15 minutes, up to 2 hours after placement.
  - A successful payment for the wrong amount or currency is flagged for refund, never treated as paid or as a plain failure.
  - If Flutterwave can't be reached, nothing changes. That order is skipped for 5 minutes, and after 3 such failures in a row the remaining expired payments wait for the next sweep. Orders stuck this way therefore never hold up other expired orders.
  - Each kind of recovery work has its own indexed query, oldest hold first:
    - expired placements;
    - expired payments;
    - unfinished commits;
    - unfinished releases;
    - pending cart reconciliations.

    The product-hold safety net only fetches holds that no order pass owns.

## Payments Flagged for Refund

A verified successful payment that can't pay its order is flagged for a refund. It is never marked paid and the order is never fulfilled.

**Late payment** (`reason: 'late-payment'`): the payment arrived for an order whose stock was already released.

- The order is **never revived** and no stock is taken (T10).
- `paymentStatus` becomes `refund_pending` and `status` stays `cancelled`.
- The server logs `[payments] refund required for order <id> (late-payment)`.
- The confirmation page tells the customer the full amount will be refunded.

**Amount or currency mismatch** (`reason: 'amount-mismatch'` or `'currency-mismatch'`): Flutterwave reports success for this order's reference, but for less than the total, or not in NGN.

- While the stock is still held, T14 cancels the order and flags the payment in one conditional update (`stockState: 'releasing'`, `status: 'cancelled'`, `paymentStatus: 'refund_pending'`). The stock is then released exactly once (T12), and the cart holds are cleared, so the customer's cart is unchanged.
- If the order was already cancelled, T10 flags it instead.
- The server logs `[payments] refund review required for order <id> (<reason>)`.
- The confirmation page says the payment didn't match the order total and will be reviewed and refunded.
- A mismatch is never treated as a valid payment:
  - by the webhook;
  - on the customer's return;
  - at a new checkout;
  - by the sweeper.

**Audit record:**

- `payment.transactionId` and `payment.verifiedAt` are recorded;
- `payment.resolution` stores `{ reason, flaggedAt, receivedAmountKobo, receivedCurrency, expectedAmountKobo }`;
- the unique `transactionId` means a repeated webhook or return changes nothing.

Manual refund process, until the admin orders lesson adds a list and a button. No refund is ever started automatically.

1. Find the orders with a read-only `mongosh` query: `db.orders.find({ paymentStatus: 'refund_pending' }, { 'payment.transactionId': 1, 'payment.resolution': 1, total: 1, createdAt: 1 })`. For a mismatch, investigate the transaction in the Flutterwave dashboard before refunding.
2. Refund each transaction by its `transactionId` in the Flutterwave dashboard, using Test Mode in development.
3. Record `paymentStatus: 'refunded'` with `payment.resolution.resolvedAt` through the admin lesson's conditional `refund_pending → refunded` transition.

Automatic refunds through Flutterwave's refund API are deferred until that API is verified in the docs.

## Flutterwave Webhook Security

- Flutterwave sends the dashboard's secret hash in the `verif-hash` header. It is compared with `FLW_WEBHOOK_SECRET_HASH` in constant time (`crypto.timingSafeEqual` on SHA-256 digests).
- A missing or wrong header gets `401` and nothing is processed.
- The body is parsed with Zod, and only `charge.completed` is acted on. Even then, the transaction is re-verified with Flutterwave's API. Never trust an unverified webhook event.
- Processing is idempotent, because deliveries can repeat.
- Response codes:

  | Delivery                                                                           | Response                                   |
  | ---------------------------------------------------------------------------------- | ------------------------------------------ |
  | Valid signature, processed (including ignored events and orders already processed) | `200`                                      |
  | Missing or wrong `verif-hash`                                                      | `401`; nothing processed                   |
  | Valid signature, malformed payload                                                 | `400`                                      |
  | Valid signature, but Flutterwave's verify API temporarily unavailable              | `502`, so Flutterwave retries the delivery |

  This is a deliberate reliability improvement over the original plan, which replied `200` to every valid, signed delivery. A `200` after a failed verification would make Flutterwave stop retrying. That payment would then depend on the customer's return or the sweeper alone.

- Webhooks cannot reach `localhost` without a tunnel. The customer's return confirms the payment through the same server-side verification.
