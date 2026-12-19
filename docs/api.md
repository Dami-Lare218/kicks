# API Conventions

## API Architecture

- The Express API follows REST conventions.
- All API routes are versioned under `/api`.
- Resource names use plural nouns.
- Examples:
  - `/api/products`
  - `/api/orders`
  - `/api/cart`
- Standard HTTP verbs map to their appropriate actions.
- Use HTTP status codes correctly to communicate request outcomes.

## Standard Response Format

Every API response must follow one consistent structure. Do not introduce alternative response structures.

### Successful Response

- Include a `success` flag set to `true`.
- Include a `data` field containing the response data.

### Failed Response

- Include a `success` flag set to `false`.
- Include an `error` field containing a descriptive message.

## Controllers and Services

- Controllers must remain thin.
- Controllers handle requests and responses and delegate business logic to services.
- Services contain the relevant business logic.

## Route Access Categories

### Public Routes

No authentication required:

- Product listing.
- Product detail.

#### `GET /api/products`

Public catalogue listing.

- **Query (optional):**
  - `category`: one of `running`, `lifestyle`, `basketball` or `training`;
  - `sort`: `newest` (the default), `price-asc` or `price-desc`.

  It is validated with the shared `productListQuerySchema` by the `validateQuery` middleware, which stores the parsed query in `res.locals.query` because `req.query` is read-only in Express 5. Unknown keys are ignored.

- **`200`:** `{ success: true, data: { products: ProductSummary[] } }`, at most 100 products, never archived ones. Each product has `id`, `name`, `slug`, `price` (kobo), `category`, `imageUrl` and `sizes: { size, inStock }[]` in ascending size order. Stock counts and descriptions are not included.
- **`400`:** an unknown or repeated `category` or `sort` value returns `{ success: false, error: 'Validation failed', fieldErrors }`.

#### `GET /api/products/:slug`

Public product detail.

