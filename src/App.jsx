import { useEffect, useMemo, useState } from 'react';

const taka = (n) => '৳' + Number(n || 0).toLocaleString('en-IN');
const DEMO = [
  ['Customer', 'customer@bazaarbd.demo', 'Customer@123'],
  ['Seller', 'seller@bazaarbd.demo', 'Seller@123'],
  ['Admin', 'admin@bazaarbd.demo', 'Admin@123'],
];

async function api(path, options = {}) {
  const token = localStorage.getItem('bazaarbd-token');
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

export default function App() {
  const [user, setUser] = useState(() => JSON.parse(localStorage.getItem('bazaarbd-user') || 'null'));
  const [view, setView] = useState('shop');
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('popular');
  const [cart, setCart] = useState(() => JSON.parse(localStorage.getItem('bazaarbd-cart') || '[]'));
  const [wishlist, setWishlist] = useState([]);
  const [detail, setDetail] = useState(null);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);

  const notify = (msg) => { setToast(msg); setTimeout(() => setToast(''), 2600); };

  const loadProducts = async () => {
    setLoading(true);
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    if (category) q.set('category', category);
    if (sort) q.set('sort', sort);
    try {
      const data = await api(`/api/products?${q}`);
      setProducts(data.products);
    } catch (e) { notify(e.message); }
    setLoading(false);
  };

  useEffect(() => { api('/api/categories').then((d) => setCategories(d.categories)).catch(() => {}); }, []);
  useEffect(() => { loadProducts(); }, [search, category, sort]);
  useEffect(() => { localStorage.setItem('bazaarbd-cart', JSON.stringify(cart)); }, [cart]);
  useEffect(() => {
    if (user) api('/api/wishlist').then((d) => setWishlist(d.products.map((p) => p.id))).catch(() => {});
    else setWishlist([]);
  }, [user]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);

  const addToCart = (product) => {
    setCart((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) return prev.map((i) => i.id === product.id ? { ...i, quantity: Math.min(i.quantity + 1, product.stock) } : i);
      return [...prev, { id: product.id, name: product.name, price: product.price, emoji: product.emoji, stock: product.stock, quantity: 1 }];
    });
    notify('Added to cart');
  };

  const toggleWish = async (product) => {
    if (!user) { setView('login'); return; }
    try {
      if (wishlist.includes(product.id)) {
        await api(`/api/wishlist/${product.id}`, { method: 'DELETE' });
        setWishlist(wishlist.filter((id) => id !== product.id));
      } else {
        await api(`/api/wishlist/${product.id}`, { method: 'POST' });
        setWishlist([...wishlist, product.id]);
        notify('Saved to wishlist');
      }
    } catch (e) { notify(e.message); }
  };

  const openDetail = async (id) => {
    try { setDetail(await api(`/api/products/${id}`)); setView('detail'); window.scrollTo(0, 0); }
    catch (e) { notify(e.message); }
  };

  const logout = () => {
    localStorage.removeItem('bazaarbd-token');
    localStorage.removeItem('bazaarbd-user');
    setUser(null); setView('shop');
  };

  const go = (v) => { setView(v); window.scrollTo(0, 0); };

  return (
    <div>
      <header className="topbar">
        <button className="brand" onClick={() => go('shop')}>🛒 Bazaar<span>BD</span></button>
        <div className="searchbox">
          <input placeholder="Search products…" value={search}
            onChange={(e) => { setSearch(e.target.value); setView('shop'); }} />
        </div>
        <nav>
          <button onClick={() => go('shop')}>Shop</button>
          {user && <button onClick={() => go('orders')}>My Orders</button>}
          {user && <button onClick={() => go('wishlist')}>Wishlist ({wishlist.length})</button>}
          {user && (user.role === 'seller' || user.role === 'admin') &&
            <button onClick={() => go('seller')}>Seller Panel</button>}
          {user && user.role === 'admin' && <button onClick={() => go('admin')}>Admin</button>}
          <button className="cartbtn" onClick={() => go('cart')}>Cart ({cartCount})</button>
          {user
            ? <><span className="hello">{user.name} · {user.role}</span>
                <button onClick={logout}>Logout</button></>
            : <button className="primary small" onClick={() => go('login')}>Login</button>}
        </nav>
      </header>

      {view === 'shop' && (
        <main>
          <section className="hero">
            <div>
              <h1>Bangladesh's own multi-vendor bazaar</h1>
              <p>Many sellers, one cart. Cash on delivery, bKash, Nagad — delivered anywhere in Bangladesh.</p>
              <div className="hero-badges">
                <span>🚚 Free delivery over ৳1,000</span><span>🎟️ WELCOME10 = 10% off</span>
                <span>↩️ Easy order cancellation</span>
              </div>
            </div>
            <div className="hero-emoji">🛍️</div>
          </section>

          <div className="toolbar">
            <div className="chips">
              <button className={!category ? 'chip active' : 'chip'} onClick={() => setCategory('')}>All</button>
              {categories.map((c) => (
                <button key={c.id} className={String(category) === String(c.id) ? 'chip active' : 'chip'}
                  onClick={() => setCategory(c.id)}>{c.icon} {c.name}</button>
              ))}
            </div>
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="popular">Most popular</option>
              <option value="rating">Top rated</option>
              <option value="price_asc">Price: low to high</option>
              <option value="price_desc">Price: high to low</option>
              <option value="newest">Newest</option>
            </select>
          </div>

          {loading ? <p className="empty">Loading products…</p>
            : products.length === 0 ? <p className="empty">No products found. Try another search.</p>
            : (
              <section className="grid">
                {products.map((p) => (
                  <article key={p.id} className="card">
                    <div className="thumb" style={{ background: p.color }} onClick={() => openDetail(p.id)}>
                      <span>{p.emoji}</span>
                      {p.compare_price > p.price &&
                        <b className="off">-{Math.round((1 - p.price / p.compare_price) * 100)}%</b>}
                    </div>
                    <div className="card-body">
                      <small>{p.category_name} · {p.shop_name}</small>
                      <h3 onClick={() => openDetail(p.id)}>{p.name}</h3>
                      <div className="rating">★ {Number(p.avg_rating || 0).toFixed(1)} ({p.review_count}) · {p.sold_count} sold</div>
                      <div className="price-row">
                        <b>{taka(p.price)}</b>
                        {p.compare_price > p.price && <s>{taka(p.compare_price)}</s>}
                      </div>
                      <div className={p.stock <= 5 ? 'stock low' : 'stock'}>
                        {p.stock === 0 ? 'Out of stock' : p.stock <= 5 ? `Only ${p.stock} left!` : 'In stock'}
                      </div>
                      <div className="card-actions">
                        <button className="primary" disabled={p.stock === 0} onClick={() => addToCart(p)}>Add to Cart</button>
                        <button className="wish" onClick={() => toggleWish(p)}>
                          {wishlist.includes(p.id) ? '♥' : '♡'}
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </section>
            )}
        </main>
      )}

      {view === 'detail' && detail && (
        <ProductDetail data={detail} user={user} addToCart={addToCart}
          openDetail={openDetail} notify={notify} go={go} />
      )}
      {view === 'cart' && (
        <Cart cart={cart} setCart={setCart} cartTotal={cartTotal} user={user} go={go} />
      )}
      {view === 'checkout' && (
        <Checkout cart={cart} setCart={setCart} cartTotal={cartTotal} user={user} go={go} notify={notify} />
      )}
      {view === 'login' && <Auth setUser={setUser} go={go} notify={notify} />}
      {view === 'orders' && user && <MyOrders notify={notify} />}
      {view === 'wishlist' && user && (
        <Wishlist openDetail={openDetail} addToCart={addToCart} toggleWish={toggleWish} wishlist={wishlist} />
      )}
      {view === 'seller' && user && <SellerPanel user={user} categories={categories} notify={notify} />}
      {view === 'admin' && user && user.role === 'admin' && <AdminPanel notify={notify} />}

      <footer>
        BazaarBD — a portfolio project by a Bangladeshi developer. Demo data only, no real orders are processed.
      </footer>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function ProductDetail({ data, user, addToCart, openDetail, notify, go }) {
  const { product: p, reviews, related } = data;
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const submitReview = async () => {
    try {
      await api(`/api/products/${p.id}/reviews`, {
        method: 'POST', body: JSON.stringify({ rating, comment }),
      });
      notify('Thanks for your review!');
      openDetail(p.id);
    } catch (e) { notify(e.message); }
  };
  return (
    <main className="detail">
      <button className="link" onClick={() => go('shop')}>← Back to shop</button>
      <div className="detail-grid">
        <div className="detail-thumb" style={{ background: p.color }}>{p.emoji}</div>
        <div>
          <small>{p.category_name} · Sold by {p.shop_name}</small>
          <h1>{p.name}</h1>
          <div className="rating">★ {Number(p.avg_rating || 0).toFixed(1)} ({p.review_count} reviews) · {p.sold_count} sold</div>
          <div className="price-row big"><b>{taka(p.price)}</b>
            {p.compare_price > p.price && <s>{taka(p.compare_price)}</s>}</div>
          <p>{p.description}</p>
          <p className={p.stock <= 5 ? 'stock low' : 'stock'}>
            {p.stock === 0 ? 'Out of stock' : `${p.stock} in stock`}</p>
          <button className="primary" disabled={p.stock === 0} onClick={() => addToCart(p)}>Add to Cart</button>
        </div>
      </div>

      <h2>Reviews</h2>
      {reviews.length === 0 && <p className="empty">No reviews yet. Buy it, receive it, be the first to review.</p>}
      {reviews.map((r) => (
        <div key={r.id} className="review">
          <b>{r.customer_name}</b> <span>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span>
          <p>{r.comment}</p>
        </div>
      ))}
      {user ? (
        <div className="panel">
          <h3>Write a review</h3>
          <select value={rating} onChange={(e) => setRating(Number(e.target.value))}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}
          </select>
          <textarea placeholder="How was the product?" value={comment}
            onChange={(e) => setComment(e.target.value)} />
          <button className="primary" onClick={submitReview}>Submit review</button>
          <small>Only customers who received the product can review.</small>
        </div>
      ) : <p><button className="link" onClick={() => go('login')}>Login</button> to write a review.</p>}

      {related.length > 0 && <>
        <h2>You may also like</h2>
        <div className="grid">
          {related.map((r) => (
            <article key={r.id} className="card">
              <div className="thumb" style={{ background: r.color }} onClick={() => openDetail(r.id)}><span>{r.emoji}</span></div>
              <div className="card-body">
                <h3 onClick={() => openDetail(r.id)}>{r.name}</h3>
                <div className="price-row"><b>{taka(r.price)}</b></div>
                <button className="primary" disabled={r.stock === 0} onClick={() => addToCart(r)}>Add to Cart</button>
              </div>
            </article>
          ))}
        </div>
      </>}
    </main>
  );
}

function Cart({ cart, setCart, cartTotal, user, go }) {
  const setQty = (id, qty) => setCart(cart
    .map((i) => i.id === id ? { ...i, quantity: Math.max(0, Math.min(qty, i.stock)) } : i)
    .filter((i) => i.quantity > 0));
  if (cart.length === 0) return (
    <main><h1>Your cart</h1><p className="empty">Cart is empty.</p>
      <button className="primary" onClick={() => go('shop')}>Continue shopping</button></main>
  );
  return (
    <main>
      <h1>Your cart</h1>
      {cart.map((i) => (
        <div key={i.id} className="cart-row">
          <span className="cart-emoji">{i.emoji}</span>
          <div className="grow"><b>{i.name}</b><div>{taka(i.price)} each</div></div>
          <div className="qty">
            <button onClick={() => setQty(i.id, i.quantity - 1)}>−</button>
            <span>{i.quantity}</span>
            <button onClick={() => setQty(i.id, i.quantity + 1)}>+</button>
          </div>
          <b>{taka(i.price * i.quantity)}</b>
        </div>
      ))}
      <div className="summary">
        <div><span>Subtotal</span><b>{taka(cartTotal)}</b></div>
        <div><span>Delivery</span><b>{cartTotal >= 1000 ? 'FREE' : taka(60)}</b></div>
        <small>Free delivery on orders of ৳1,000+. Coupons apply at checkout (try WELCOME10).</small>
        <button className="primary big-btn" onClick={() => go(user ? 'checkout' : 'login')}>
          {user ? 'Checkout' : 'Login to checkout'}
        </button>
      </div>
    </main>
  );
}

function Checkout({ cart, setCart, cartTotal, user, go, notify }) {
  const [form, setForm] = useState({ address: '', phone: user?.phone || '', payment_method: 'cod', coupon_code: '' });
  const [placing, setPlacing] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const place = async () => {
    setPlacing(true);
    try {
      const data = await api('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          items: cart.map((i) => ({ product_id: i.id, quantity: i.quantity })),
          ...form,
        }),
      });
      setDone(data.order);
      setCart([]);
    } catch (e) { notify(e.message); }
    setPlacing(false);
  };

  if (done) return (
    <main className="center">
      <div className="big-emoji">🎉</div>
      <h1>Order placed!</h1>
      <p>Order <b>#{done.id}</b> · Total <b>{taka(done.total)}</b>
        {done.discount > 0 && <> (you saved {taka(done.discount)})</>}</p>
      <p>Payment: {done.payment_method.toUpperCase()} ({done.payment_status})</p>
      <button className="primary" onClick={() => go('orders')}>Track my order</button>
    </main>
  );

  return (
    <main className="narrow">
      <h1>Checkout</h1>
      <label>Delivery address</label>
      <textarea placeholder="House, road, area, city" value={form.address} onChange={set('address')} />
      <label>Phone</label>
      <input placeholder="01XXXXXXXXX" value={form.phone} onChange={set('phone')} />
      <label>Payment method</label>
      <div className="pay-options">
        {[['cod', '💵 Cash on Delivery'], ['bkash', '📱 bKash'], ['nagad', '📱 Nagad'], ['card', '💳 Card']]
          .map(([value, label]) => (
            <button key={value} className={form.payment_method === value ? 'pay active' : 'pay'}
              onClick={() => setForm({ ...form, payment_method: value })}>{label}</button>
          ))}
      </div>
      <label>Coupon code (optional)</label>
      <input placeholder="WELCOME10" value={form.coupon_code} onChange={set('coupon_code')} />
      <div className="summary">
        <div><span>Subtotal</span><b>{taka(cartTotal)}</b></div>
        <div><span>Delivery</span><b>{cartTotal >= 1000 ? 'FREE' : taka(60)}</b></div>
        <small>Discount is calculated when the order is placed.</small>
        <button className="primary big-btn" disabled={placing} onClick={place}>
          {placing ? 'Placing order…' : 'Place order'}
        </button>
      </div>
    </main>
  );
}

