# BazaarBD — Multi-vendor E-commerce Marketplace

**▶ Live Demo: [https://bazaarbd-o49i.onrender.com](https://bazaarbd-o49i.onrender.com)**

A full-stack e-commerce marketplace for Bangladesh where multiple sellers run
their own shops, customers order with Cash on Delivery / bKash / Nagad / card,
and an admin oversees the whole platform.

**Stack:** React 19 · Node.js · Express 5 · PostgreSQL (Neon) · JWT auth · Vite

## Demo accounts

| Role | Email | Password |
| --- | --- | --- |
| Customer | customer@bazaarbd.demo | Customer@123 |
| Seller | seller@bazaarbd.demo | Seller@123 |
| Seller 2 | seller2@bazaarbd.demo | Seller@123 |
| Admin | admin@bazaarbd.demo | Admin@123 |

## Features

**Customers**
- Browse with product photos, flash-sale countdown, category tiles, recently viewed
- Search, filter by category, price range, rating and stock; sort by price / popularity / discount
- Product details with reviews, ratings and related products
- Cart, wishlist, coupons (try `WELCOME10`), free delivery over ৳1,000
- Checkout with COD, bKash, Nagad or card; order tracking; order cancellation
- Google social login (OAuth 2.0) alongside email/password accounts
- Reviews restricted to customers who actually received the product
- Product Q&A with seller answers, seller shop pages, order notifications
- Printable invoices for every order

**Sellers**
- Own shop with product CRUD (price, compare price, stock, category)
- Dashboard: gross sales, 8% marketplace commission, payout, units, orders
- Low-stock warnings and order fulfilment (pending → confirmed → shipped → delivered)

**Admin**
- Platform statistics: revenue, orders by status, top products
- User management with role changes (customer / seller / admin)
- Coupon management

**Engineering details**
- Money stored as integer taka — no floating-point rounding bugs
- Checkout runs in a database transaction: stock is checked, decremented and
  the order is written atomically, so overselling is impossible
- Cancellation restores stock; order status can only move one step at a time
- Role-based authorization on every protected route; sellers can only touch
  their own products and orders
- Passwords hashed with bcrypt; sessions via signed JWTs
- Audit log for registrations, product changes, orders and role changes
- 31 end-to-end smoke tests covering auth, checkout math, stock movement,
  status flow, review gating and dashboards (`npm test`)

## Run locally

```bash
npm install --include=dev
npm run build
npm start
```

Set DATABASE_URL to a PostgreSQL connection string (Neon free tier works), then open http://localhost:3000 — demo data is seeded automatically on first run.

For frontend development with hot reload: `npm run dev` (proxies `/api` to port 3000).

## Project structure

```
bazaarbd/
  server/
    index.js     REST API: auth, catalogue, orders, seller & admin panels
    db.js        SQLite schema, seed data, audit log
  src/
    App.jsx      React SPA: shop, product, cart, checkout, dashboards
    style.css
  test/
    smoke.test.js  end-to-end API tests
  render.yaml    one-click deploy blueprint
```

## Roadmap

- Real payment gateway integration (SSLCommerz / bKash PGW)
- Product image uploads and order email/SMS notifications
- PostgreSQL migration and Redis caching for scale
- Seller payout settlement reports
