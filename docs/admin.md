# Admin Area

## Access Control

- The admin area is gated by the `admin` role on both the server and the client.
- All admin actions must be authorised through server-side middleware.
- The client-side role check only controls which UI elements and pages are displayed.
- Never rely on client-side role checks as the security mechanism.

## Product Management

Admins can:

- Create products.
- Edit existing products.
- Delete products.
- Set and manage stock for each size variant.

## Order Management

Admins can:

- View all customer orders.
- Update order status.
- Mark Cash on Delivery (COD) orders as paid.

## Store Statistics

- Admins can view basic store statistics.

## Admin Data Security

- Admins must never see customer passwords.
- Admins must never see customer payment card data.

## Frontend Organisation

- The admin UI lives under an `/admin` route group on the client.
- Admin pages communicate with admin-only API routes.
- Access to admin API routes must be authorised by server-side middleware.
