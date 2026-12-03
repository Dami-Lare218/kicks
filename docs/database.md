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

3. **Cart**
   - Represents a customer's shopping cart.

4. **Order**
   - Represents customer orders.

## Schema Conventions

All Mongoose schemas must:

- Use strict mode.
- Enable timestamps.
- Define indexes on frequently queried fields:
  - User email.
  - Product slug.
  - Order user and status.

## Data Access and Security Rules

### Customer Queries

- Every customer query must be scoped to the signed-in user's ID.
- A customer must only be able to access their own carts and orders.
- Never rely on a user ID supplied by the client as proof of ownership. Use the authenticated user's ID from the server-side authentication context.

### Admin Queries

- Admin queries must be gated by the user's admin role.
- Admin access is based on role, not customer ownership.
