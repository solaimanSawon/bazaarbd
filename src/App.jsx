import { useEffect, useMemo, useState } from 'react';

const taka = (n) => (localStorage.getItem('bazaarbd-currency') === 'USD'
  ? '$' + (Number(n || 0) / 122).toFixed(2)
  : '৳' + Number(n || 0).toLocaleString('en-IN'));
const lang = () => localStorage.getItem('bazaarbd-lang') || 'en';
const T = {
  en: { shop: 'Shop', orders: 'Orders', wishlist: 'Wishlist', login: 'Login', signup: 'Sign Up',
    flash: 'Flash Sale', just: 'Just For You', add: 'Add to Cart', search: 'Search for products, brands and shops',
    deliver: 'Deliver to', deal: 'Deal of the Day', loadMore: 'Load more products' },
  bn: { shop: 'দোকান', orders: 'অর্ডার', wishlist: 'পছন্দের তালিকা', login: 'লগইন', signup: 'সাইন আপ',
    flash: 'ফ্ল্যাশ সেল', just: 'শুধু আপনার জন্য', add: 'কার্টে যোগ করুন', search: 'পণ্য, ব্র্যান্ড ও দোকান খুঁজুন',
    deliver: 'ডেলিভারি এলাকা', deal: 'আজকের সেরা অফার', loadMore: 'আরও পণ্য দেখুন' },
};
const t = (k) => (T[lang()] || T.en)[k] || k;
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
  const [flash, setFlash] = useState([]);
  const [banner, setBanner] = useState(0);
  const [priceRange, setPriceRange] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [minRating, setMinRating] = useState('');
  const [recent, setRecent] = useState(() => JSON.parse(localStorage.getItem('bazaarbd-recent') || '[]'));
  const [unread, setUnread] = useState(0);
  const [shopData, setShopData] = useState(null);
  const [quickView, setQuickView] = useState(null);
  const [compare, setCompare] = useState([]);
  const [showCompare, setShowCompare] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [dark, setDark] = useState(() => localStorage.getItem('bazaarbd-dark') === '1');
  const [suggestions, setSuggestions] = useState([]);
  const [siteStats, setSiteStats] = useState(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [currency, setCurrency] = useState(() => localStorage.getItem('bazaarbd-currency') || 'BDT');
  const [language, setLanguage] = useState(lang);
  const [city, setCity] = useState(() => localStorage.getItem('bazaarbd-city') || 'Dhaka');
  const [visibleCount, setVisibleCount] = useState(8);

  const notify = (msg) => { setToast(msg); setTimeout(() => setToast(''), 2600); };

  const loadProducts = async () => {
    setLoading(true);
    const q = new URLSearchParams();
    if (search) q.set('search', search);
    if (category) q.set('category', category);
    if (sort) q.set('sort', sort);
    if (priceRange) { const [lo, hi] = priceRange.split('-'); q.set('minPrice', lo); if (hi) q.set('maxPrice', hi); }
    if (inStockOnly) q.set('inStock', '1');
    if (minRating) q.set('minRating', minRating);
    try {
      const data = await api(`/api/products?${q}`);
      setProducts(data.products);
    } catch (e) { notify(e.message); }
    setLoading(false);
  };

  useEffect(() => {
    const hash = window.location.hash;
    if (hash.startsWith('#auth=')) {
      try {
        const data = JSON.parse(decodeURIComponent(hash.slice(6)));
        localStorage.setItem('bazaarbd-token', data.token);
        localStorage.setItem('bazaarbd-user', JSON.stringify(data.user));
        setUser(data.user);
        notify(`Welcome, ${data.user.name}!`);
      } catch { notify('Social login failed'); }
      history.replaceState(null, '', window.location.pathname);
    } else if (hash.startsWith('#auth_error=')) {
      notify(decodeURIComponent(hash.slice(12)));
      history.replaceState(null, '', window.location.pathname);
      setView('login');
    }
  }, []);
  useEffect(() => {
    document.body.classList.toggle('dark', dark);
    localStorage.setItem('bazaarbd-dark', dark ? '1' : '0');
  }, [dark]);
  useEffect(() => {
    if (search.trim().length < 2) { setSuggestions([]); return; }
    const t = setTimeout(() => {
      api(`/api/products?search=${encodeURIComponent(search.trim())}`)
        .then((d) => setSuggestions(d.products.slice(0, 5))).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => {
    api('/api/products?sort=discount').then((d) => setFlash(d.products.slice(0, 6))).catch(() => {});
    api('/api/stats').then(setSiteStats).catch(() => {});
    const t = setInterval(() => setBanner((b) => (b + 1) % 3), 4500);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (user) api('/api/notifications').then((d) => setUnread(d.unread)).catch(() => {});
    else setUnread(0);
  }, [user, view]);
  useEffect(() => { api('/api/categories').then((d) => setCategories(d.categories)).catch(() => {}); }, []);
  useEffect(() => { setVisibleCount(8); loadProducts(); }, [search, category, sort, priceRange, inStockOnly, minRating]);
  useEffect(() => { localStorage.setItem('bazaarbd-cart', JSON.stringify(cart)); }, [cart]);
  useEffect(() => {
    if (user) api('/api/wishlist').then((d) => setWishlist(d.products.map((p) => p.id))).catch(() => {});
    else setWishlist([]);
  }, [user]);

  const cartCount = cart.reduce((s, i) => s + i.quantity, 0);
  const cartTotal = cart.reduce((s, i) => s + i.price * i.quantity, 0);

  const addToCart = (product, qty = 1) => {
    setCart((prev) => {
      const found = prev.find((i) => i.id === product.id);
      if (found) return prev.map((i) => i.id === product.id ? { ...i, quantity: Math.min(i.quantity + qty, product.stock) } : i);
      return [...prev, { id: product.id, name: product.name, price: product.price, emoji: product.emoji, image_url: product.image_url, stock: product.stock, quantity: Math.min(qty, product.stock) }];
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
    try {
      const data = await api(`/api/products/${id}`);
      setDetail(data); setView('detail'); window.scrollTo(0, 0);
      setRecent((prev) => {
        const next = [data.product, ...prev.filter((x) => x.id !== data.product.id)].slice(0, 6);
        localStorage.setItem('bazaarbd-recent', JSON.stringify(next));
        return next;
      });
    } catch (e) { notify(e.message); }
  };

  const openShop = async (sellerId) => {
    try { setShopData(await api(`/api/shops/${sellerId}`)); setView('shopPage'); window.scrollTo(0, 0); }
    catch (e) { notify(e.message); }
  };

  const logout = () => {
    localStorage.removeItem('bazaarbd-token');
    localStorage.removeItem('bazaarbd-user');
    setUser(null); setView('shop');
  };

  const go = (v) => { setView(v); window.scrollTo(0, 0); };
  const toggleCompare = (product) => {
    setCompare((prev) => {
      if (prev.some((x) => x.id === product.id)) return prev.filter((x) => x.id !== product.id);
      if (prev.length >= 3) { notify('Compare up to 3 products'); return prev; }
      notify('Added to compare');
      return [...prev, product];
    });
  };

  return (
    <div key={`${currency}-${language}-${city}`}>
      <div className="top-strip">
        <span className="deliver-to">📍 {t('deliver')}
          <select value={city} onChange={(e) => { setCity(e.target.value); localStorage.setItem('bazaarbd-city', e.target.value); }}>
            {['Dhaka', 'Chattogram', 'Khulna', 'Rajshahi', 'Sylhet', 'Barishal', 'Rangpur', 'Mymensingh'].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </span>
        <span className="top-links">
          <button onClick={() => go('shop')}>Sell on BazaarBD</button>
          <button onClick={() => user ? go('orders') : go('login')}>Track Order</button>
          <span>Help: 16247</span>
          <select className="strip-select" value={currency} onChange={(e) => {
            setCurrency(e.target.value); localStorage.setItem('bazaarbd-currency', e.target.value);
          }}>
            <option value="BDT">৳ BDT</option><option value="USD">$ USD</option>
          </select>
          <select className="strip-select" value={language} onChange={(e) => {
            setLanguage(e.target.value); localStorage.setItem('bazaarbd-lang', e.target.value);
          }}>
            <option value="en">EN</option><option value="bn">বাংলা</option>
          </select>
        </span>
      </div>
      <header className="topbar">
        <button className="brand" onClick={() => go('shop')}>bazaar<span>bd</span></button>
        <div className="searchbox">
          <input placeholder={t('search')} value={search}
            onChange={(e) => { setSearch(e.target.value); setView('shop'); }} />
          <button className="search-btn" onClick={() => go('shop')}>🔍</button>
          {suggestions.length > 0 && view === 'shop' && (
            <div className="suggestions">
              {suggestions.map((p) => (
                <button key={p.id} onClick={() => { setSuggestions([]); openDetail(p.id); }}>
                  {p.image_url && <img src={p.image_url} alt="" />}
                  <span>{p.name}</span><b>{taka(p.price)}</b>
                </button>
              ))}
            </div>
          )}
        </div>
        <nav>
          {user && <button onClick={() => go('orders')}>📦 {t('orders')}</button>}
          {user && <button onClick={() => go('wishlist')}>♥ {t('wishlist')}</button>}
          {user && (
            <button className="bell" onClick={() => go('notifications')}>
              🔔{unread > 0 && <b className="badge">{unread}</b>}
            </button>
          )}
          {user && (user.role === 'seller' || user.role === 'admin') &&
            <button onClick={() => go('seller')}>Seller Centre</button>}
          {user && user.role === 'admin' && <button onClick={() => go('admin')}>Admin</button>}
          <button onClick={() => setDark(!dark)} title="Dark mode">{dark ? '☀️' : '🌙'}</button>
          <button className="cartbtn" onClick={() => setCartOpen(true)}>
            🛒{cartCount > 0 && <b className="badge">{cartCount}</b>}
          </button>
          {user
            ? <><span className="hello">Hi, {user.name.split(' ')[0]}</span>
                <button onClick={logout}>Logout</button></>
            : <><button onClick={() => go('login')}>{t('login')}</button>
                <button className="signup-btn" onClick={() => go('login')}>{t('signup')}</button></>}
        </nav>
      </header>
      <div className="cat-strip">
        <span className="mega-wrap">
          <button className={!category ? 'active' : ''} onClick={() => { setCategory(''); go('shop'); }}>☰ All Categories</button>
          <span className="mega-menu">
            {categories.map((c) => (
              <button key={c.id} onClick={() => { setCategory(c.id); go('shop'); }}>
                <span>{c.icon}</span>{c.name}<small>Shop now →</small>
              </button>
            ))}
          </span>
        </span>
        {categories.map((c) => (
          <button key={c.id} className={String(category) === String(c.id) ? 'active' : ''}
            onClick={() => { setCategory(c.id); go('shop'); }}>{c.icon} {c.name}</button>
        ))}
        <span className="cat-strip-right">⚡ Flash Sale every day</span>
      </div>

      {view === 'shop' && (
        <main>
          <section className="hero-wrap">
            <div className={`hero-slide slide-${banner}`}>
              {banner === 0 && <><small>MEGA SALE</small><h1>Up to 40% off electronics</h1>
                <p>Earbuds, smart watches, power banks and more — with warranty.</p></>}
              {banner === 1 && <><small>FASHION FEST</small><h1>Panjabi, saree & shoes from ৳850</h1>
                <p>New season collection from verified Bangladeshi sellers.</p></>}
              {banner === 2 && <><small>NEW USER GIFT</small><h1>Extra 10% off with WELCOME10</h1>
                <p>Use the coupon at checkout on orders over ৳500.</p></>}
              <div className="dots">
                {[0, 1, 2].map((i) => (
                  <button key={i} className={banner === i ? 'dot active' : 'dot'}
                    onClick={() => setBanner(i)} aria-label={`Banner ${i + 1}`} />
                ))}
              </div>
            </div>
            <div className="hero-side">
              <div className="promo-card orange"><b>🚚 Free Delivery</b><span>On orders over ৳1,000</span></div>
              <div className="promo-card navy"><b>💵 Cash on Delivery</b><span>bKash · Nagad · Card</span></div>
              <div className="promo-card green"><b>↩️ Easy Returns</b><span>Cancel before shipping</span></div>
            </div>
          </section>

          <section className="services">
            <span>🛡️ Buyer Protection</span><span>✅ Verified Sellers</span>
            <span>🚚 Fast Delivery</span><span>🎧 24/7 Support</span><span>💳 Secure Payments</span>
          </section>

          {flash.length > 0 && !search && !category && (
            <section className="flash">
              <div className="flash-head">
                <h2>⚡ {t('flash')}</h2>
                <FlashCountdown />
                <button className="link" onClick={() => setSort('discount')}>Shop all deals →</button>
              </div>
              <div className="flash-grid">
                {flash.map((p) => (
                  <ProductCard key={p.id} p={p} openDetail={openDetail}
                    addToCart={addToCart} toggleWish={toggleWish} wishlist={wishlist} compact onQuick={setQuickView} onCompare={toggleCompare} compare={compare} />
                ))}
              </div>
            </section>
          )}


          {flash[0] && !search && !category && (
            <section className="deal-day">
              <div className="deal-img" onClick={() => openDetail(flash[0].id)}>
                {flash[0].image_url && <img src={flash[0].image_url} alt={flash[0].name} />}
              </div>
              <div className="deal-body">
                <small>🔥 {t('deal')}</small>
                <h2 onClick={() => openDetail(flash[0].id)}>{flash[0].name}</h2>
                <p>{flash[0].description}</p>
                <div className="price-row big"><b>{taka(flash[0].price)}</b>
                  <s>{taka(flash[0].compare_price)}</s>
                  <span className="deal-off">Save {taka(flash[0].compare_price - flash[0].price)}</span>
                </div>
                <FlashCountdown />
                <div className="buy-row">
                  <button className="buy-now" onClick={() => { addToCart(flash[0]); go('cart'); }}>Buy Now</button>
                  <button className="primary" onClick={() => addToCart(flash[0])}>{t('add')}</button>
                </div>
              </div>
            </section>
          )}

          {!search && (
            <section className="cat-tiles">
              {categories.map((c) => (
                <button key={c.id} className="cat-tile" onClick={() => setCategory(c.id)}>
                  <span>{c.icon}</span>{c.name}
                </button>
              ))}
            </section>
          )}

          <div className="toolbar">
            <h2 className="just-for-you">{search ? `Results for “${search}”` : t('just')}</h2>
            <div className="filters">
              <select value={priceRange} onChange={(e) => setPriceRange(e.target.value)}>
                <option value="">Any price</option>
                <option value="0-500">Under ৳500</option>
                <option value="500-1500">৳500 – ৳1,500</option>
                <option value="1500-3000">৳1,500 – ৳3,000</option>
                <option value="3000-">Over ৳3,000</option>
              </select>
              <select value={minRating} onChange={(e) => setMinRating(e.target.value)}>
                <option value="">Any rating</option>
                <option value="4">★ 4 & up</option>
                <option value="3">★ 3 & up</option>
              </select>
              <label className="check">
                <input type="checkbox" checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)} /> In stock
              </label>
              <select value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="popular">Most popular</option>
                <option value="discount">Biggest discount</option>
                <option value="rating">Top rated</option>
                <option value="price_asc">Price: low to high</option>
                <option value="price_desc">Price: high to low</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>

          {loading ? <p className="empty">Loading products…</p>
            : products.length === 0 ? <p className="empty">No products found. Try another search or filter.</p>
            : (
              <section className="grid">
                {products.slice(0, visibleCount).map((p) => (
                  <ProductCard key={p.id} p={p} openDetail={openDetail}
                    addToCart={addToCart} toggleWish={toggleWish} wishlist={wishlist} onQuick={setQuickView} onCompare={toggleCompare} compare={compare} />
                ))}
              </section>
            )}
          {products.length > visibleCount && (
            <div className="load-more">
              <button className="ghost" onClick={() => setVisibleCount(visibleCount + 8)}>
                {t('loadMore')} ({products.length - visibleCount} more)
              </button>
            </div>
          )}

          {recent.length > 0 && !search && (
            <section className="recent">
              <h2>Recently viewed</h2>
              <div className="flash-grid">
                {recent.map((p) => (
                  <ProductCard key={p.id} p={p} openDetail={openDetail}
                    addToCart={addToCart} toggleWish={toggleWish} wishlist={wishlist} compact onQuick={setQuickView} onCompare={toggleCompare} compare={compare} />
                ))}
              </div>
            </section>
          )}

          <section className="brands">
            <span>SONY</span><span>SAMSUNG</span><span>XIAOMI</span><span>LG</span>
            <span>HP</span><span>DELL</span><span>NIKE</span><span>ADIDAS</span>
          </section>

          {siteStats && (
            <section className="site-stats">
              <div><b>{siteStats.products}+</b><span>Products</span></div>
              <div><b>{siteStats.sellers}</b><span>Verified sellers</span></div>
              <div><b>{siteStats.sold.toLocaleString()}+</b><span>Items sold</span></div>
              <div><b>64</b><span>Districts served</span></div>
            </section>
          )}

          <section className="testimonials">
            <h2>What our customers say</h2>
            <div className="testi-grid">
              {[
                ['★★★★★', 'Ordered earbuds on Monday, delivered Wednesday. Packaging and quality both excellent.', 'Tanvir H. — Dhaka'],
                ['★★★★★', 'Cash on delivery makes it so easy. The seller answered my question within an hour.', 'Sharmin A. — Chattogram'],
                ['★★★★☆', 'Best price I found for the smart watch, and the flash sale discount was real.', 'Rifat K. — Sylhet'],
              ].map(([stars, text, who]) => (
                <figure key={who} className="testi">
                  <div className="testi-stars">{stars}</div>
                  <blockquote>{text}</blockquote>
                  <figcaption>{who}</figcaption>
                </figure>
              ))}
            </div>
          </section>

          <section className="newsletter">
            <div>
              <h2>Get offers in your inbox</h2>
              <p>Flash sales, new arrivals and member-only coupons. No spam.</p>
            </div>
            <div className="newsletter-form">
              <input type="email" placeholder="Your email address" value={newsletterEmail}
                onChange={(e) => setNewsletterEmail(e.target.value)} />
              <button onClick={async () => {
                try {
                  const d = await api('/api/newsletter', {
                    method: 'POST', body: JSON.stringify({ email: newsletterEmail }),
                  });
                  notify(d.message); setNewsletterEmail('');
                } catch (e) { notify(e.message); }
              }}>Subscribe</button>
            </div>
          </section>
        </main>
      )}

      {view === 'detail' && detail && (
        <ProductDetail data={detail} user={user} addToCart={addToCart}
          openDetail={openDetail} notify={notify} go={go} openShop={openShop} />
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
        <Wishlist openDetail={openDetail} addToCart={addToCart} toggleWish={toggleWish} wishlist={wishlist} onQuick={setQuickView} onCompare={toggleCompare} compare={compare} />
      )}
      {view === 'seller' && user && <SellerPanel user={user} categories={categories} notify={notify} />}
      {view === 'admin' && user && user.role === 'admin' && <AdminPanel notify={notify} />}
      {view === 'shopPage' && shopData && (
        <ShopPage data={shopData} openDetail={openDetail} addToCart={addToCart}
          toggleWish={toggleWish} wishlist={wishlist} onQuick={setQuickView} onCompare={toggleCompare} compare={compare} />
      )}
      {view === 'notifications' && user && <Notifications notify={notify} />}

      {quickView && (
        <QuickView p={quickView} close={() => setQuickView(null)}
          addToCart={addToCart} openDetail={(id) => { setQuickView(null); openDetail(id); }} />
      )}
      {compare.length > 0 && (
        <div className="compare-bar">
          <span>⚖ Compare ({compare.length}/3): {compare.map((c) => c.name.split(' ').slice(0, 2).join(' ')).join(' · ')}</span>
          <button className="primary small" disabled={compare.length < 2}
            onClick={() => setShowCompare(true)}>Compare now</button>
          <button className="ghost small" onClick={() => setCompare([])}>Clear</button>
        </div>
      )}
      {showCompare && <CompareModal items={compare} close={() => setShowCompare(false)}
        addToCart={addToCart} />}
      {cartOpen && (
        <CartDrawer cart={cart} setCart={setCart} cartTotal={cartTotal}
          close={() => setCartOpen(false)} go={(v) => { setCartOpen(false); go(v); }} user={user} />
      )}
      <button className="to-top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>↑</button>
      <footer className="site-footer">
        <div className="footer-grid">
          <div>
            <div className="footer-brand">bazaar<span>bd</span></div>
            <p>Bangladesh's multi-vendor marketplace. Verified sellers, buyer
              protection and delivery to all 64 districts.</p>
            <p className="pay-badges"><span>bKash</span><span>Nagad</span><span>VISA</span>
              <span>Mastercard</span><span>COD</span></p>
          </div>
          <div>
            <h4>Customer Care</h4>
            <p>Help Centre</p><p>Track Your Order</p><p>Returns & Refunds</p><p>Delivery Info</p>
          </div>
          <div>
            <h4>Make Money</h4>
            <p>Sell on BazaarBD</p><p>Seller Centre</p><p>Commission Policy</p><p>Payout Schedule</p>
          </div>
          <div>
            <h4>About</h4>
            <p>About Us</p><p>Careers</p><p>Terms & Conditions</p><p>Privacy Policy</p>
          </div>
        </div>
        <div className="footer-bottom">
          © 2026 BazaarBD — portfolio project, demo data only. No real orders are processed.
        </div>
      </footer>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

function ProductDetail({ data, user, addToCart, openDetail, notify, go, openShop }) {
  const { product: p, reviews, related, questions = [] } = data;
  const [qty, setQty] = useState(1);
  const [question, setQuestion] = useState('');
  const [answers, setAnswers] = useState({});
  const [variant, setVariant] = useState('');
  const [zoom, setZoom] = useState(null);
  const variantOptions = p.category_name === 'Fashion'
    ? ['M', 'L', 'XL', 'XXL']
    : p.category_name === 'Electronics' ? ['Black', 'White', 'Blue'] : [];
  const chosenVariant = variant || variantOptions[0] || '';
  const cartProduct = chosenVariant ? { ...p, name: `${p.name} (${chosenVariant})` } : p;
  const city = localStorage.getItem('bazaarbd-city') || 'Dhaka';
  const eta = new Date(Date.now() + (city === 'Dhaka' ? 2 : 4) * 86400000)
    .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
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
      <nav className="breadcrumbs">
        <button className="link" onClick={() => go('shop')}>Home</button> ›
        <span>{p.category_name}</span> › <b>{p.name}</b>
      </nav>
      <div className="detail-grid">
        <div className="detail-thumb zoomable" style={{ background: p.color }}
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setZoom({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
          }}
          onMouseLeave={() => setZoom(null)}>
          {p.image_url
            ? <img src={p.image_url} alt={p.name}
                style={zoom ? { transform: 'scale(2)', transformOrigin: `${zoom.x}% ${zoom.y}%` } : {}} />
            : <span>{p.emoji}</span>}
          <span className="zoom-hint">🔍 Hover to zoom</span>
        </div>
        <div>
          <small>{p.category_name} · Sold by{' '}
            <button className="link" onClick={() => openShop(p.seller_id)}>{p.shop_name}</button>
          </small>
          <h1>{p.name}</h1>
          <div className="rating">★ {Number(p.avg_rating || 0).toFixed(1)} ({p.review_count} reviews) · {p.sold_count} sold</div>
          <div className="price-row big"><b>{taka(p.price)}</b>
            {p.compare_price > p.price && <s>{taka(p.compare_price)}</s>}</div>
          <p>{p.description}</p>
          <p className={p.stock <= 5 ? 'stock low' : 'stock'}>
            {p.stock === 0 ? 'Out of stock' : `${p.stock} in stock`}</p>
          {variantOptions.length > 0 && (
            <div className="variant-row">
              <span>{p.category_name === 'Fashion' ? 'Size' : 'Colour'}: <b>{chosenVariant}</b></span>
              <div className="variant-options">
                {variantOptions.map((v) => (
                  <button key={v} className={chosenVariant === v ? 'variant active' : 'variant'}
                    onClick={() => setVariant(v)}>{v}</button>
                ))}
              </div>
            </div>
          )}
          <div className="qty-row">
            <span>Quantity</span>
            <div className="qty">
              <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
              <span>{qty}</span>
              <button onClick={() => setQty(Math.min(p.stock, qty + 1))}>+</button>
            </div>
          </div>
          <div className="buy-row">
            <button className="buy-now" disabled={p.stock === 0}
              onClick={() => { addToCart(cartProduct, qty); go('cart'); }}>Buy Now</button>
            <button className="primary" disabled={p.stock === 0}
              onClick={() => addToCart(cartProduct, qty)}>{t('add')}</button>
          </div>
          <div className="delivery-box">
            <p>🚚 <b>Delivery to {city}:</b> by <b>{eta}</b> · {city === 'Dhaka' ? '৳60' : '৳120'}, free over ৳1,000</p>
            <p>⭐ <b>BazaarPlus:</b> priority packing and faster support on this item</p>
            <p>💵 <b>Payment:</b> Cash on Delivery, bKash, Nagad, Card</p>
            <p>↩️ <b>Returns:</b> Cancel anytime before shipping</p>
            <p>🛡️ <b>Warranty:</b> Seller warranty as described</p>
          </div>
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


      <h2>Questions & Answers</h2>
      {questions.length === 0 && <p className="empty">No questions yet. Ask the seller anything.</p>}
      {questions.map((q) => (
        <div key={q.id} className="review">
          <p><b>Q:</b> {q.question} <small>— {q.customer_name}</small></p>
          {q.answer
            ? <p className="answer"><b>A:</b> {q.answer} <small>— {p.shop_name}</small></p>
            : user && (user.id === p.seller_id || user.role === 'admin')
              ? <div className="row wrap">
                  <input placeholder="Write your answer…" value={answers[q.id] || ''}
                    onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
                  <button className="primary small" onClick={async () => {
                    try {
                      await api(`/api/questions/${q.id}/answer`, {
                        method: 'PUT', body: JSON.stringify({ answer: answers[q.id] }),
                      });
                      notify('Answer posted'); openDetail(p.id);
                    } catch (e) { notify(e.message); }
                  }}>Answer</button>
                </div>
              : <p className="muted-text">Waiting for seller's answer…</p>}
        </div>
      ))}
      {user ? (
        <div className="row wrap">
          <input placeholder="Ask a question about this product…" value={question}
            onChange={(e) => setQuestion(e.target.value)} />
          <button className="primary" onClick={async () => {
            try {
              await api(`/api/products/${p.id}/questions`, {
                method: 'POST', body: JSON.stringify({ question }),
              });
              setQuestion(''); notify('Question sent to seller'); openDetail(p.id);
            } catch (e) { notify(e.message); }
          }}>Ask</button>
        </div>
      ) : <p><button className="link" onClick={() => go('login')}>Login</button> to ask a question.</p>}

      {related.length > 0 && <>
        <h2>You may also like</h2>
        <div className="grid">
          {related.map((r) => (
            <article key={r.id} className="card">
              <div className="thumb" style={{ background: r.color }} onClick={() => openDetail(r.id)}>
                {r.image_url ? <img src={r.image_url} alt={r.name} loading="lazy" /> : <span>{r.emoji}</span>}
              </div>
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
          {i.image_url
            ? <img className="cart-img" src={i.image_url} alt={i.name} />
            : <span className="cart-emoji">{i.emoji}</span>}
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
  const [providers, setProviders] = useState({ google: false, facebook: false });
  useEffect(() => {
    api('/api/auth/providers').then(setProviders).catch(() => {});
  }, []);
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
      <div className="social-login">
        <a className={providers.google ? 'social-btn google' : 'social-btn google disabled'}
          href={providers.google ? '/api/auth/google' : undefined}
          onClick={(e) => { if (!providers.google) { e.preventDefault(); notify('Google login is being set up'); } }}>
          <span className="g-logo">G</span> Continue with Google
        </a>
        <a className={providers.facebook ? 'social-btn facebook' : 'social-btn facebook disabled'}
          href={providers.facebook ? '/api/auth/facebook' : undefined}
          onClick={(e) => { if (!providers.facebook) { e.preventDefault(); notify('Facebook login is being set up'); } }}>
          <span className="f-logo">f</span> Continue with Facebook
        </a>
      </div>
      <div className="or-divider"><span>or with email</span></div>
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
        <span>{new Date(order.created_at).toLocaleString()}</span>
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
      <div className="row wrap">
        {actions}
        <button className="ghost small" onClick={() => printInvoice(order)}>🧾 Invoice</button>
      </div>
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
            <div className="thumb" style={{ background: p.color }} onClick={() => openDetail(p.id)}>
              {p.image_url ? <img src={p.image_url} alt={p.name} loading="lazy" /> : <span>{p.emoji}</span>}
            </div>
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

function ProductCard({ p, openDetail, addToCart, toggleWish, wishlist, compact, onQuick, onCompare, compare = [] }) {
  const off = p.compare_price > p.price
    ? Math.round((1 - p.price / p.compare_price) * 100) : 0;
  const soldPct = Math.min(100, Math.round((p.sold_count / (p.sold_count + p.stock + 1)) * 100));
  return (
    <article className={compact ? 'card compact' : 'card'}>
      <div className="thumb" style={{ background: p.color }} onClick={() => openDetail(p.id)}>
        {p.image_url
          ? <img src={p.image_url} alt={p.name} loading="lazy" />
          : <span>{p.emoji}</span>}
        {off > 0 && <b className="off">-{off}%</b>}
        {p.sold_count >= 150 && <b className="best-badge">🏆 Best Seller</b>}
        <div className="card-tools">
          {onQuick && <button title="Quick view" onClick={(e) => { e.stopPropagation(); onQuick(p); }}>👁</button>}
          {onCompare && (
            <button title="Compare" className={compare.some((c) => c.id === p.id) ? 'tool-active' : ''}
              onClick={(e) => { e.stopPropagation(); onCompare(p); }}>⚖</button>
          )}
        </div>
      </div>
      <div className="card-body">
        <h3 onClick={() => openDetail(p.id)}>{p.name}</h3>
        <div className="price-row">
          <b>{taka(p.price)}</b>
          {off > 0 && <s>{taka(p.compare_price)}</s>}
        </div>
        <div className="rating">
          ★ {Number(p.avg_rating || 0).toFixed(1)} ({p.review_count || 0}) · {p.sold_count} sold
        </div>
        {compact && (
          <div className="sold-bar"><i style={{ width: `${soldPct}%` }} /><span>{soldPct}% sold</span></div>
        )}
        {!compact && (
          <div className={p.stock <= 5 ? 'stock low' : 'stock'}>
            {p.stock === 0 ? 'Out of stock' : p.stock <= 5 ? `Only ${p.stock} left!` : 'In stock'}
            {' · '}{p.shop_name}
          </div>
        )}
        <div className="card-actions">
          <button className="primary" disabled={p.stock === 0} onClick={() => addToCart(p)}>
            {t('add')}
          </button>
          <button className="wish" onClick={() => toggleWish(p)}>
            {wishlist.includes(p.id) ? '♥' : '♡'}
          </button>
        </div>
      </div>
    </article>
  );
}

function FlashCountdown() {
  const [left, setLeft] = useState('');
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const end = new Date(now); end.setHours(23, 59, 59, 999);
      const ms = end - now;
      const h = Math.floor(ms / 3600000);
      const m = Math.floor((ms % 3600000) / 60000);
      const sec = Math.floor((ms % 60000) / 1000);
      setLeft(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`);
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="countdown">Ends in <b>{left}</b></span>;
}

function ShopPage({ data, openDetail, addToCart, toggleWish, wishlist }) {
  const { shop, products, stats } = data;
  return (
    <main>
      <section className="shop-banner">
        <div className="shop-avatar">{(shop.shop_name || shop.name || 'S')[0]}</div>
        <div>
          <h1>{shop.shop_name || shop.name} <span className="verified">✓ Verified Seller</span></h1>
          <p>{stats.product_count} products · {stats.total_sold} items sold ·
            {' '}Seller since {new Date(shop.created_at).getFullYear()}</p>
        </div>
      </section>
      <h2>All products from this shop</h2>
      {products.length === 0 && <p className="empty">This shop has no active products.</p>}
      <div className="grid">
        {products.map((p) => (
          <ProductCard key={p.id} p={p} openDetail={openDetail}
            addToCart={addToCart} toggleWish={toggleWish} wishlist={wishlist} onQuick={setQuickView} onCompare={toggleCompare} compare={compare} />
        ))}
      </div>
    </main>
  );
}

function Notifications({ notify }) {
  const [items, setItems] = useState([]);
  const load = () => api('/api/notifications')
    .then((d) => setItems(d.notifications)).catch((e) => notify(e.message));
  useEffect(() => { load(); }, []);
  const readAll = async () => {
    try { await api('/api/notifications/read-all', { method: 'POST' }); load(); }
    catch (e) { notify(e.message); }
  };
  return (
    <main className="narrow">
      <div className="section-head">
        <h1>Notifications</h1>
        <button className="ghost small" onClick={readAll}>Mark all read</button>
      </div>
      {items.length === 0 && <p className="empty">No notifications yet.</p>}
      {items.map((n) => (
        <div key={n.id} className={n.is_read ? 'panel notif' : 'panel notif unread'}>
          <p>{n.is_read ? '🔔' : '🟠'} {n.message}</p>
          <small>{new Date(n.created_at).toLocaleString()}</small>
        </div>
      ))}
    </main>
  );
}

function printInvoice(order) {
  const rows = order.items.map((i) =>
    `<tr><td>${i.product_name}</td><td>${i.quantity}</td><td>৳${i.unit_price}</td><td>৳${i.unit_price * i.quantity}</td></tr>`
  ).join('');
  const html = `<!DOCTYPE html><html><head><title>Invoice #${order.id}</title>
    <style>body{font-family:sans-serif;padding:40px;color:#111}table{width:100%;border-collapse:collapse}
    td,th{border-bottom:1px solid #ddd;padding:10px;text-align:left}.total{text-align:right;font-size:20px}
    h1{color:#f85606}</style></head><body>
    <h1>bazaarbd</h1><h2>Invoice — Order #${order.id}</h2>
    <p>${order.address}<br>${order.phone}<br>Payment: ${order.payment_method.toUpperCase()} (${order.payment_status})</p>
    <table><tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Amount</th></tr>${rows}</table>
    <p>Subtotal: ৳${order.subtotal} · Discount: -৳${order.discount} · Delivery: ৳${order.delivery_fee}</p>
    <p class="total"><b>Total: ৳${order.total}</b></p>
    <p>Thank you for shopping with BazaarBD.</p>
    <script>window.print()</script></body></html>`;
  const win = window.open('', '_blank');
  if (win) { win.document.write(html); win.document.close(); }
}

function QuickView({ p, close, addToCart, openDetail }) {
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal quick" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={close}>✕</button>
        <div className="quick-grid">
          <div className="quick-img" style={{ background: p.color }}>
            {p.image_url ? <img src={p.image_url} alt={p.name} /> : <span>{p.emoji}</span>}
          </div>
          <div>
            <small>{p.category_name} · {p.shop_name}</small>
            <h2>{p.name}</h2>
            <div className="rating">★ {Number(p.avg_rating || 0).toFixed(1)} ({p.review_count || 0} reviews) · {p.sold_count} sold</div>
            <div className="price-row big"><b>{taka(p.price)}</b>
              {p.compare_price > p.price && <s>{taka(p.compare_price)}</s>}</div>
            <p>{p.description}</p>
            <p className={p.stock <= 5 ? 'stock low' : 'stock'}>
              {p.stock === 0 ? 'Out of stock' : `${p.stock} in stock`} · 🚚 Free delivery over ৳1,000
            </p>
            <div className="buy-row">
              <button className="primary" disabled={p.stock === 0}
                onClick={() => { addToCart(p); close(); }}>Add to Cart</button>
              <button className="ghost" onClick={() => openDetail(p.id)}>Full details</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CompareModal({ items, close, addToCart }) {
  const rows = [
    ['Price', (p) => taka(p.price)],
    ['Regular price', (p) => p.compare_price > p.price ? taka(p.compare_price) : '—'],
    ['Rating', (p) => `★ ${Number(p.avg_rating || 0).toFixed(1)} (${p.review_count || 0})`],
    ['Sold', (p) => p.sold_count],
    ['Stock', (p) => p.stock],
    ['Seller', (p) => p.shop_name],
    ['Category', (p) => p.category_name],
  ];
  return (
    <div className="modal-backdrop" onClick={close}>
      <div className="modal compare" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={close}>✕</button>
        <h2>Compare products</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th></th>{items.map((p) => (
                <th key={p.id}>
                  {p.image_url && <img className="compare-img" src={p.image_url} alt={p.name} />}
                  <div>{p.name}</div>
                </th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map(([label, get]) => (
                <tr key={label}><td><b>{label}</b></td>
                  {items.map((p) => <td key={p.id}>{get(p)}</td>)}</tr>
              ))}
              <tr><td></td>{items.map((p) => (
                <td key={p.id}>
                  <button className="primary small" disabled={p.stock === 0}
                    onClick={() => addToCart(p)}>Add to Cart</button>
                </td>
              ))}</tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function CartDrawer({ cart, setCart, cartTotal, close, go, user }) {
  const setQty = (id, qty) => setCart(cart
    .map((i) => i.id === id ? { ...i, quantity: Math.max(0, Math.min(qty, i.stock)) } : i)
    .filter((i) => i.quantity > 0));
  return (
    <div className="modal-backdrop" onClick={close}>
      <aside className="cart-drawer" onClick={(e) => e.stopPropagation()}>
        <div className="section-head">
          <h2>🛒 Your Cart ({cart.reduce((s, i) => s + i.quantity, 0)})</h2>
          <button className="modal-close static" onClick={close}>✕</button>
        </div>
        {cart.length === 0 && <p className="empty">Cart is empty. Add something you like!</p>}
        {cart.map((i) => (
          <div key={i.id} className="drawer-row">
            {i.image_url
              ? <img src={i.image_url} alt={i.name} />
              : <span className="cart-emoji">{i.emoji}</span>}
            <div className="grow">
              <b>{i.name}</b>
              <div className="price-row"><b>{taka(i.price * i.quantity)}</b></div>
              <div className="qty">
                <button onClick={() => setQty(i.id, i.quantity - 1)}>−</button>
                <span>{i.quantity}</span>
                <button onClick={() => setQty(i.id, i.quantity + 1)}>+</button>
              </div>
            </div>
          </div>
        ))}
        {cart.length > 0 && (
          <div className="drawer-foot">
            <div className="order-item"><span>Subtotal</span><b>{taka(cartTotal)}</b></div>
            <div className="order-item"><span>Delivery</span>
              <b>{cartTotal >= 1000 ? 'FREE' : taka(60)}</b></div>
            {cartTotal < 1000 && (
              <small>Add {taka(1000 - cartTotal)} more for free delivery</small>
            )}
            <button className="primary big-btn" onClick={() => go(user ? 'checkout' : 'login')}>
              {user ? 'Checkout' : 'Login to checkout'}
            </button>
            <button className="ghost big-btn" onClick={() => go('cart')}>View full cart</button>
          </div>
        )}
      </aside>
    </div>
  );
}
