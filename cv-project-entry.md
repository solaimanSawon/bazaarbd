# সিভিতে বসানোর মতো প্রকল্পের বিবরণ — BazaarBD

## English (for CV)

**BazaarBD — Multi-vendor E-commerce Marketplace**
React, Node.js, Express, SQLite, JWT

- Built a full-stack marketplace with three role-based panels: customers shop
  with cart, wishlist, coupons and order tracking; sellers manage their own
  shop, stock and fulfilment; admins monitor revenue, users and coupons.
- Implemented transactional checkout that checks and decrements stock
  atomically to prevent overselling, with cancellation restoring stock and a
  step-by-step order status flow (pending → confirmed → shipped → delivered).
- Added seller commission and payout calculation, low-stock alerts,
  verified-purchase reviews, audit logging and bcrypt + JWT authentication.
- Covered auth, checkout math, stock movement and dashboards with 20
  end-to-end smoke tests; deployed live with seeded demo accounts.

Live demo: https://bazaarbd-o49i.onrender.com
GitHub: https://github.com/solaimanSawon/bazaarbd

## ছোট সংস্করণ (জায়গা কম হলে)

**BazaarBD — Multi-vendor E-commerce Marketplace** (React, Node.js, Express, SQLite):
Role-based customer/seller/admin panels, transactional checkout with stock
control, coupons, commission and payout tracking, verified reviews, and
20 end-to-end tests. Live demo and source code linked.

## সাক্ষাৎকারে বলার মতো মূল পয়েন্ট

- টাকার হিসাব পূর্ণ সংখ্যায় (integer taka) — ভগ্নাংশের গোলমাল নেই।
- অর্ডার তৈরির সময় মজুত যাচাই, মজুত কমানো ও অর্ডার লেখা এক লেনদেনে হয়,
  তাই দুজন একসঙ্গে শেষ পণ্যটা কিনতে পারে না।
- বিক্রেতা শুধু নিজের পণ্য ও নিজের অর্ডার ছুঁতে পারে; প্রতিটি সুরক্ষিত
  পথে ভূমিকা যাচাই হয়।
- রিভিউ শুধু পণ্য হাতে পাওয়া ক্রেতার — ভুয়া রিভিউ আটকানো যায়।
- পরের ধাপ: আসল পেমেন্ট গেটওয়ে (SSLCommerz/bKash), ছবি আপলোড,
  PostgreSQL-এ যাওয়া।
