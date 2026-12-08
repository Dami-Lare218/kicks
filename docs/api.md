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

- **`200`:** `{ success: true, data: { products: ProductSummary[] } }`, at most 100 products. Each product has `id`, `name`, `slug`, `price` (kobo), `category`, `imageUrl` and `sizes: { size, inStock }[]` in ascending size order. Stock counts and descriptions are not included.
- **`400`:** an unknown or repeated `category` or `sort` value returns `{ success: false, error: 'Validation failed', fieldErrors }`.

#### `GET /api/products/:slug`

Public product detail.

- **`200`:** `{ success: true, data: { product: ProductDetail } }`. The product has `id`, `name`, `slug`, `price` (kobo), `category`, `description`, `images` and `sizes`.
  - `images` lists local image paths, main photo (`imageUrl`) first, then any extra photos. It may be empty.
  - `sizes` is `{ size, inStock, lowStock }[]` in ascending size order. `lowStock` is `true` when 1 to 3 pairs are left (`LOW_STOCK_THRESHOLD`). Stock counts are never included.
- **`404`:** `{ success: false, error: 'Product not found' }` when no product has that slug. A slug that doesn't match the shared `productSlugSchema` (lowercase letters and digits joined by single hyphens, at most 100 characters) also returns `404` without querying the database.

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

- Each item is `{ productId, size, quantity, product: { name, slug, imageUrl? } | null, unitPrice, lineTotal, status, canIncrease, lowStock }`.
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
  - "EU 42 is sold out.";
  - "We don't have any more of EU 42 in stock.";
  - "You can have up to 10 pairs of one size.";
  - "Your cart changed. Please try again." when a concurrent change got there first.
- Stock is checked, but not reserved, when an item is added or changed. Checkout makes the final stock decision.

### Admin Routes

Require a valid authentication token and the admin role:

- Creating products.
- Updating products.
- Deleting products.
- Managing all orders.
