'use strict';

/*
 * BazaarBD API — multi-vendor e-commerce marketplace.
 * Roles: customer (shop, order, review), seller (own products & orders),
 * admin (everything + stats, users, coupons).
 * Money is stored as integer taka to avoid floating-point errors.
 */

const path = require('path');
const express = require('express');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { db, audit, initDb } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'bazaarbd-dev-secret-change-in-production';
const COMMISSION_PERCENT = 8;

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const wrap = (fn) => async (req, res) => {
  try { await fn(req, res); } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Server error' });
  }
};
const bad = (res, message, status = 400) => res.status(status).json({ error: message });

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return bad(res, 'Login required', 401);
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return bad(res, 'Session expired, please login again', 401);
  }
}
const requireRole = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) return bad(res, 'You do not have permission', 403);
  next();
};
async function notify(userId, message) {
  await db.prepare('INSERT INTO notifications (user_id, message) VALUES (?, ?)').run(userId, message);
}
const publicUser = (u) => ({
  id: u.id, name: u.name, email: u.email, role: u.role,
  shop_name: u.shop_name, phone: u.phone,
});
const signToken = (u) => jwt.sign(
  { id: u.id, name: u.name, email: u.email, role: u.role }, JWT_SECRET, { expiresIn: '7d' }
);

app.get('/health', (req, res) => res.json({ ok: true, service: 'bazaarbd' }));

// ------------------------------------------------------------------ auth
app.post('/api/auth/register', wrap(async (req, res) => {
  const { name, email, password, role, shop_name, phone } = req.body || {};
  if (!name || !email || !password) return bad(res, 'Name, email and password are required');
  if (password.length < 6) return bad(res, 'Password must be at least 6 characters');
  const finalRole = role === 'seller' ? 'seller' : 'customer';
  if (finalRole === 'seller' && !shop_name) return bad(res, 'Shop name is required for sellers');
  const exists = await db.prepare('SELECT id FROM users WHERE email = ?').get(email.toLowerCase());
  if (exists) return bad(res, 'This email is already registered');
  const info = await db.prepare(
    'INSERT INTO users (name, email, password_hash, role, shop_name, phone) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(name.trim(), email.toLowerCase().trim(), bcrypt.hashSync(password, 10),
    finalRole, (shop_name || '').trim(), (phone || '').trim());
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
  await audit(user.id, 'register', user.email);
  res.status(201).json({ token: signToken(user), user: publicUser(user) });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const { email, password } = req.body || {};
  const user = await db.prepare('SELECT * FROM users WHERE email = ?').get((email || '').toLowerCase());
  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return bad(res, 'Wrong email or password', 401);
  }
  res.json({ token: signToken(user), user: publicUser(user) });
}));


// ------------------------------------------------------- social login
const APP_URL = (process.env.APP_URL || 'https://bazaarbd-o49i.onrender.com').replace(/\/$/, '');
const OAUTH = {
  google: {
    id: process.env.GOOGLE_CLIENT_ID,
    secret: process.env.GOOGLE_CLIENT_SECRET,
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid email profile',
  },
  facebook: {
    id: process.env.FACEBOOK_APP_ID,
    secret: process.env.FACEBOOK_APP_SECRET,
    authUrl: 'https://www.facebook.com/v21.0/dialog/oauth',
    tokenUrl: 'https://graph.facebook.com/v21.0/oauth/access_token',
    scope: 'email,public_profile',
  },
};

app.get('/api/auth/providers', (req, res) => {
  res.json({
    google: Boolean(OAUTH.google.id && OAUTH.google.secret),
    facebook: Boolean(OAUTH.facebook.id && OAUTH.facebook.secret),
  });
});

app.get('/api/auth/:provider', (req, res) => {
  const cfg = OAUTH[req.params.provider];
  if (!cfg) return bad(res, 'Unknown provider', 404);
  if (!cfg.id || !cfg.secret) {
    return bad(res, `${req.params.provider} login is not configured yet`, 503);
  }
  const state = jwt.sign({ p: req.params.provider }, JWT_SECRET, { expiresIn: '10m' });
  const params = new URLSearchParams({
    client_id: cfg.id,
    redirect_uri: `${APP_URL}/api/auth/${req.params.provider}/callback`,
    response_type: 'code',
    scope: cfg.scope,
    state,
  });
  res.redirect(`${cfg.authUrl}?${params}`);
});