function Auth({ setUser, go, notify }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'customer', shop_name: '', phone: '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (email, password) => {
    try {
      const data = await api(mode === 'login' ? '/api/auth/login' : '/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(email ? { email, password } : form),
      });
      localStorage.setItem('bazaarbd-token', data.token);
      localStorage.setItem('bazaarbd-user', JSON.stringify(data.user));
      setUser(data.user);
      notify(`Welcome, ${data.user.name}!`);
      go(data.user.role === 'admin' ? 'admin' : data.user.role === 'seller' ? 'seller' : 'shop');
    } catch (e) { notify(e.message); }
  };

  return (
    <main className="narrow">
      <h1>{mode === 'login' ? 'Login' : 'Create account'}</h1>
      {mode === 'register' && <>
        <label>Full name</label>
        <input value={form.name} onChange={set('name')} />
        <label>I want to</label>
        <select value={form.role} onChange={set('role')}>
          <option value="customer">Shop as a customer</option>
          <option value="seller">Sell on BazaarBD</option>
        </select>
        {form.role === 'seller' && <>
          <label>Shop name</label>
          <input value={form.shop_name} onChange={set('shop_name')} />
        </>}
        <label>Phone</label>
        <input value={form.phone} onChange={set('phone')} />
      </>}
      <label>Email</label>
      <input type="email" value={form.email} onChange={set('email')} />
      <label>Password</label>
      <input type="password" value={form.password} onChange={set('password')} />
      <button className="primary big-btn" onClick={() => submit()}>
        {mode === 'login' ? 'Login' : 'Register'}
      </button>
      <p className="center">
        {mode === 'login'
          ? <>New here? <button className="link" onClick={() => setMode('register')}>Create account</button></>
          : <>Already have an account? <button className="link" onClick={() => setMode('login')}>Login</button></>}
      </p>
      <div className="panel">
        <h3>Try the demo accounts</h3>
        {DEMO.map(([label, email, password]) => (
          <button key={label} className="ghost" onClick={() => { setMode('login'); submit(email, password); }}>
            Login as {label}
          </button>
        ))}
      </div>
    </main>
  );
}

