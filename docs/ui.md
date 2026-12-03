> When building or editing any frontend UI, always use the `frontend-design` skill. Follow its guidance for visual design, layout, typography, spacing, component quality and responsive behaviour.

# Kicks UI Guidelines

## Design Direction

- Build the UI using shadcn/ui and Tailwind CSS.
- Draw visual inspiration from Shopify storefronts.
- The design should be clean, product-first and use generous whitespace.
- Prioritise clear product presentation, intuitive navigation and a consistent user experience.

## Component Conventions

- shadcn/ui primitives live in `/client/src/components/ui`.
- Feature components compose and reuse these primitives.
- Feature-specific components belong in `/client/src/features/[feature]`.
- Keep components reusable, consistent and appropriately separated by responsibility.

## Storefront Layout Patterns

1. **Product Grid** — product listings and product cards.
2. **Product Detail** — product information, images, size selection and stock presentation.
3. **Cart Drawer** — shopping cart items, quantities and order summary.
4. **Checkout** — customer information, shipping details, payment selection and order confirmation.

## Admin Area Layout Patterns

1. **Data Tables** — displaying and managing products and orders.
2. **Forms** — creating and editing product and order information.
3. **Stat Cards** — displaying key administrative metrics.

## Design Tokens

Design tokens are defined as Tailwind design tokens. Values marked TBD are not yet decided; do not invent values or token names until they are established.

| Token                  | Value |
| ---------------------- | ----- |
| Type scale             | TBD   |
| Spacing                | TBD   |
| Border radius          | TBD   |
| Responsive breakpoints | TBD   |
