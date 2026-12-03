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
