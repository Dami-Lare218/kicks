# Admin Area

## Access Control

- The admin area is gated by the `admin` role on both the server and the client.
- All admin actions must be authorised through server-side middleware. `server/src/routes/admin.ts` applies `requireAuth` then `requireAdmin` to the whole router, so every route under `/api/admin`, including any added later, needs a valid token (`401`) and the admin role read from the database (`403`).
- The client-side role check only controls which UI elements and pages are displayed.
- Never rely on client-side role checks as the security mechanism.

## Creating an Admin

- There is no signup or API path to admin. An existing account is promoted from the command line, against the database in `server/.env`:

  ```bash
  npm run admin:promote --workspace=@kicks/server -- <email>
  ```

- It is **promote-only**. It sets `customer → admin` with one conditional update. An account that is already an admin is reported and left unchanged. Nothing ever demotes an admin; to remove the role, change the user in the database.

## Product Management

Admins can:

- Create products.
- Edit existing products: name, description, category, price, photos, and stock for each size variant.
- Archive and restore products. Products are **never deleted**.

### Rules

- **Categories** are the fixed `PRODUCT_CATEGORIES`. There is no category management.
- **Price** is a whole number of kobo, zero or more. The form takes naira, and ₦0 is allowed.
- **Stock** is a whole number of pairs, zero or more, per EU size. A product has 1 to 20 sizes, with no size repeated.
- **Photos:** a main photo plus up to 4 extras, uploaded to Cloudinary through the server (see `docs/security.md`). Removing a photo never deletes it from Cloudinary, because past orders may still show it. Unused uploads stay in the folder until a later clean-up.
- **The slug (web address)** is chosen at creation and can never change.
- **Stock the admin sees and sets is the pairs customers can still buy.** Pairs held by checkouts in progress are shown separately ("on hold") and are never edited.
- **Edits are a compare-and-set** (see `docs/database.md`). An edit is refused with `409`, and writes nothing, in these cases:
  - another admin changed the product since it was loaded;
  - a checkout changed a size's stock since it was loaded;
  - the edit removes a size that a checkout is holding.
    The form then offers **Reload**.

### Archiving

- **An archived product:**
  - is hidden from the catalogue, the product page and the landing page;
  - can't be added to a cart;
  - shows as "unavailable" in carts that already hold it, which blocks checkout.
- **Checkouts already in progress** finish or release normally.
- **Past orders** keep their own copy of name, price and photo, so archiving or editing a product never changes them.
- **Restoring** puts it back on sale with its stock and photos.
- **Both are safe to repeat.** In the admin UI both are confirmed in a dialog.

## Order Management

Admins can:

- View all customer orders.
- Update order status.
- Mark Cash on Delivery (COD) orders as paid.

(Not built yet.)

## Store Statistics

- Admins can view basic store statistics. (Not built yet.)

## Admin Data Security

- Admins must never see customer passwords.
- Admins must never see customer payment card data.

## Frontend Organisation

- The admin UI lives under an `/admin` route group on the client (`client/src/features/admin`, pages in `client/src/pages/admin`):
  - `/admin` redirects to `/admin/products`;
  - `/admin/products` is the product table (`?status=active|archived|all`);
  - `/admin/products/new` and `/admin/products/:productId/edit` use the shared product form;
  - any other `/admin/...` address redirects to the product table.
- Admin pages communicate with admin-only API routes (see `docs/api.md`).
- Access to admin API routes must be authorised by server-side middleware.
- Layout and component conventions are in `docs/ui.md` (Admin Area Layout Patterns).