app.get('/api/auth/:provider/callback', wrap(async (req, res) => {
  const provider = req.params.provider;
  const cfg = OAUTH[provider];
  const fail = (msg) => res.redirect(`${APP_URL}/#auth_error=${encodeURIComponent(msg)}`);
  if (!cfg || !cfg.id) return fail('Login provider is not configured');
  if (req.query.error) return fail('Login was cancelled');
  try {
    jwt.verify(req.query.state || '', JWT_SECRET);
  } catch { return fail('Login session expired, please try again'); }

  const redirectUri = `${APP_URL}/api/auth/${provider}/callback`;
  let accessToken;
  if (provider === 'google') {
    const tokenRes = await fetch(cfg.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code: req.query.code, client_id: cfg.id, client_secret: cfg.secret,
        redirect_uri: redirectUri, grant_type: 'authorization_code',
      }),
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) return fail('Google login failed');
    accessToken = tokenData.access_token;
  } else {
    const params = new URLSearchParams({
      code: req.query.code, client_id: cfg.id, client_secret: cfg.secret,
      redirect_uri: redirectUri,
    });
    const tokenRes = await fetch(`${cfg.tokenUrl}?${params}`);
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) return fail('Facebook login failed');
    accessToken = tokenData.access_token;
  }

  const profileUrl = provider === 'google'
    ? 'https://www.googleapis.com/oauth2/v3/userinfo'
    : 'https://graph.facebook.com/me?fields=id,name,email';
  const profileRes = await fetch(profileUrl, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const profile = await profileRes.json();
  const providerId = String(profile.sub || profile.id || '');
  const email = (profile.email || '').toLowerCase();
  const name = profile.name || 'BazaarBD User';
  if (!providerId || !email) return fail('Could not read your profile email');

  let user = await db.prepare(
    'SELECT * FROM users WHERE provider = ? AND provider_id = ?').get(provider, providerId);
  if (!user) {
    user = await db.prepare('SELECT * FROM users WHERE email = ?').get(email);
    if (user) {
      await db.prepare('UPDATE users SET provider = ?, provider_id = ? WHERE id = ?')
        .run(provider, providerId, user.id);
      user = await db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    } else {
      const randomPassword = bcrypt.hashSync(
        `${provider}-${providerId}-${Date.now()}-${Math.random()}`, 10);
      const info = await db.prepare(
        `INSERT INTO users (name, email, password_hash, role, provider, provider_id)
         VALUES (?, ?, ?, 'customer', ?, ?)`
      ).run(name, email, randomPassword, provider, providerId);
      user = await db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
      await audit(user.id, 'register.social', `${provider}:${email}`);
    }
  }
  const payload = encodeURIComponent(JSON.stringify({
    token: signToken(user), user: publicUser(user),
  }));
  res.redirect(`${APP_URL}/#auth=${payload}`);
}));

app.get('/api/auth/me', auth, wrap(async (req, res) => {
  const user = await db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return bad(res, 'User not found', 404);
  res.json({ user: publicUser(user) });
}));

// -------------------------------------------------------------- catalogue
app.get('/api/categories', wrap(async (req, res) => {
  res.json({ categories: await db.prepare('SELECT * FROM categories ORDER BY name').all() });
}));

const productSelect = `
  SELECT p.*, c.name AS category_name, u.shop_name,
    COALESCE((SELECT AVG(rating) FROM reviews WHERE product_id = p.id), 0) AS avg_rating,
    (SELECT COUNT(*) FROM reviews WHERE product_id = p.id) AS review_count
  FROM products p
  JOIN categories c ON c.id = p.category_id
  JOIN users u ON u.id = p.seller_id`;

