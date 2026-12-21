# BazaarBD — Architecture

## Big picture

```
Browser (React SPA)
    │  fetch() JSON + JWT in Authorization header
    ▼
Express API  (server/index.js)   ── auth, catalogue, orders, seller/admin
    │
    ▼
PostgreSQL (Neon, permanent)     ── seeded automatically on first run
```

One Node service serves both the API and the built React app, so deployment
is a single Render web service. Money is stored as integer taka everywhere.

## Database tables

| Table | Purpose | Key relations |
| --- | --- | --- |
| `users` | customers, sellers, admins (role column) | — |
| `categories` | product categories | — |
| `products` | catalogue with price, stock, photo | seller_id → users, category_id → categories |
| `orders` | order header: totals, coupon, payment, status | customer_id → users |
| `order_items` | order lines with price snapshot | order_id, product_id, seller_id |
| `reviews` | ratings, one per customer per product | product_id, customer_id |
| `questions` | product Q&A with seller answers | product_id, customer_id |
| `wishlist` | saved products | customer_id + product_id |
| `coupons` | discount codes with minimum subtotal | — |
| `notifications` | order/question alerts per user | user_id |
| `newsletter` | subscriber emails | — |
| `audit_log` | who did what, for accountability | actor_id |

## Order flow (the important part)

1. Customer checks out → API opens a **database transaction**.
2. Every product's stock is checked and decremented inside the transaction;
   if anything is short, the whole order rolls back — overselling is impossible.
3. Coupon discount, delivery fee (free over ৳1,000) and total are computed
   server-side; the client never sets prices.
4. Sellers of the ordered items and the customer get notifications.
5. Seller advances status one step at a time:
   pending → confirmed → shipped → delivered (COD becomes paid on delivery).
6. Cancellation (before shipping) restores stock in a transaction.

## Security

- Passwords hashed with bcrypt; sessions are signed JWTs (7 days).
- Every protected route checks role; sellers can only modify their own
  products and orders that contain their items.
- Reviews require a delivered order containing the product.
- User input is rendered as text in React (no raw HTML injection).

## Files

```
server/index.js   REST API (~30 endpoints)
server/db.js      PostgreSQL pool, schema, seed data, transactions
src/App.jsx       React SPA (shop, detail, cart, checkout, panels, modals)
src/style.css     design system incl. dark mode
test/smoke.test.js  31 end-to-end API tests
render.yaml       deployment blueprint
```

## Scaling path

Read replicas / connection pooling at scale, image uploads to object storage, Redis cache for the
catalogue, and a real payment gateway (SSLCommerz / bKash) are the natural
next steps; the API surface would not need to change.