const STATUS_LABEL = {
  pending: '⏳ Pending', confirmed: '✅ Confirmed', shipped: '🚚 Shipped',
  delivered: '📦 Delivered', cancelled: '❌ Cancelled',
};

function OrderCard({ order, actions }) {
  return (
    <div className="panel">
      <div className="order-head">
        <b>Order #{order.id}</b>
        <span className={`status ${order.status}`}>{STATUS_LABEL[order.status]}</span>
        <span>{new Date(order.created_at + 'Z').toLocaleString()}</span>
      </div>
      {order.items.map((i) => (
        <div key={i.id} className="order-item">
          <span>{i.product_name} × {i.quantity}</span><b>{taka(i.unit_price * i.quantity)}</b>
        </div>
      ))}
      <div className="order-item muted">
        <span>Delivery {taka(order.delivery_fee)}{order.discount > 0 && ` · Discount -${taka(order.discount)} (${order.coupon_code})`}</span>
        <b>Total {taka(order.total)}</b>
      </div>
      <small>{order.address} · {order.phone} · {order.payment_method.toUpperCase()} ({order.payment_status})</small>
      {actions}
    </div>
  );
}

function MyOrders({ notify }) {
  const [orders, setOrders] = useState([]);
  const load = () => api('/api/orders/my').then((d) => setOrders(d.orders)).catch((e) => notify(e.message));
  useEffect(load, []);
  const cancel = async (id) => {
    try { await api(`/api/orders/${id}/cancel`, { method: 'POST' }); notify('Order cancelled, stock restored'); load(); }
    catch (e) { notify(e.message); }
  };
  return (
    <main>
      <h1>My orders</h1>
      {orders.length === 0 && <p className="empty">No orders yet.</p>}
      {orders.map((o) => (
        <OrderCard key={o.id} order={o} actions={
          ['pending', 'confirmed'].includes(o.status) &&
          <button className="danger" onClick={() => cancel(o.id)}>Cancel order</button>
        } />
      ))}
    </main>
  );
}