app.get('/api/products', wrap(async (req, res) => {
  const { search, category, sort, maxPrice, minPrice, inStock, minRating, seller } = req.query;
  const where = ['p.is_active = 1'];
  const params = [];
  if (search) { where.push('(p.name LIKE ? OR p.description LIKE ?)'); params.push(`%${search}%`, `%${search}%`); }
  if (category) { where.push('p.category_id = ?'); params.push(Number(category)); }
  if (maxPrice) { where.push('p.price <= ?'); params.push(Number(maxPrice)); }
  if (minPrice) { where.push('p.price >= ?'); params.push(Number(minPrice)); }
  if (inStock === '1') where.push('p.stock > 0');
  if (seller) { where.push('p.seller_id = ?'); params.push(Number(seller)); }
  if (minRating) {
    where.push('COALESCE((SELECT AVG(rating) FROM reviews WHERE product_id = p.id), 0) >= ?');
    params.push(Number(minRating));
  }
  const order = {
    price_asc: 'p.price ASC', price_desc: 'p.price DESC',
    popular: 'p.sold_count DESC', rating: 'avg_rating DESC',
    discount: '(CASE WHEN p.compare_price > p.price THEN 1.0 * (p.compare_price - p.price) / p.compare_price ELSE 0 END) DESC',
  }[sort] || 'p.created_at DESC, p.id DESC';
  const products = await db.prepare(
    `${productSelect} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 100`
  ).all(...params);
  res.json({ products });
}));

app.get('/api/products/:id', wrap(async (req, res) => {
  const product = await db.prepare(`${productSelect} WHERE p.id = ?`).get(req.params.id);
  if (!product) return bad(res, 'Product not found', 404);
  const reviews = await db.prepare(`
    SELECT r.*, u.name AS customer_name FROM reviews r
    JOIN users u ON u.id = r.customer_id
    WHERE r.product_id = ? ORDER BY r.created_at DESC`).all(req.params.id);
  const related = await db.prepare(
    `${productSelect} WHERE p.category_id = ? AND p.id != ? AND p.is_active = 1 LIMIT 4`
  ).all(product.category_id, product.id);
  const questions = await db.prepare(`
    SELECT q.*, u.name AS customer_name FROM questions q
    JOIN users u ON u.id = q.customer_id
    WHERE q.product_id = ? ORDER BY q.created_at DESC`).all(req.params.id);
  res.json({ product, reviews, related, questions });
}));

// ------------------------------------------------------- seller products
app.get('/api/seller/products', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const products = req.user.role === 'admin'
    ? await db.prepare(`${productSelect} ORDER BY p.id DESC`).all()
    : await db.prepare(`${productSelect} WHERE p.seller_id = ? ORDER BY p.id DESC`).all(req.user.id);
  res.json({ products });
}));

function validateProduct(body) {
  const { name, price, stock, category_id } = body || {};
  if (!name || !String(name).trim()) return 'Product name is required';
  if (!Number.isInteger(price) || price < 0) return 'Price must be a whole number of taka';
  if (!Number.isInteger(stock) || stock < 0) return 'Stock must be a whole number';
  if (!category_id) return 'Category is required';
  return null;
}

