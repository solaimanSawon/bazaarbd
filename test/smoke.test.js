'use strict';

/* End-to-end smoke test: auth, catalogue, checkout with coupon,
 * stock movement, order status flow, review gate, dashboards. */

const { spawn } = require('child_process');
const path = require('path');

const PORT = 3109;
const BASE = `http://localhost:${PORT}`;
let failures = 0;
const check = (name, cond) => {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`);
  if (!cond) failures += 1;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(method, url, body, token) {
  const res = await fetch(BASE + url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

async function main() {
  const server = spawn('node', ['server/index.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'pipe',
  });
  try {
    await wait(1200);
    const health = await call('GET', '/health');
    check('health endpoint', health.data.ok === true);

    const catalogue = await call('GET', '/api/products');
    check('seeded catalogue loads', catalogue.data.products.length >= 10);
    const product = catalogue.data.products.find((p) => p.stock >= 3);
    const stockBefore = product.stock;

    const wrong = await call('POST', '/api/auth/login',
      { email: 'customer@bazaarbd.demo', password: 'wrong-password' });
    check('wrong password rejected', wrong.status === 401);

    const customer = await call('POST', '/api/auth/login',
      { email: 'customer@bazaarbd.demo', password: 'Customer@123' });
    check('customer login', Boolean(customer.data.token));
    const cToken = customer.data.token;

    const reviewEarly = await call('POST', `/api/products/${product.id}/reviews`,
      { rating: 5, comment: 'Too early' }, cToken);
    check('review blocked before delivery', reviewEarly.status === 403);

    const order = await call('POST', '/api/orders', {
      items: [{ product_id: product.id, quantity: 2 }],
      address: 'House 1, Road 2, Dhanmondi, Dhaka',
      phone: '01700000004',
      payment_method: 'cod',
      coupon_code: 'WELCOME10',
    }, cToken);
    check('order placed', order.status === 201);
    check('coupon discount applied', order.data.order.discount > 0);
    check('total math is correct',
      order.data.order.total ===
        order.data.order.subtotal - order.data.order.discount + order.data.order.delivery_fee);
    const orderId = order.data.order.id;

    const after = await call('GET', `/api/products/${product.id}`);
    check('stock decreased by quantity', after.data.product.stock === stockBefore - 2);

    const oversell = await call('POST', '/api/orders', {
      items: [{ product_id: product.id, quantity: 99999 }],
      address: 'Dhaka', phone: '01700000004', payment_method: 'cod',
    }, cToken);
    check('overselling blocked', oversell.status === 400);

    const sellerEmail = product.shop_name === 'Fatema Fashion House'
      ? 'seller2@bazaarbd.demo' : 'seller@bazaarbd.demo';
    const seller = await call('POST', '/api/auth/login',
      { email: sellerEmail, password: 'Seller@123' });
    const sToken = seller.data.token;
    const skip = await call('PUT', `/api/orders/${orderId}/status`, { status: 'delivered' }, sToken);
    check('status cannot skip steps', skip.status === 400);
    for (const status of ['confirmed', 'shipped', 'delivered']) {
      const step = await call('PUT', `/api/orders/${orderId}/status`, { status }, sToken);
      check(`order moved to ${status}`, step.status === 200);
    }

    const review = await call('POST', `/api/products/${product.id}/reviews`,
      { rating: 5, comment: 'Great quality, fast delivery!' }, cToken);
    check('review allowed after delivery', review.status === 201);

    const dash = await call('GET', '/api/seller/dashboard', null, sToken);
    check('seller dashboard has revenue', dash.data.revenue > 0);
    check('commission is 8%', dash.data.commission === Math.floor(dash.data.revenue * 0.08));

    const forbidden = await call('GET', '/api/admin/stats', null, cToken);
    check('customer blocked from admin', forbidden.status === 403);
    const admin = await call('POST', '/api/auth/login',
      { email: 'admin@bazaarbd.demo', password: 'Admin@123' });
    const stats = await call('GET', '/api/admin/stats', null, admin.data.token);
    check('admin stats load', stats.data.orders >= 1 && stats.data.revenue > 0);

    const second = await call('POST', '/api/orders', {
      items: [{ product_id: product.id, quantity: 1 }],
      address: 'Dhaka', phone: '01700000004', payment_method: 'bkash',
    }, cToken);
    const stockMid = (await call('GET', `/api/products/${product.id}`)).data.product.stock;
    await call('POST', `/api/orders/${second.data.order.id}/cancel`, {}, cToken);
    const stockRestored = (await call('GET', `/api/products/${product.id}`)).data.product.stock;
    check('cancellation restores stock', stockRestored === stockMid + 1);

    const question = await call('POST', `/api/products/${product.id}/questions`,
      { question: 'Is there a warranty?' }, cToken);
    check('customer can ask a question', question.status === 201);
    const answer = await call('PUT', `/api/questions/${question.data.id}/answer`,
      { answer: 'Yes, 6 months seller warranty.' }, sToken);
    check('seller can answer question', answer.status === 200);
    const detail = await call('GET', `/api/products/${product.id}`);
    check('answer visible on product page',
      detail.data.questions.some((q) => q.answer.includes('warranty')));
    check('product has a photo', Boolean(detail.data.product.image_url));

    const notifs = await call('GET', '/api/notifications', null, cToken);
    check('customer got order notifications', notifs.data.notifications.length >= 2);
    await call('POST', '/api/notifications/read-all', {}, cToken);
    const notifsAfter = await call('GET', '/api/notifications', null, cToken);
    check('notifications marked read', notifsAfter.data.unread === 0);

    const shop = await call('GET', `/api/shops/${product.seller_id}`);
    check('shop page loads with products', shop.data.products.length >= 1 && Boolean(shop.data.shop.shop_name));
    const filtered = await call('GET', '/api/products?minPrice=1000&maxPrice=2000&inStock=1&sort=discount');
    check('price and stock filters work',
      filtered.data.products.every((x) => x.price >= 1000 && x.price <= 2000 && x.stock > 0));

    const statsPublic = await call('GET', '/api/stats');
    check('public stats load', statsPublic.data.products >= 10 && statsPublic.data.sold > 0);
    const sub = await call('POST', '/api/newsletter', { email: 'reader@example.com' });
    check('newsletter subscribe works', sub.status === 201);
    const subBad = await call('POST', '/api/newsletter', { email: 'not-an-email' });
    check('newsletter rejects bad email', subBad.status === 400);

    const providers = await call('GET', '/api/auth/providers');
    check('social login providers endpoint', 'google' in providers.data && 'facebook' in providers.data);
  } finally {
    server.kill();
  }
  console.log(failures === 0 ? '\nসব পরীক্ষা পাস।' : `\n${failures}টি পরীক্ষা ব্যর্থ।`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => { console.error('FAIL ', error.message); process.exit(1); });
