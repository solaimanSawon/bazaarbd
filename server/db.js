'use strict';

/*
 * PostgreSQL data layer (Neon in production, local Postgres in development).
 * A tiny prepare()/get()/all()/run() adapter keeps route code readable and
 * converts ? placeholders to Postgres $1..$n. Transactions use
 * AsyncLocalStorage so nested prepare() calls join the open transaction.
 */

const { Pool } = require('pg');
const { AsyncLocalStorage } = require('async_hooks');
const bcrypt = require('bcryptjs');

const connectionString = process.env.DATABASE_URL
  || 'postgres://bazaarbd:bazaarbd@localhost:5432/bazaarbd';
const pool = new Pool({
  connectionString,
  ssl: /neon\.tech|sslmode=require/.test(connectionString)
    ? { rejectUnauthorized: false } : undefined,
  max: 10,
});
const txContext = new AsyncLocalStorage();

function toPg(sql) {
  let i = 0;
  let out = sql.replace(/\?/g, () => `$${++i}`);
  out = out.replace(/\bMAX\(/g, 'GREATEST(');
  if (/INSERT OR IGNORE INTO/i.test(out)) {
    out = out.replace(/INSERT OR IGNORE INTO/i, 'INSERT INTO');
    out = /RETURNING/i.test(out)
      ? out.replace(/RETURNING/i, 'ON CONFLICT DO NOTHING RETURNING')
      : out + ' ON CONFLICT DO NOTHING';
  }
  return out;
}

const TABLES_WITH_ID = new Set(['users','categories','products','orders','order_items',
  'reviews','questions','coupons','notifications','newsletter','audit_log']);

function normalizeRow(row) {
  if (!row) return row;
  for (const key of ['n', 'product_count', 'total_sold', 'revenue', 'units', 'orders']) {
    if (typeof row[key] === 'string' && /^\d+$/.test(row[key])) row[key] = Number(row[key]);
  }
  return row;
}

async function exec(sql, params) {
  const client = txContext.getStore() || pool;
  const result = await client.query(toPg(sql), params);
  return result.rows.map(normalizeRow);
}

const db = {
  prepare(sql) {
    return {
      async get(...params) { return (await exec(sql, params))[0]; },
      async all(...params) { return exec(sql, params); },
      async run(...params) {
        let statement = sql;
        const insert = statement.match(/INSERT(?: OR IGNORE)? INTO (\w+)/i);
        if (insert && TABLES_WITH_ID.has(insert[1]) && !/RETURNING/i.test(statement)) {
          statement += ' RETURNING id';
        }
        const rows = await exec(statement, params);
        return { lastInsertRowid: rows[0] ? rows[0].id : null };
      },
    };
  },
  async transaction(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await txContext.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  },
};

async function audit(actorId, action, detail = '') {
  await db.prepare('INSERT INTO audit_log (actor_id, action, detail) VALUES (?, ?, ?)')
    .run(actorId || null, action, detail);
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer','seller','admin')),
  shop_name TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT 'email',
  provider_id TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS categories (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  icon TEXT NOT NULL DEFAULT '🛍️'
);
CREATE TABLE IF NOT EXISTS products (
  id SERIAL PRIMARY KEY,
  seller_id INTEGER NOT NULL REFERENCES users(id),
  category_id INTEGER NOT NULL REFERENCES categories(id),
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL CHECK (price >= 0),
  compare_price INTEGER NOT NULL DEFAULT 0,
  stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  emoji TEXT NOT NULL DEFAULT '🛍️',
  image_url TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#f1f5f9',
  is_active INTEGER NOT NULL DEFAULT 1,
  sold_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','confirmed','shipped','delivered','cancelled')),
  subtotal INTEGER NOT NULL,
  discount INTEGER NOT NULL DEFAULT 0,
  delivery_fee INTEGER NOT NULL DEFAULT 0,
  total INTEGER NOT NULL,
  coupon_code TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'cod',
  payment_status TEXT NOT NULL DEFAULT 'unpaid',
  address TEXT NOT NULL,
  phone TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS order_items (
  id SERIAL PRIMARY KEY,
  order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id),
  seller_id INTEGER NOT NULL REFERENCES users(id),
  product_name TEXT NOT NULL,
  unit_price INTEGER NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);
CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, customer_id)
);
CREATE TABLE IF NOT EXISTS wishlist (
  customer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  PRIMARY KEY (customer_id, product_id)
);
CREATE TABLE IF NOT EXISTS coupons (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  percent INTEGER NOT NULL CHECK (percent BETWEEN 1 AND 90),
  min_subtotal INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS questions (
  id SERIAL PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  question TEXT NOT NULL,
  answer TEXT NOT NULL DEFAULT '',
  answered_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS newsletter (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS audit_log (
  id SERIAL PRIMARY KEY,
  actor_id INTEGER,
  action TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

async function seed() {
  const userCount = (await db.prepare('SELECT COUNT(*) AS n FROM users').get()).n;
  if (userCount > 0) return;

  const insertUser = db.prepare(
    'INSERT INTO users (name, email, password_hash, role, shop_name, phone) VALUES (?, ?, ?, ?, ?, ?)'
  );
  const hash = (pw) => bcrypt.hashSync(pw, 10);
  const adminId = (await insertUser.run('Admin', 'admin@bazaarbd.demo', hash('Admin@123'), 'admin', '', '01700000001')).lastInsertRowid;
  const seller1 = (await insertUser.run('Rahim Uddin', 'seller@bazaarbd.demo', hash('Seller@123'), 'seller', 'Rahim Electronics', '01700000002')).lastInsertRowid;
  const seller2 = (await insertUser.run('Fatema Begum', 'seller2@bazaarbd.demo', hash('Seller@123'), 'seller', 'Fatema Fashion House', '01700000003')).lastInsertRowid;
  await insertUser.run('Demo Customer', 'customer@bazaarbd.demo', hash('Customer@123'), 'customer', '', '01700000004');

  const insertCategory = db.prepare('INSERT INTO categories (name, icon) VALUES (?, ?)');
  const cats = {};
  for (const [name, icon] of [
    ['Electronics', '📱'], ['Fashion', '👕'], ['Home & Living', '🏠'],
    ['Beauty', '💄'], ['Grocery', '🛒'], ['Sports', '⚽'],
  ]) cats[name] = (await insertCategory.run(name, icon)).lastInsertRowid;

  const insertProduct = db.prepare(`
    INSERT INTO products (seller_id, category_id, name, description, price, compare_price, stock, emoji, color, sold_count, image_url)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const products = [
    [seller1, cats.Electronics, 'Wireless Bluetooth Earbuds Pro', 'Bluetooth 5.3, 30-hour case battery, IPX5 splash proof. 6-month warranty.', 1450, 2200, 48, '🎧', '#e0e7ff', 132, 'https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=800&q=80&auto=format&fit=crop'],
    [seller1, cats.Electronics, '20000mAh Fast Power Bank', '22.5W fast charging, dual output, LED display.', 1650, 2400, 35, '🔋', '#fef3c7', 98, 'https://images.unsplash.com/photo-1609091839311-d5365f9ff1c5?w=800&q=80&auto=format&fit=crop'],
    [seller1, cats.Electronics, 'Smart Watch Series 9', 'AMOLED display, heart-rate and SpO2 tracking, Bluetooth calling.', 2890, 4500, 22, '⌚', '#dcfce7', 76, 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=800&q=80&auto=format&fit=crop'],
    [seller1, cats.Electronics, 'Mechanical RGB Keyboard', 'Hot-swappable switches, aluminium body, Bangla-English keycaps.', 3250, 4200, 15, '⌨️', '#fce7f3', 41, 'https://images.unsplash.com/photo-1618384887929-16ec33fab9ef?w=800&q=80&auto=format&fit=crop'],
    [seller2, cats.Fashion, 'Premium Cotton Panjabi', '100% cotton, breathable summer fabric. Sizes M-XXL.', 1250, 1850, 60, '👔', '#ffedd5', 210, 'https://images.unsplash.com/photo-1596755094514-f87e34085b2c?w=800&q=80&auto=format&fit=crop'],
    [seller2, cats.Fashion, 'Jamdhani Cotton Saree', 'Traditional Jamdhani weave, 12 haat with blouse piece.', 2450, 3600, 18, '🥻', '#ffe4e6', 64, 'https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=800&q=80&auto=format&fit=crop'],
    [seller2, cats.Fashion, 'Running Sports Shoes', 'Lightweight mesh, cushioned sole. Sizes 39-44.', 1890, 2800, 40, '👟', '#e0f2fe', 88, 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=800&q=80&auto=format&fit=crop'],
    [seller2, cats.Fashion, 'Leather Wallet for Men', 'Genuine leather, RFID-safe card slots.', 850, 1300, 75, '👛', '#fef9c3', 154, 'https://images.unsplash.com/photo-1627123424574-724758594e93?w=800&q=80&auto=format&fit=crop'],
    [seller1, cats['Home & Living'], 'Electric Kettle 1.8L', 'Stainless steel, auto shut-off, 1500W.', 1150, 1600, 30, '🫖', '#ede9fe', 57, 'https://images.unsplash.com/photo-1594213114663-d94db9b17125?w=800&q=80&auto=format&fit=crop'],
    [seller2, cats.Beauty, 'Organic Hair Oil 200ml', 'Coconut and amla based, for hair fall control.', 450, 650, 90, '🧴', '#dcfce7', 301, 'https://images.unsplash.com/photo-1526947425960-945c6e72858f?w=800&q=80&auto=format&fit=crop'],
    [seller1, cats.Grocery, 'Premium Miniket Rice 5kg', 'Fresh harvest, stone-free, vacuum packed.', 390, 450, 120, '🍚', '#fef3c7', 420, 'https://images.unsplash.com/photo-1586201375761-83865001e31c?w=800&q=80&auto=format&fit=crop'],
    [seller2, cats.Sports, 'Professional Cricket Bat', 'Kashmir willow, full size, free cover included.', 2750, 3500, 12, '🏏', '#ffedd5', 33, 'https://images.unsplash.com/photo-1531415074968-036ba1b575da?w=800&q=80&auto=format&fit=crop'],
  ];
  for (const p of products) await insertProduct.run(...p);

  const insertCoupon = db.prepare('INSERT INTO coupons (code, percent, min_subtotal) VALUES (?, ?, ?)');
  await insertCoupon.run('WELCOME10', 10, 500);
  await insertCoupon.run('EID25', 25, 2000);
  await insertCoupon.run('FREESHIP', 5, 1000);

  await audit(adminId, 'seed', 'Demo data created');
}


async function initDb() {
  await pool.query(SCHEMA);
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS provider TEXT NOT NULL DEFAULT 'email'");
  await pool.query("ALTER TABLE users ADD COLUMN IF NOT EXISTS provider_id TEXT NOT NULL DEFAULT ''");
  await seed();
}

module.exports = { db, audit, pool, initDb };
