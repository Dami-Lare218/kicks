# Database

## Database Technology

- Use MongoDB as the database.
- Use Mongoose for database interaction.
- Mongoose handles schema definitions, validation and connection pooling.
- Implement a single cached database connection that is reused across the application.

## Core Models

Kicks has four core models.

1. **User**
   - Represents registered users.
   - Has a role field with two possible values: `customer` or `admin`.

2. **Product**
   - Represents products available in the store.
   - Supports product variants based on size and stock availability.
   - Fields (`server/src/models/product.ts`):
     - `name`;
     - `slug` (unique, lowercase);
     - `description`;
     - `category`: one of `PRODUCT_CATEGORIES` in `shared`;
     - `price`: a whole number of kobo;
     - `imageUrl`: the main photo, a local `/images/...` path or a Cloudinary URL in the store's cloud and folder (optional);
     - `images`: up to 4 extra photos for the detail gallery, in the same form, shown after `imageUrl` (defaults to `[]`);
     - `variants`: `[{ size, stock }]`, where `size` is an EU shoe size and `stock` is a whole number ≥ 0 of pairs still available to buy (held pairs already taken out);
     - `archived` (default `false`) and `archivedAt`: an archived product is hidden from customers but never deleted. Older documents have no `archived` value, so every customer query filters with `archived: { $ne: true }` (`ACTIVE_PRODUCT_FILTER` in `server/src/services/product-visibility.ts`);
     - `revision` (default 0): moves only with admin writes (edit, archive, restore). Checkout never changes it.
   - The slug is set when a product is created and never changes.
   - Indexes:
     - `slug` (unique);
     - `{ category, price }` for the category filter and price sort;
     - `{ createdAt: -1 }` for the default "newest" sort;
     - `{ archived, updatedAt: -1 }` for the admin product table.
   - **Admin edits are one compare-and-set** (`updateProduct` in `server/src/services/admin-product-service.ts`). A single `findOneAndUpdate` matches the product only if all of these hold:
     - the `revision` is the one the admin loaded;
     - the number of sizes is the same;
     - every loaded size still has the stock the admin saw;
     - no size the edit removes is held by a checkout.

     Its `$set` names only the editable fields. It never touches `reservations` or `slug`, and it increments `revision`. On a mismatch nothing is written and the API answers `409`. `updatedAt` is not used for conflicts, because checkout's hold extensions change it without changing stock.

   - **Archived audit:** these queries filter out archived products:
     - catalogue list;
     - product page;
     - cart reads;
     - add-to-cart lookup;
     - `reserveLine` (the final guard at checkout).

     These deliberately don't, so holds on an archived product still finish normally:
     - releasing, committing, extending and sweeping holds in `stock-service.ts`;
     - the dev seed script;
     - the admin service.

     Orders are never re-read from `Product`.

   - Public responses never include stock counts, only `inStock` per size (`ProductSize` in `shared`). The product detail endpoint also sends `lowStock` per size (`ProductDetailSize`), which is `true` when 1 to 3 pairs are left (`LOW_STOCK_THRESHOLD`).
   - Development data comes from `npm run seed:products --workspace=@kicks/server`, which inserts or updates five products by slug in the database in `server/.env`. It refuses to run in production or against a test database. E2E fixtures are loaded separately into `kicks-test` (see `docs/testing.md`).

3. **Cart**
   - Represents a customer's shopping cart: one per user (`server/src/models/cart.ts`).
   - Fields:
     - `user`: the owner's ID, with a unique index;
     - `items`: `[{ product, size, quantity }]`, where a product and size pair appears at most once and `quantity` is a whole number from 1 to `MAX_LINE_QUANTITY` (10). A cart has at most `MAX_CART_LINES` (20) lines.
   - No price is stored. Each read loads the current products, so prices, line totals and the subtotal (whole kobo) always use today's price.
   - Lines whose product was deleted or archived, whose size was removed or sold out, or that hold more than is in stock are kept and flagged (`status`), not changed silently. They are left out of the totals. A customer can always lower a line's quantity, but can only raise it within the stock and the per-size limit.
   - Cart responses never include stock counts, only `canIncrease` and `lowStock` per line.
   - The cart is created on the first add. Stock is not reserved by the cart.
   - Checkout fields:
     - `items[].heldBy` / `items[].heldQuantity`: the order whose payment is in progress and the pairs it locked. They are set only by checkout's conditional update, which locks all ordered lines or none, and cleared when that checkout ends;
     - `checkoutLockedUntil`: a 30-second per-user checkout lease;
     - `appliedOrders`: the last 50 orders already taken out of this cart, so reconciliation never subtracts twice.

