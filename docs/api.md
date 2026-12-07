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

### Customer Routes

Require a valid authentication token:

- Cart operations.
- Checkout.
- Access to the customer's own orders.

### Admin Routes

Require a valid authentication token and the admin role:

- Creating products.
- Updating products.
- Deleting products.
- Managing all orders.