app.post('/api/seller/products', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const error = validateProduct(req.body);
  if (error) return bad(res, error);
  const b = req.body;
  const info = await db.prepare(`
    INSERT INTO products (seller_id, category_id, name, description, price, compare_price, stock, emoji, color, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    req.user.id, b.category_id, b.name.trim(), (b.description || '').trim(),
    b.price, b.compare_price || 0, b.stock, b.emoji || '🛍️', b.color || '#f1f5f9',
    (b.image_url || '').trim());
  await audit(req.user.id, 'product.create', b.name);
  res.status(201).json({ product: await db.prepare(`${productSelect} WHERE p.id = ?`).get(info.lastInsertRowid) });
}));

app.put('/api/seller/products/:id', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const existing = await db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return bad(res, 'Product not found', 404);
  if (req.user.role !== 'admin' && existing.seller_id !== req.user.id) return bad(res, 'Not your product', 403);
  const error = validateProduct(req.body);
  if (error) return bad(res, error);
  const b = req.body;
  await db.prepare(`
    UPDATE products SET category_id = ?, name = ?, description = ?, price = ?,
      compare_price = ?, stock = ?, emoji = ?, color = ?, image_url = ?, is_active = ?
    WHERE id = ?`).run(
    b.category_id, b.name.trim(), (b.description || '').trim(), b.price,
    b.compare_price || 0, b.stock, b.emoji || '🛍️', b.color || '#f1f5f9',
    (b.image_url || existing.image_url || '').trim(),
    b.is_active === 0 ? 0 : 1, req.params.id);
  await audit(req.user.id, 'product.update', b.name);
  res.json({ product: await db.prepare(`${productSelect} WHERE p.id = ?`).get(req.params.id) });
}));

app.delete('/api/seller/products/:id', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const existing = await db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!existing) return bad(res, 'Product not found', 404);
  if (req.user.role !== 'admin' && existing.seller_id !== req.user.id) return bad(res, 'Not your product', 403);
  await db.prepare('UPDATE products SET is_active = 0 WHERE id = ?').run(req.params.id);
  await audit(req.user.id, 'product.deactivate', existing.name);
  res.json({ ok: true });
}));

// ---------------------------------------------------------------- orders
async function orderWithItems(order) {
  const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
  return { ...order, items };
}

app.post('/api/orders', auth, wrap(async (req, res) => {
  const { items, address, phone, payment_method, coupon_code } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) return bad(res, 'Cart is empty');
  if (!address || !phone) return bad(res, 'Delivery address and phone are required');

  const createOrder = () => db.transaction(async () => {
    let subtotal = 0;
    const lines = [];
    for (const item of items) {
      const product = await db.prepare('SELECT * FROM products WHERE id = ? AND is_active = 1').get(item.product_id);
      if (!product) throw new Error(`Product ${item.product_id} is not available`);
      const qty = Number(item.quantity);
      if (!Number.isInteger(qty) || qty < 1) throw new Error('Invalid quantity');
      if (product.stock < qty) throw new Error(`Only ${product.stock} left in stock: ${product.name}`);
      subtotal += product.price * qty;
      lines.push({ product, qty });
    }
    let discount = 0;
    let coupon = '';
    if (coupon_code) {
      const row = await db.prepare('SELECT * FROM coupons WHERE code = ? AND is_active = 1')
        .get(String(coupon_code).toUpperCase());
      if (!row) throw new Error('Coupon is not valid');
      if (subtotal < row.min_subtotal) throw new Error(`Coupon needs a minimum order of ৳${row.min_subtotal}`);
      discount = Math.floor((subtotal * row.percent) / 100);
      coupon = row.code;
    }
    const deliveryFee = subtotal - discount >= 1000 ? 0 : 60;
    const total = subtotal - discount + deliveryFee;
    const payment = ['cod', 'bkash', 'nagad', 'card'].includes(payment_method) ? payment_method : 'cod';
    const info = await db.prepare(`
      INSERT INTO orders (customer_id, subtotal, discount, delivery_fee, total, coupon_code,
        payment_method, payment_status, address, phone)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
      req.user.id, subtotal, discount, deliveryFee, total, coupon,
      payment, payment === 'cod' ? 'unpaid' : 'paid', address.trim(), phone.trim());
    const orderId = info.lastInsertRowid;
    const insertItem = db.prepare(`
      INSERT INTO order_items (order_id, product_id, seller_id, product_name, unit_price, quantity)
      VALUES (?, ?, ?, ?, ?, ?)`);
    const decStock = db.prepare(
      'UPDATE products SET stock = stock - ?, sold_count = sold_count + ? WHERE id = ?');
    for (const { product, qty } of lines) {
      await insertItem.run(orderId, product.id, product.seller_id, product.name, product.price, qty);
      await decStock.run(qty, qty, product.id);
    }
    return orderId;
  });

  let orderId;
  try {
    orderId = await createOrder();
  } catch (error) {
    return bad(res, error.message);
  }
  await audit(req.user.id, 'order.create', `#${orderId}`);
  const sellerIds = [...new Set((await db.prepare(
    'SELECT seller_id FROM order_items WHERE order_id = ?').all(orderId)).map((r) => r.seller_id))];
  for (const sid of sellerIds) await notify(sid, `New order #${orderId} received`);
  await notify(req.user.id, `Order #${orderId} placed successfully`);
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId);
  res.status(201).json({ order: await orderWithItems(order) });
}));

app.get('/api/orders/my', auth, wrap(async (req, res) => {
  const orders = await db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ orders: await Promise.all(orders.map(orderWithItems)) });
}));