- **`200`:** `{ success: true, data: { product: ProductDetail } }`. The product has `id`, `name`, `slug`, `price` (kobo), `category`, `description`, `images` and `sizes`.
  - `images` lists photo URLs (local `/images/...` paths or the store's Cloudinary URLs), main photo (`imageUrl`) first, then any extra photos. It may be empty.
  - `sizes` is `{ size, inStock, lowStock }[]` in ascending size order. `lowStock` is `true` when 1 to 3 pairs are left (`LOW_STOCK_THRESHOLD`). Stock counts are never included.
- **`404`:** `{ success: false, error: 'Product not found' }` when no product has that slug, or the product is archived. A slug that doesn't match the shared `productSlugSchema` (lowercase letters and digits joined by single hyphens, at most 100 characters) also returns `404` without querying the database.

### Customer Routes

Require a valid authentication token:

- Cart operations.
- Checkout.
- Access to the customer's own orders.

#### Cart (`/api/cart`)

Every cart route uses `requireAuth`; a missing, invalid or expired token returns `401`. The cart always belongs to `req.user`: no user ID is ever read from the body or the URL, so a customer can only see and change their own cart. Every success returns `200 { success: true, data: { cart: Cart } }`.

- `GET /api/cart` returns the cart. A customer without one gets an empty cart.
- `POST /api/cart/items` takes `{ productId, size, quantity? }` (shared `addCartItemSchema`; `quantity` defaults to 1). Adding a product and size that is already in the cart increases that line.
- `PATCH /api/cart/items/:productId/:size` takes `{ quantity }` (shared `updateCartItemSchema`) and sets that line's quantity. Lowering a quantity is always allowed, even when the result is still above the stock left, so an over-stock line can be brought down one pair at a time; it stays `exceeds-stock` until it fits. Raising a quantity must fit the stock and the 10-pair limit. The update only applies if the line still holds the quantity the server read, so a concurrent change is never overwritten (`409 'Your cart changed. Please try again.'`).
- `DELETE /api/cart/items/:productId/:size` removes the line. Deleted and sold-out products can always be removed.

**`Cart`:** `{ items, itemCount, subtotal, hasIssues }`.

- Each item is `{ productId, size, quantity, product: { name, slug, imageUrl? } | null, unitPrice, lineTotal, status, canIncrease, lowStock, heldQuantity, heldOrderId }`.
- `heldQuantity` is the number of pairs locked by a checkout whose payment is in progress (0 when none), and `heldOrderId` is that order's ID (`null` when none). Those pairs can't be lowered or removed until the checkout ends. Pairs above the hold can still be lowered, and the line can be raised within the stock and the 10-pair limit. Held pairs are already reserved for this customer, so they never make a line `sold-out` or `exceeds-stock`.
- `status` is one of:
  - `available`;
  - `exceeds-stock`: fewer pairs are left than the quantity held;
  - `sold-out`;
  - `unavailable`: the product or size was deleted, `product` is `null` and `unitPrice` is `null`.
- Prices always come from the current product, in kobo.
- `itemCount` and `subtotal` count only `available` lines. `hasIssues` is `true` when any line isn't available.
- `canIncrease` says whether one more pair can be added. Stock counts are never returned.

**Limits and errors:**

- A line can hold 1 to `MAX_LINE_QUANTITY` (10) pairs, and a cart up to `MAX_CART_LINES` (20) lines.
- **`400`:** a body that fails validation, or a size the product isn't made in, with `fieldErrors`.
- **`404`:**
  - `'Product not found'` for an unknown product;
  - `'Item not in your cart'` for a line that isn't there. Malformed path params give the same `404` without querying.
- **`409`:** a request that the stock or the limits can't meet. The message never gives a stock count, for example:
  - "2 pairs of EU 42 are in a payment in progress. You can change them when the payment finishes or is cancelled." when a held line would go below its hold or be removed;
  - "EU 42 is sold out.";
  - "We don't have any more of EU 42 in stock.";
  - "You can have up to 10 pairs of one size.";
  - "Your cart changed. Please try again." when a concurrent change got there first.
- Stock is checked, but not reserved, when an item is added or changed. Checkout makes the final stock decision.

#### Orders (`/api/orders`)

Every order route uses `requireAuth`. Orders always belong to `req.user`. A malformed `orderId`, or an order owned by someone else, returns `404 'Order not found'`, so whether an order exists is never revealed. Orders whose placement never completed are never returned.

- **`POST /api/orders`** places an order from the server-side cart. It takes `{ checkoutKey, shippingAddress, paymentMethod }` (shared `placeOrderSchema`), where:
  - `checkoutKey` is a UUID per checkout attempt;
  - `shippingAddress` has `fullName`, `phone` (a Nigerian mobile number), `addressLine1`, `addressLine2?`, `city` and `state` (one of `NIGERIAN_STATES`);
  - `paymentMethod` is `flutterwave` or `cod`.

  It is rate-limited (see `docs/security.md`). A cart totalling ₦0 can only be paid by cash on delivery: `flutterwave` returns `409 'Orders with a ₦0 total can only be paid with cash on delivery.'` and reserves nothing. Responses:
  - **`201`:** `{ order, payment? }`. A Flutterwave order includes `payment: { checkoutUrl }`, the hosted checkout to send the browser to. A COD order is complete and its pairs have left the cart.
  - **`200`:** the same `checkoutKey` was already placed, so the same order is returned, never a second one.
  - **`400`:** validation failed, with `fieldErrors`.
  - **`409`:**
    - "Your cart is empty.";
    - a cart with flagged lines;
    - "We don't have enough of <name> EU <size> left." (no stock count);
    - "Your cart changed. Please review it and try again.";
    - "Checkout is already in progress.";
    - "Checkout took too long. Please try again.";
    - "Please try again.";
    - "Your previous payment went through." with `orderId`, the earlier order that was paid.
  - **`502`:** "We couldn't start the payment. Your cart is unchanged." The order is cancelled and its stock is released.

- **`GET /api/orders`** lists the signed-in customer's placed orders. It takes no query or body: the owner is always `req.user`, so a customer only ever gets their own orders, and a missing, invalid or expired token returns `401`. Orders whose placement never completed are left out.
  - **Sorting:** newest first, by `placedAt` (then by ID, so orders placed at the same moment keep a stable order).
  - **Limit:** at most `MAX_ORDER_LIST` (50) orders, the most recent ones. There is no pagination yet.
  - **`200`:** `{ success: true, data: { orders: OrderSummary[] } }` (shared `OrderListResult`). A customer with no orders gets `orders: []`.

  For example:

  ```json
  {
    "success": true,
    "data": {
      "orders": [
        {
          "id": "6751f0c2a9e4b1d2c3f40a1b",
          "number": "C3F40A1B",
          "placedAt": "2026-12-12T14:05:31.000Z",
          "total": 12500000,
          "currency": "NGN",
          "paymentMethod": "flutterwave",
          "paymentStatus": "paid",
          "status": "paid",
          "itemCount": 2
        },
        {
          "id": "6751e7a0a9e4b1d2c3f40912",
          "number": "C3F40912",
          "placedAt": "2026-12-10T09:42:07.000Z",
          "total": 6800000,
          "currency": "NGN",
          "paymentMethod": "cod",
          "paymentStatus": "pending",
          "status": "pending",
          "itemCount": 1
        }
      ]
    }
  }
  ```

- **`GET /api/orders/:orderId`** returns `200 { order }`.
- **`POST /api/orders/:orderId/payment/verify`** takes `{ transactionId?, redirectStatus? }` (shared `verifyPaymentSchema`). These are the `transaction_id` and `status` from Flutterwave's redirect, and they are only hints: the server verifies the payment with Flutterwave and returns `200 { order }` in its current state. It is rate-limited.

**`Order`:**

- `{ id, number, items, shippingAddress, subtotal, deliveryFee, total, currency, paymentMethod, paymentStatus, status, paymentReference, paymentIssue, placedAt }`;
- `paymentIssue` is `late-payment`, `amount-mismatch`, `currency-mismatch` or `null`: why a payment is waiting for a refund;
- amounts are in kobo, and prices are copied when the order is placed;
- `paymentReference` is the Flutterwave `tx_ref`, or `null`;
- no other internal payment ID is returned.

**`OrderSummary`** (one row of `GET /api/orders`):

- `{ id, number, placedAt, total, currency, paymentMethod, paymentStatus, status, itemCount }`;
- these fields mean the same as in `Order`, and `total` is in kobo;
- `itemCount` is the number of pairs across all lines (the sum of the item quantities);
- the address, item lines and every payment reference are left out. Open the order with `GET /api/orders/:orderId` for those.

#### Payments (`/api/payments`)

- **`POST /api/payments/flutterwave/webhook`** is public, but its `verif-hash` header must match. For `charge.completed` it verifies the transaction with Flutterwave and confirms the order (or flags it for a refund). Responses:
  - `200 { received: true }` when processed;
  - `401` for a missing or wrong signature;
  - `400` for a signed but malformed payload;
  - `502` when Flutterwave's verify API is temporarily unavailable, so Flutterwave retries (see `docs/payments.md`).

### Admin Routes

Every route under `/api/admin` (`server/src/routes/admin.ts`) requires a valid token (`401`) and the admin role read from the database (`403`). The guard sits on the router itself.

#### Products (`/api/admin/products`)

Product bodies are validated with the shared `adminProductCreateSchema` / `adminProductUpdateSchema`. Field errors use full paths, such as `variants.2.stock` or `images.0`, so the form can show each one beside its input. A malformed or unknown `productId` returns `404 'Product not found'`.

- **`GET /api/admin/products?status=active|archived|all`** (default `active`) returns `{ products: AdminProductRow[] }`.
  - Products are ordered most recently updated first, up to 100.
  - Each row has the total available pairs, the number of sizes and the number of sold-out sizes.
- **`GET /api/admin/products/:productId`** returns `{ product: AdminProduct }`, archived or not.
  - It includes `variants` (available stock), `heldBySize` (pairs held by checkouts) and `revision`.
- **`POST /api/admin/products`** creates a product from `{ name, slug, description?, category, price, imageUrl?, images?, variants }`.
  - Price and stock are whole numbers ≥ 0.
  - Responses:
    - `201 { product }`;
    - `400` with `fieldErrors`;
    - `409` with `fieldErrors.slug` when the slug is taken.
- **`PUT /api/admin/products/:productId`** saves an edit. Its body is the same fields **without `slug`** (slugs are immutable, and a sent slug is stripped), plus:
  - `revision`;
  - `expectedVariants` (the sizes and stock the admin loaded).

  It is one atomic compare-and-set. On `409` nothing is written, and the message says what changed:
  - "This product was edited somewhere else…" when the revision or set of sizes changed;
  - "Stock for EU N changed because of a checkout…" when a size's stock changed;
  - "EU N is held by a checkout in progress, so it can't be removed yet." when the edit removes a held size (also in `fieldErrors.variants`).

- **`POST /api/admin/products/:productId/archive`** and **`/restore`** return `200 { product }`.
  - Both are safe to repeat.
  - Archiving never deletes the product, and never touches orders or stock holds.

There is no delete route.

#### Product photos (`/api/admin/product-images`)

- **`POST /api/admin/product-images`** uploads one photo as multipart field `image`.
  - It is rate limited: 30 per IP per 15 minutes.
  - The size (5 MB), the declared type and the file's real signature (JPEG, PNG or WebP magic bytes) are checked before anything reaches Cloudinary.
  - Responses:
    - `201 { url, publicId, format, width, height, bytes }`, with no credential;
    - `400 fieldErrors.image` for a missing, too large or wrong file;
    - `429` when rate limited;
    - `503 'Image upload is not configured'` when the Cloudinary variables are missing;
    - `502` when Cloudinary fails.

#### Still to build

- Managing all orders.
