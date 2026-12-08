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
     - `imageUrl`: a local `/images/...` path;
     - `images`: extra local `/images/...` paths for the detail gallery, shown after `imageUrl` (defaults to `[]`);
     - `variants`: `[{ size, stock }]`, where `size` is an EU shoe size and `stock` is a whole number ≥ 0.
   - Indexes: `slug` (unique), `{ category, price }` for the category filter and price sort, and `{ createdAt: -1 }` for the default "newest" sort.
   - Public responses never include stock counts, only `inStock` per size (`ProductSize` in `shared`). The product detail endpoint also sends `lowStock` per size (`ProductDetailSize`), which is `true` when 1 to 3 pairs are left (`LOW_STOCK_THRESHOLD`).
   - Development data comes from `npm run seed:products --workspace=@kicks/server`, which inserts or updates five products by slug in the database in `server/.env`. It refuses to run in production or against a test database. E2E fixtures are loaded separately into `kicks-test` (see `docs/testing.md`).

3. **Cart**
   - Represents a customer's shopping cart: one per user (`server/src/models/cart.ts`).
   - Fields:
     - `user`: the owner's ID, with a unique index;
     - `items`: `[{ product, size, quantity }]`, where a product and size pair appears at most once and `quantity` is a whole number from 1 to `MAX_LINE_QUANTITY` (10). A cart has at most `MAX_CART_LINES` (20) lines.
   - No price is stored. Each read loads the current products, so prices, line totals and the subtotal (whole kobo) always use today's price.
   - Lines whose product or size was deleted, sold out, or that hold more than is in stock are kept and flagged (`status`), not changed silently. They are left out of the totals. A customer can always lower a line's quantity, but can only raise it within the stock and the per-size limit.
   - Cart responses never include stock counts, only `canIncrease` and `lowStock` per line.
   - The cart is created on the first add. Stock is not reserved by the cart.

4. **Order**
   - Represents customer orders.

## Schema Conventions

All Mongoose schemas must:

- Use strict mode.
- Enable timestamps.
- Define indexes on frequently queried fields:
  - User email.
  - Product slug.
  - Cart user.
  - Order user and status.

## Data Access and Security Rules

### Customer Queries

- Every customer query must be scoped to the signed-in user's ID.
- A customer must only be able to access their own carts and orders.
- Never rely on a user ID supplied by the client as proof of ownership. Use the authenticated user's ID from the server-side authentication context.

### Admin Queries

- Admin queries must be gated by the user's admin role.
- Admin access is based on role, not customer ownership.