app.post('/api/orders/:id/cancel', auth, wrap(async (req, res) => {
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return bad(res, 'Order not found', 404);
  if (order.customer_id !== req.user.id && req.user.role !== 'admin') return bad(res, 'Not your order', 403);
  if (!['pending', 'confirmed'].includes(order.status)) return bad(res, 'This order can no longer be cancelled');
  await db.transaction(async () => {
    const items = await db.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
    const restock = db.prepare('UPDATE products SET stock = stock + ?, sold_count = MAX(sold_count - ?, 0) WHERE id = ?');
    for (const item of items) await restock.run(item.quantity, item.quantity, item.product_id);
    await db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(order.id);
  });
  await audit(req.user.id, 'order.cancel', `#${order.id}`);
  res.json({ ok: true });
}));

const STATUS_FLOW = ['pending', 'confirmed', 'shipped', 'delivered'];
app.put('/api/orders/:id/status', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const { status } = req.body || {};
  const order = await db.prepare('SELECT * FROM orders WHERE id = ?').get(req.params.id);
  if (!order) return bad(res, 'Order not found', 404);
  if (req.user.role === 'seller') {
    const mine = (await db.prepare('SELECT COUNT(*) AS n FROM order_items WHERE order_id = ? AND seller_id = ?')
      .get(order.id, req.user.id)).n;
    if (!mine) return bad(res, 'This order has none of your products', 403);
  }
  const current = STATUS_FLOW.indexOf(order.status);
  const next = STATUS_FLOW.indexOf(status);
  if (next === -1 || next !== current + 1) {
    return bad(res, `Order must move step by step: ${STATUS_FLOW.join(' → ')}`);
  }
  await db.prepare('UPDATE orders SET status = ?, payment_status = ? WHERE id = ?')
    .run(status, status === 'delivered' ? 'paid' : order.payment_status, order.id);
  await audit(req.user.id, 'order.status', `#${order.id} ${order.status} -> ${status}`);
  await notify(order.customer_id, `Order #${order.id} is now ${status}`);
  res.json({ ok: true });
}));

// ------------------------------------------------- seller & admin panels
app.get('/api/seller/dashboard', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const sellerId = req.user.role === 'admin' ? null : req.user.id;
  const sales = await db.prepare(`
    SELECT COALESCE(SUM(oi.unit_price * oi.quantity), 0) AS revenue,
           COALESCE(SUM(oi.quantity), 0) AS units,
           COUNT(DISTINCT oi.order_id) AS orders
    FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE o.status != 'cancelled' ${sellerId ? 'AND oi.seller_id = ?' : ''}`)
    .get(...(sellerId ? [sellerId] : []));
  const productCount = (await db.prepare(
    `SELECT COUNT(*) AS n FROM products WHERE is_active = 1 ${sellerId ? 'AND seller_id = ?' : ''}`
  ).get(...(sellerId ? [sellerId] : []))).n;
  const lowStock = await db.prepare(
    `SELECT id, name, stock FROM products WHERE is_active = 1 AND stock <= 5 ${sellerId ? 'AND seller_id = ?' : ''} ORDER BY stock`
  ).all(...(sellerId ? [sellerId] : []));
  const recentOrders = await db.prepare(`
    SELECT DISTINCT o.* FROM orders o
    JOIN order_items oi ON oi.order_id = o.id
    ${sellerId ? 'WHERE oi.seller_id = ?' : ''} ORDER BY o.id DESC LIMIT 20`)
    .all(...(sellerId ? [sellerId] : []));
  const recentWithItems = await Promise.all(recentOrders.map(orderWithItems));
  res.json({
    revenue: sales.revenue,
    commission: Math.floor((sales.revenue * COMMISSION_PERCENT) / 100),
    payout: sales.revenue - Math.floor((sales.revenue * COMMISSION_PERCENT) / 100),
    units: sales.units, orders: sales.orders, productCount, lowStock, recentOrders: recentWithItems,
  });
}));

