> **Required:** whenever building, modifying or editing any frontend UI, always use the `frontend-design` skill. Follow its guidance for visual design, layout, typography, spacing, component quality and responsive behaviour. This requirement must not be bypassed.

# Kicks UI Guidelines

This document is the **single source of truth** for Kicks' visual identity and design system. Every page, feature and component, in both the storefront and the admin area, must follow it.

## Visual Consistency

- Use only the approved design tokens in [Design Tokens](#design-tokens): colours, typography, spacing, border radius, shadows, buttons and other visual conventions.
- Where a convention (such as shadows or button variants) is not yet recorded here, follow the existing shadcn/ui component defaults already in use, and propose a token for approval before introducing a new value.
- The storefront and the admin interface share one recognisable Kicks identity (the same palette, type, radius and component styling). Their layouts may differ to suit their purpose.

## Applying Aesthetic Changes

When an aesthetic adjustment is requested or approved:

1. First identify every existing page, component and feature it affects.
2. Apply it consistently across all of them, not only the page currently being worked on.
3. Make the change in shared design tokens (`client/src/index.css`) and reusable components rather than with isolated, one-off styling overrides.
4. Avoid duplicated styles and inconsistent design decisions.
5. Do not redesign unrelated sections without a reason.
6. If the change alters a global design decision, update this document in the same piece of work.

## Responsive Design

- All frontend work must be responsive and visually polished on desktop, tablet and mobile (see the breakpoints under [Layout](#layout)).
- Check that shared components and every design adjustment work consistently at all supported screen sizes.

## Changing the Design System

- Keep this document updated whenever an approved global design decision changes.
- Before introducing a new font, colour, spacing value or other major design convention, check the existing design system here and obtain the user's approval. Record the approved value here before using it.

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
   - It opens from the header bag button, which is shown to signed-in customers. A small Danfo badge on the bag shows the number of pairs.
   - It is built on the shadcn `Sheet` primitive (`components/ui/sheet.tsx`, Base UI `Dialog`). It slides in from the right on Paper, with an Ink overlay at 40% opacity. It is full width on phones and `sm:max-w-md` from 640px.
   - Its title is in Archivo at `text-4xl`. Lines are separated by `border-border` dividers. Each line has an 80px Shelf photo tile, a linked name, the EU size, the price, a −/+ stepper and a Remove link.
   - The summary (subtotal and checkout) is pinned to the bottom.
   - Flagged lines are dimmed and explain what to do. Quantities and stock messages never show a stock count.
4. **Checkout** — customer information, shipping details, payment selection and order confirmation.
   - `/checkout` is for signed-in customers. It uses the page container and a Display title. From `lg` it has two columns: the form on the left (`max-w-2xl`) and a sticky order summary on the right (`26rem`). It is one column on smaller screens, with the summary after the form.
   - The form has two fieldsets with `text-xl` legends: "Delivery address" (`FormField` inputs at `h-11`, a native state `<select>` styled like them, inline errors) and "Payment".
   - Payment methods are radio cards: native radios with `accent-ink` and `focus-ring`, a `border-border` card that turns `border-ink` when chosen, a title and a Slate note.
   - The order summary sits on a Shelf surface: 64px photo tiles, the EU size and pairs per line, then subtotal, "Delivery: Free" and the total, all from the server. The submit button is in the summary.
   - The confirmation page (`/checkout/confirmation/:orderId`) opens with a status panel. A completed order (paid, or COD placed) sits on a Danfo surface like the hero's shoebox label. Processing, failed and refund states stay on Paper with a border. The address, payment and summary follow.
   - In the cart drawer, a line held by a payment in progress hides Remove, disables "−" at the held quantity, and links to that order.
5. **Customer Orders** — the signed-in customer's order history (`client/src/features/orders`).
   - Both pages are for signed-in customers; a signed-out visitor goes to `/login` and comes back. They are reached from **My orders** in the account menu (lucide `Package` icon, above "Log out").
   - **My orders** (`/account/orders`) uses the page container and a Display title. Orders are rows separated by `border-border` dividers, like the cart drawer, not cards. Each whole row is one link (`focus-ring`); the order number underlines on hover.
     - From `lg`, one row per order under Slate `text-sm` column headings: Order, Placed, Items, Payment, Status, Total (right-aligned), and a Slate chevron.
     - Below `lg`, each order stacks on three lines: the order number and total; the date and pairs in Slate `text-sm`; the payment method and the status pill.
     - Loading shows Shelf pulse rows in the row shape (`motion-reduce:animate-none`). An error shows a `text-4xl` message and an outline **Try again** button. With no orders, an empty state shows "No orders yet" and a **Shop shoes** button. With 50 orders, a Slate note says only the most recent 50 are shown.
   - **Order details** (`/account/orders/:orderId`) starts with a "My orders" back link, then a Display title with the order number and a Slate "Placed" date.
     - It reuses the confirmation page's details block (`OrderDetails`): the order and payment status pills side by side, the delivery address and payment, and the Shelf order summary on the right from `lg` (one column below it).
     - An online payment that is still unconfirmed adds a Paper notice with a border and an outline **Check payment** button. The page never checks the payment on its own.
     - An unknown order, a malformed ID or another customer's order all show "We can't find that order".
   - **Status pills** (`OrderStatusBadge`) show an order status or a payment status. They use existing tokens only: 4px radius, `h-7`, `text-sm` medium, sentence-case labels.

     | Tone     | Look                                     | Used for                                                                          |
     | -------- | ---------------------------------------- | --------------------------------------------------------------------------------- |
     | Done     | `bg-danfo text-ink`                      | Order Paid or Delivered; payment Paid                                             |
     | Progress | `border border-border bg-paper text-ink` | Order Pending, Processing or Shipped; payment Awaiting payment or Pay on delivery |
     | Closed   | `bg-shelf text-slate`                    | Order Cancelled; payment Payment failed, Refund pending or Refunded               |

     Danfo for a good outcome matches the confirmation page's status panel. An unpaid cash-on-delivery order reads "Pay on delivery", never "Awaiting payment".

## Admin Area Layout Patterns

1. **Data Tables** — displaying and managing products and orders.
2. **Forms** — creating and editing product and order information.
3. **Stat Cards** — displaying key administrative metrics.

## Design Tokens

Design tokens are defined as Tailwind design tokens in `client/src/index.css`. Do not invent new values or token names; propose them for approval first and record them here before use.

**Visual concept:** a colourful, photography-led storefront. The landing page alternates surfaces: a Danfo-yellow hero (the "shoebox", with a Paper shoebox label on it), Paper product sections, and an Ink category section. Use Danfo as a surface, a small accent (such as the category arrow buttons) or the focus ring, never to colour individual words.

### Colour

| Token | Value     | Tailwind utility                         | Use                                                                           |
| ----- | --------- | ---------------------------------------- | ----------------------------------------------------------------------------- |
| Paper | `#FFFFFF` | `bg-paper` (= `bg-background`)           | Page background                                                               |
| Ink   | `#1E2430` | `text-ink` (= `text-foreground`)         | Text, primary buttons, footer                                                 |
| Danfo | `#F5B700` | `bg-danfo`                               | Hero background, small accents and focus ring; not for coloured headline text |
| Shelf | `#EEF0F2` | `bg-shelf` (= `bg-muted`)                | Product image placeholders, category tiles                                    |
| Slate | `#5B6270` | `text-slate` (= `text-muted-foreground`) | Secondary text                                                                |

The shadcn semantic variables (`--primary`, `--foreground`, `--muted`, `--muted-foreground`, `--ring`) map onto these colours.

### Typography

| Token   | Value                                                                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Display | Archivo Variable (`@fontsource-variable/archivo/wdth.css`), `font-display`, condensed `font-stretch: 75%`, weight 800, for headings |
| Body    | Geist Variable (`@fontsource-variable/geist`), `font-sans`                                                                          |

| Type scale step | Size | Tailwind utility |
| --------------- | ---- | ---------------- |
| Caption         | 12px | `text-xs`        |
| Small           | 14px | `text-sm`        |
| Body            | 16px | `text-base`      |
| Subhead         | 21px | `text-xl`        |
| Section title   | 36px | `text-4xl`       |
| Hero (mobile)   | 48px | `text-5xl`       |
| Hero (desktop)  | 72px | `text-7xl`       |

Use only these steps.

### Layout

| Token                  | Value                                                                                                             |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Spacing                | Tailwind default 4px base (`--spacing: 0.25rem`); sections `py-16` (64px) on mobile, `lg:py-24` (96px) on desktop |
| Content width          | `max-w-7xl` (1280px), horizontal padding `px-5` on mobile, `md:px-8` from tablet up                               |
| Border radius          | 4px (`--radius: 0.25rem`) everywhere                                                                              |
| Responsive breakpoints | Tailwind defaults: `sm` 640px, `md` 768px, `lg` 1024px, `xl` 1280px                                               |
| Alignment              | Left-aligned content                                                                                              |

### Imagery

- All shoe imagery is **real photography**. Do not use illustrations, cartoon graphics or drawn placeholder shoes as product visuals.
- Images live in `client/public/images` and are served locally. Do not load images from external URLs at runtime.
- Use only photos with **no visible third-party brand logos or trade dress**, so no real brand appears to be a Kicks product.
- Product photos are square 900x900 JPEGs in `images/products`, shown with `object-cover`. Category photos are in `images/categories`, framed per tile with an `object-position` class.
- Record every stock photo in the table below. When real product photos arrive with the products API, replace the temporary ones and update the table.

| File (`client/public/images/`) | Source                                                                                                  | Licence          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------- | ---------------- |
| `hero-sneakers.jpg`            | Unsplash, https://images.unsplash.com/photo-1560769629-975ec94e6a86                                     | Unsplash License |
| `categories/running.jpg`       | Pexels, https://www.pexels.com/photo/fit-runner-standing-on-racetrack-in-athletics-arena-3756165/       | Pexels License   |
| `categories/lifestyle.jpg`     | Unsplash, https://unsplash.com/photos/miWGZ02CLKI                                                       | Unsplash License |
| `categories/basketball.jpg`    | Pexels, https://www.pexels.com/photo/man-sitting-on-a-basketball-court-18095750/                        | Pexels License   |
| `categories/training.jpg`      | Pexels, https://www.pexels.com/photo/gym-tools-6740821/                                                 | Pexels License   |
| `products/stride-runner-2.jpg` | Crop of Pexels 3756165 (above)                                                                          | Pexels License   |
| `products/ikoyi-low.jpg`       | Pexels, https://www.pexels.com/photo/shallow-focus-photography-of-pair-of-red-low-top-sneakers-1240892/ | Pexels License   |
| `products/court-classic.jpg`   | Crop of Pexels 18095750 (above)                                                                         | Pexels License   |
| `products/circuit-trainer.jpg` | Crop of Pexels 6740821 (above)                                                                          | Pexels License   |
| `products/harbour-canvas.jpg`  | Pexels, https://www.pexels.com/photo/close-up-photo-of-blue-shoes-1447257/                              | Pexels License   |

Both licences allow free commercial use without required attribution. Photographer credits are on each linked page.