function Wishlist({ openDetail, addToCart, toggleWish, wishlist }) {
  const [products, setProducts] = useState([]);
  useEffect(() => {
    api('/api/wishlist').then((d) => setProducts(d.products)).catch(() => {});
  }, [wishlist]);
  return (
    <main>
      <h1>Wishlist</h1>
      {products.length === 0 && <p className="empty">Nothing saved yet. Tap ♡ on any product.</p>}
      <div className="grid">
        {products.map((p) => (
          <article key={p.id} className="card">
            <div className="thumb" style={{ background: p.color }} onClick={() => openDetail(p.id)}><span>{p.emoji}</span></div>
            <div className="card-body">
              <h3 onClick={() => openDetail(p.id)}>{p.name}</h3>
              <div className="price-row"><b>{taka(p.price)}</b></div>
              <div className="card-actions">
                <button className="primary" disabled={p.stock === 0} onClick={() => addToCart(p)}>Add to Cart</button>
                <button className="wish" onClick={() => toggleWish(p)}>♥</button>
              </div>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}

const NEXT_STATUS = { pending: 'confirmed', confirmed: 'shipped', shipped: 'delivered' };

function SellerPanel({ user, categories, notify }) {
  const [dash, setDash] = useState(null);
  const [products, setProducts] = useState([]);
  const [form, setForm] = useState(null);
  const load = () => {
    api('/api/seller/dashboard').then(setDash).catch((e) => notify(e.message));
    api('/api/seller/products').then((d) => setProducts(d.products)).catch(() => {});
  };
  useEffect(load, []);

  const save = async () => {
    const payload = {
      ...form,
      price: Number(form.price), compare_price: Number(form.compare_price || 0),
      stock: Number(form.stock), category_id: Number(form.category_id),
    };
    try {
      if (form.id) await api(`/api/seller/products/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      else await api('/api/seller/products', { method: 'POST', body: JSON.stringify(payload) });
      notify('Product saved'); setForm(null); load();
    } catch (e) { notify(e.message); }
  };
  const remove = async (id) => {
    try { await api(`/api/seller/products/${id}`, { method: 'DELETE' }); notify('Product deactivated'); load(); }
    catch (e) { notify(e.message); }
  };
  const advance = async (order) => {
    try {
      await api(`/api/orders/${order.id}/status`, {
        method: 'PUT', body: JSON.stringify({ status: NEXT_STATUS[order.status] }),
      });
      notify(`Order #${order.id} is now ${NEXT_STATUS[order.status]}`); load();
    } catch (e) { notify(e.message); }
  };
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  if (!dash) return <main><p className="empty">Loading dashboard…</p></main>;
  return (
    <main>
      <h1>{user.role === 'admin' ? 'Marketplace sales' : `${user.shop_name} — Seller Panel`}</h1>
      <div className="stats">
        <div className="stat"><b>{taka(dash.revenue)}</b><span>Gross sales</span></div>
        <div className="stat"><b>{taka(dash.payout)}</b><span>Payout after 8% commission</span></div>
        <div className="stat"><b>{dash.orders}</b><span>Orders</span></div>
        <div className="stat"><b>{dash.units}</b><span>Units sold</span></div>
        <div className="stat"><b>{dash.productCount}</b><span>Active products</span></div>
      </div>
      {dash.lowStock.length > 0 && (
        <div className="panel warn">
          <h3>⚠️ Low stock</h3>
          {dash.lowStock.map((p) => <div key={p.id}>{p.name} — {p.stock} left</div>)}
        </div>
      )}

      <div className="section-head">
        <h2>Products</h2>
        <button className="primary" onClick={() => setForm({
          name: '', description: '', price: '', compare_price: '', stock: '',
          category_id: categories[0]?.id || '', emoji: '🛍️', color: '#f1f5f9', is_active: 1,
        })}>+ Add product</button>
      </div>
      {form && (
        <div className="panel form-grid">
          <label>Name<input value={form.name} onChange={set('name')} /></label>
          <label>Category
            <select value={form.category_id} onChange={set('category_id')}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}
            </select>
          </label>
          <label>Price (৳)<input type="number" value={form.price} onChange={set('price')} /></label>
          <label>Compare price (৳)<input type="number" value={form.compare_price} onChange={set('compare_price')} /></label>
          <label>Stock<input type="number" value={form.stock} onChange={set('stock')} /></label>
          <label>Emoji<input value={form.emoji} onChange={set('emoji')} maxLength={4} /></label>
          <label className="wide">Description<textarea value={form.description} onChange={set('description')} /></label>
          <div className="wide row">
            <button className="primary" onClick={save}>{form.id ? 'Update product' : 'Create product'}</button>
            <button className="ghost" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </div>
      )}
      <div className="table-wrap"><table>
        <thead><tr><th>Product</th><th>Price</th><th>Stock</th><th>Sold</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {products.map((p) => (
            <tr key={p.id}>
              <td>{p.emoji} {p.name}</td><td>{taka(p.price)}</td><td>{p.stock}</td>
              <td>{p.sold_count}</td><td>{p.is_active ? 'Active' : 'Inactive'}</td>
              <td className="row">
                <button className="ghost small" onClick={() => setForm({ ...p })}>Edit</button>
                {p.is_active === 1 && <button className="danger small" onClick={() => remove(p.id)}>Deactivate</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <h2>Recent orders</h2>
      {dash.recentOrders.length === 0 && <p className="empty">No orders yet.</p>}
      {dash.recentOrders.map((o) => (
        <OrderCard key={o.id} order={o} actions={
          NEXT_STATUS[o.status] &&
          <button className="primary small" onClick={() => advance(o)}>
            Mark as {NEXT_STATUS[o.status]}
          </button>
        } />
      ))}
    </main>
  );
}

function AdminPanel({ notify }) {
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [coupon, setCoupon] = useState({ code: '', percent: '', min_subtotal: '' });
  const load = () => {
    api('/api/admin/stats').then(setStats).catch((e) => notify(e.message));
    api('/api/admin/users').then((d) => setUsers(d.users)).catch(() => {});
    api('/api/coupons').then((d) => setCoupons(d.coupons)).catch(() => {});
  };
  useEffect(load, []);

  const changeRole = async (id, role) => {
    try {
      await api(`/api/admin/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role }) });
      notify('Role updated'); load();
    } catch (e) { notify(e.message); }
  };
  const addCoupon = async () => {
    try {
      await api('/api/coupons', {
        method: 'POST',
        body: JSON.stringify({
          code: coupon.code, percent: Number(coupon.percent),
          min_subtotal: Number(coupon.min_subtotal || 0),
        }),
      });
      notify('Coupon created'); setCoupon({ code: '', percent: '', min_subtotal: '' }); load();
    } catch (e) { notify(e.message); }
  };

  if (!stats) return <main><p className="empty">Loading admin panel…</p></main>;
  return (
    <main>
      <h1>Admin Panel</h1>
      <div className="stats">
        <div className="stat"><b>{taka(stats.revenue)}</b><span>Total revenue</span></div>
        <div className="stat"><b>{stats.orders}</b><span>Orders</span></div>
        <div className="stat"><b>{stats.products}</b><span>Active products</span></div>
        <div className="stat"><b>{stats.users}</b><span>Users</span></div>
        <div className="stat"><b>{stats.sellers}</b><span>Sellers</span></div>
      </div>

      <div className="two-col">
        <div className="panel">
          <h3>Orders by status</h3>
          {stats.byStatus.map((s) => (
            <div key={s.status} className="order-item"><span>{STATUS_LABEL[s.status]}</span><b>{s.n}</b></div>
          ))}
        </div>
        <div className="panel">
          <h3>Top products</h3>
          {stats.topProducts.map((p) => (
            <div key={p.name} className="order-item"><span>{p.name}</span><b>{p.sold_count} sold</b></div>
          ))}
        </div>
      </div>

      <h2>Users</h2>
      <div className="table-wrap"><table>
        <thead><tr><th>Name</th><th>Email</th><th>Shop</th><th>Role</th></tr></thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.name}</td><td>{u.email}</td><td>{u.shop_name || '—'}</td>
              <td>
                <select value={u.role} onChange={(e) => changeRole(u.id, e.target.value)}>
                  <option value="customer">customer</option>
                  <option value="seller">seller</option>
                  <option value="admin">admin</option>
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table></div>

      <h2>Coupons</h2>
      <div className="panel">
        {coupons.map((c) => (
          <div key={c.id} className="order-item">
            <span><b>{c.code}</b> — {c.percent}% off</span>
            <span>min {taka(c.min_subtotal)} · {c.is_active ? 'active' : 'inactive'}</span>
          </div>
        ))}
        <div className="row wrap">
          <input placeholder="CODE" value={coupon.code}
            onChange={(e) => setCoupon({ ...coupon, code: e.target.value })} />
          <input placeholder="% off" type="number" value={coupon.percent}
            onChange={(e) => setCoupon({ ...coupon, percent: e.target.value })} />
          <input placeholder="Min subtotal" type="number" value={coupon.min_subtotal}
            onChange={(e) => setCoupon({ ...coupon, min_subtotal: e.target.value })} />
          <button className="primary" onClick={addCoupon}>Create coupon</button>
        </div>
      </div>

      <h2>Recent orders</h2>
      {stats.recentOrders.map((o) => <OrderCard key={o.id} order={o} />)}
    </main>
  );
}