app.get('/api/admin/stats', auth, requireRole('admin'), wrap(async (req, res) => {
  const one = async (sql) => (await db.prepare(sql).get()).n;
  const revenue = (await db.prepare(
    "SELECT COALESCE(SUM(total), 0) AS n FROM orders WHERE status != 'cancelled'").get()).n;
  const byStatus = await db.prepare('SELECT status, COUNT(*) AS n FROM orders GROUP BY status').all();
  const topProducts = await db.prepare(
    'SELECT name, sold_count, price FROM products ORDER BY sold_count DESC LIMIT 5').all();
  const recentOrders = await Promise.all((await db.prepare('SELECT * FROM orders ORDER BY id DESC LIMIT 10').all()).map(orderWithItems));
  res.json({
    users: await one('SELECT COUNT(*) AS n FROM users'),
    sellers: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'seller'"),
    products: await one('SELECT COUNT(*) AS n FROM products WHERE is_active = 1'),
    orders: await one('SELECT COUNT(*) AS n FROM orders'),
    revenue, byStatus, topProducts, recentOrders,
  });
}));

app.get('/api/admin/users', auth, requireRole('admin'), wrap(async (req, res) => {
  res.json({ users: await db.prepare(
    'SELECT id, name, email, role, shop_name, phone, created_at FROM users ORDER BY id').all() });
}));

app.put('/api/admin/users/:id/role', auth, requireRole('admin'), wrap(async (req, res) => {
  const { role } = req.body || {};
  if (!['customer', 'seller', 'admin'].includes(role)) return bad(res, 'Invalid role');
  if (Number(req.params.id) === req.user.id) return bad(res, 'You cannot change your own role');
  await db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
  await audit(req.user.id, 'user.role', `${req.params.id} -> ${role}`);
  res.json({ ok: true });
}));

app.get('/api/coupons', auth, requireRole('admin'), wrap(async (req, res) => {
  res.json({ coupons: await db.prepare('SELECT * FROM coupons ORDER BY id').all() });
}));
app.post('/api/coupons', auth, requireRole('admin'), wrap(async (req, res) => {
  const { code, percent, min_subtotal } = req.body || {};
  if (!code || !Number.isInteger(percent)) return bad(res, 'Code and percent are required');
  try {
    await db.prepare('INSERT INTO coupons (code, percent, min_subtotal) VALUES (?, ?, ?)')
      .run(String(code).toUpperCase(), percent, min_subtotal || 0);
  } catch { return bad(res, 'Coupon code already exists'); }
  res.status(201).json({ ok: true });
}));

// ------------------------------------------------------- reviews/wishlist
app.post('/api/products/:id/reviews', auth, wrap(async (req, res) => {
  const { rating, comment } = req.body || {};
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return bad(res, 'Rating must be 1-5');
  const bought = (await db.prepare(`
    SELECT COUNT(*) AS n FROM order_items oi JOIN orders o ON o.id = oi.order_id
    WHERE oi.product_id = ? AND o.customer_id = ? AND o.status = 'delivered'`)
    .get(req.params.id, req.user.id)).n;
  if (!bought) return bad(res, 'Only customers who received this product can review it', 403);
  await db.prepare(`
    INSERT INTO reviews (product_id, customer_id, rating, comment) VALUES (?, ?, ?, ?)
    ON CONFLICT(product_id, customer_id) DO UPDATE SET rating = excluded.rating, comment = excluded.comment`)
    .run(req.params.id, req.user.id, rating, (comment || '').trim());
  res.status(201).json({ ok: true });
}));

app.get('/api/wishlist', auth, wrap(async (req, res) => {
  const products = await db.prepare(`
    ${productSelect} JOIN wishlist w ON w.product_id = p.id WHERE w.customer_id = ?`)
    .all(req.user.id);
  res.json({ products });
}));
app.post('/api/wishlist/:productId', auth, wrap(async (req, res) => {
  await db.prepare('INSERT OR IGNORE INTO wishlist (customer_id, product_id) VALUES (?, ?)')
    .run(req.user.id, req.params.productId);
  res.json({ ok: true });
}));
app.delete('/api/wishlist/:productId', auth, wrap(async (req, res) => {
  await db.prepare('DELETE FROM wishlist WHERE customer_id = ? AND product_id = ?')
    .run(req.user.id, req.params.productId);
  res.json({ ok: true });
}));