4. **Order**
   - Represents customer orders (`server/src/models/order.ts`).
   - Fields:
     - `user`;
     - `checkoutKey` (unique per user);
     - `items[{ product, name, slug, imageUrl?, size, quantity, unitPrice, lineTotal }]`, copied at order time;
     - `shippingAddress`;
     - `subtotal`, `deliveryFee` (0), `total` (kobo) and `currency`;
     - `paymentMethod` (`flutterwave` | `cod`);
     - `paymentStatus` (`pending` | `paid` | `failed` | `refund_pending` | `refunded`);
     - `status` (the fixed order statuses in `docs/payments.md`);
     - `payment: { txRef, transactionId, verifiedAt, checkoutLink (select: false), resolution? }`. `resolution` is the refund audit record: `{ reason ('late-payment' | 'amount-mismatch' | 'currency-mismatch'), flaggedAt, resolvedAt?, receivedAmountKobo, receivedCurrency, expectedAmountKobo }`;
     - `stockState`;
     - `cartState`;
     - `reservationExpiresAt`;
     - `placedAt`: `null` until placement completes. Orders without it are never shown to the customer.
   - `stockState` is one of:
     - `reserving`: placement is taking stock, under a 2-minute lease;
     - `reserved`: stock held for an online payment;
     - `committing` / `committed`: sold;
     - `releasing` / `released`: cancelled, stock going back.
   - `cartState` is `none`, `pending` (the ordered pairs must still leave the cart) or `reconciled`.
   - **State machine:** every change to `stockState`, `paymentStatus`, `status` or `cartState` is one conditional `findOneAndUpdate` in `server/src/services/order-transitions.ts`, whose filter names the expected state (transitions T1–T14 in `plans/feat/checkout.md`). Never `save()` an order or write those fields anywhere else.
   - Indexes:
     - `{ user, status }`;
     - `{ user: 1, placedAt: -1, _id: -1 }`: the customer's order list (`GET /api/orders`). It matches the list's sort (`placedAt`, then `_id`, both descending) after the user, so each customer's orders are read already in order and the query stops at 50 instead of sorting them in memory;
     - unique `{ user, checkoutKey }`;
     - unique sparse `payment.txRef` and `payment.transactionId` (never set them to `null`);
     - `{ stockState, reservationExpiresAt }`;
     - `{ cartState, updatedAt }`;
     - `{ user, cartState }`;
     - `paymentStatus`, partial on `refund_pending`.

### Stock Reservations

- No MongoDB transactions are used: the test container and a default local MongoDB are standalone servers. Consistency comes from single-document atomic updates, unique indexes and one-way state guards.
- Each product has `reservations: [{ order, size, quantity, expiresAt }]`, indexed on `reservations.expiresAt` and `reservations.order`. Stock still lives only in `variants[].stock`.
- **Reserving** a line is one `updateOne`. It decrements the stock, conditional on `stock >= quantity`, and pushes the reservation record in the same update. Stock is therefore never taken without a record, and never goes below 0.
- **Releasing** restores the stock and removes the record in one update, conditional on the record still being there. **Committing** only removes the record. Both are therefore exactly-once and safe to repeat (`server/src/services/stock-service.ts`).
- **Never touching reservations elsewhere:** product and cart reads select explicit fields, so `reservations` never reaches a response. Admin stock editing must leave `reservations` alone.
- **Cart reconciliation** is one atomic pipeline update (`updatePipeline: true`, required by Mongoose 9). It subtracts only `heldQuantity` from lines held by the order, removes lines at 0 and adds the order to `appliedOrders`. `GET /api/cart` first finishes any pending reconciliation and clears holds of released orders.
- **The reservation sweeper** (`server/src/services/reservation-sweeper.ts`) runs at startup and every `RESERVATION_SWEEP_INTERVAL_SECONDS`, and for one customer at checkout and on payment verify. It acts only through the state machine:
  - it releases expired placements and unpaid expired payments, after verifying with Flutterwave;
  - it finishes unfinished commits, releases and cart reconciliations;
  - it cleans up any orphaned product holds.

  Each category has its own query, sorted by `reservationExpiresAt`. Orders that can't progress are skipped for a short in-memory backoff. The product safety net is an aggregation that `$lookup`s each expired hold's order and keeps only holds whose order is not `reserving` or `reserved`.

## Schema Conventions

All Mongoose schemas must:

- Use strict mode.
- Enable timestamps.
- Define indexes on frequently queried fields:
  - User email.
  - Product slug.
  - Cart user.
  - Order user and status, and order user and placement date (plus the checkout and sweeper indexes above).

## Data Access and Security Rules

### Customer Queries

- Every customer query must be scoped to the signed-in user's ID.
- A customer must only be able to access their own carts and orders.
- Never rely on a user ID supplied by the client as proof of ownership. Use the authenticated user's ID from the server-side authentication context.

### Admin Queries

- Admin queries must be gated by the user's admin role.
- Admin access is based on role, not customer ownership.
- Admin writes never touch `Order` documents or a product's `reservations`. Products are archived, never deleted.