// ------------------------------------------- questions, shops, notifications
app.post('/api/products/:id/questions', auth, wrap(async (req, res) => {
  const { question } = req.body || {};
  if (!question || !String(question).trim()) return bad(res, 'Question is required');
  const product = await db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  if (!product) return bad(res, 'Product not found', 404);
  const info = await db.prepare(
    'INSERT INTO questions (product_id, customer_id, question) VALUES (?, ?, ?)'
  ).run(req.params.id, req.user.id, String(question).trim());
  await notify(product.seller_id, `New question on ${product.name}`);
  res.status(201).json({ id: info.lastInsertRowid });
}));

app.put('/api/questions/:id/answer', auth, requireRole('seller', 'admin'), wrap(async (req, res) => {
  const { answer } = req.body || {};
  if (!answer || !String(answer).trim()) return bad(res, 'Answer is required');
  const q = await db.prepare(`
    SELECT q.*, p.seller_id, p.name AS product_name FROM questions q
    JOIN products p ON p.id = q.product_id WHERE q.id = ?`).get(req.params.id);
  if (!q) return bad(res, 'Question not found', 404);
  if (req.user.role !== 'admin' && q.seller_id !== req.user.id) {
    return bad(res, 'Only the seller of this product can answer', 403);
  }
  await db.prepare('UPDATE questions SET answer = ?, answered_by = ? WHERE id = ?')
    .run(String(answer).trim(), req.user.id, req.params.id);
  await notify(q.customer_id, `Seller answered your question on ${q.product_name}`);
  res.json({ ok: true });
}));

app.get('/api/shops/:sellerId', wrap(async (req, res) => {
  const shop = await db.prepare(
    "SELECT id, name, shop_name, created_at FROM users WHERE id = ? AND role IN ('seller','admin')"
  ).get(req.params.sellerId);
  if (!shop) return bad(res, 'Shop not found', 404);
  const products = await db.prepare(
    `${productSelect} WHERE p.seller_id = ? AND p.is_active = 1 ORDER BY p.sold_count DESC`
  ).all(req.params.sellerId);
  const stats = await db.prepare(`
    SELECT COUNT(*) AS product_count, COALESCE(SUM(sold_count), 0) AS total_sold
    FROM products WHERE seller_id = ? AND is_active = 1`).get(req.params.sellerId);
  res.json({ shop, products, stats });
}));

app.get('/api/notifications', auth, wrap(async (req, res) => {
  const notifications = await db.prepare(
    'SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(req.user.id);
  const unread = notifications.filter((n) => !n.is_read).length;
  res.json({ notifications, unread });
}));

app.post('/api/notifications/read-all', auth, wrap(async (req, res) => {
  await db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user.id);
  res.json({ ok: true });
}));


app.post('/api/newsletter', wrap(async (req, res) => {
  const email = String((req.body || {}).email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return bad(res, 'Valid email is required');
  await db.prepare('INSERT OR IGNORE INTO newsletter (email) VALUES (?)').run(email);
  res.status(201).json({ ok: true, message: 'Subscribed! Offers will reach your inbox.' });
}));

app.get('/api/stats', wrap(async (req, res) => {
  const one = async (sql) => (await db.prepare(sql).get()).n;
  res.json({
    products: await one('SELECT COUNT(*) AS n FROM products WHERE is_active = 1'),
    sellers: await one("SELECT COUNT(*) AS n FROM users WHERE role = 'seller'"),
    orders: await one('SELECT COUNT(*) AS n FROM orders'),
    sold: await one('SELECT COALESCE(SUM(sold_count), 0) AS n FROM products'),
    reviews: await one('SELECT COUNT(*) AS n FROM reviews'),
  });
}));

// ------------------------------------------------------------ static app
const distDir = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.use((req, res) => {
  if (req.path.startsWith('/api/')) return bad(res, 'Not found', 404);
  res.sendFile(path.join(distDir, 'index.html'), (error) => {
    if (error) res.status(200).send('BazaarBD API is running. Build the frontend with: npm run build');
  });
});

if (require.main === module) {
  initDb()
    .then(() => app.listen(PORT, () => console.log(`BazaarBD চলছে: http://localhost:${PORT}`)))
    .catch((error) => { console.error('Database init failed:', error.message); process.exit(1); });
}

module.exports = app;
