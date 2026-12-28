import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { API, useAuth } from '../context/AuthContext';
import PublicShell from '../components/PublicShell';
import { Dialog, ErrorBanner, Icon, Spinner, TextField } from '../components/ui';
import { apiError } from '../lib/format';

/* Public store: productivity tools, a cart kept on this device, and Bachs hosted checkout. Prices come from the server. */
const CART_KEY = 'keeptab-cart';
const CATEGORIES = [
  { value: 'all', label: 'All' },
  { value: 'planning', label: 'Planning' },
  { value: 'desk', label: 'Desk' },
  { value: 'wellbeing', label: 'Wellbeing' }
];
const naira = amount => `₦${Number(amount || 0).toLocaleString('en-NG')}`;
const readCart = () => { try { return JSON.parse(window.localStorage.getItem(CART_KEY)) || {}; } catch { return {}; } };
const EMPTY_FORM = { name: '', email: '', phone: '', address: '', city: '', state: '', note: '' };

function ProductImage({ product, small = false }) {
  // fit: 'contain' shows the whole photo (tall product shots like the pen) instead of cropping it.
  if (product.image) return <img className="st-img" src={product.image} alt="" loading="lazy" decoding="async" style={product.focus ? { objectPosition: product.focus } : undefined} />;
  return <span className={`st-img st-img-icon${small ? ' small' : ''}`} aria-hidden="true"><Icon name={product.icon || 'inventory_2'} /></span>;
}

function QtyStepper({ qty, onChange, max, label }) {
  return (
    <span className="st-qty" role="group" aria-label={`Quantity for ${label}`}>
      <button type="button" onClick={() => onChange(qty - 1)} aria-label={qty === 1 ? `Remove ${label}` : 'One fewer'}><Icon name={qty === 1 ? 'delete' : 'remove'} size="18" /></button>
      <output aria-live="polite">{qty}</output>
      <button type="button" onClick={() => onChange(qty + 1)} disabled={qty >= max} aria-label="One more"><Icon name="add" size="18" /></button>
    </span>
  );
}

function ProductCard({ product, qty, onSet, maxQty, onView }) {
  return (
    <li className="st-card">
      <button type="button" className="st-card-media" onClick={() => onView(product)} aria-label={`Quick view: ${product.name}`}>
        <ProductImage product={product} />
        {product.badge && <span className="st-badge">{product.badge}</span>}
        <span className="st-quick" aria-hidden="true"><Icon name="visibility" size="16" />Quick view</span>
      </button>
      <div className="st-card-body">
        <span className="st-card-cat">{CATEGORIES.find(item => item.value === product.category)?.label}</span>
        <h3 className="st-card-name"><button type="button" className="st-card-link" onClick={() => onView(product)}>{product.name}</button></h3>
        <p className="st-card-blurb">{product.blurb}</p>
        <div className="st-card-foot">
          <strong className="st-price">{naira(product.price)}</strong>
          {qty
            ? <QtyStepper qty={qty} max={maxQty} label={product.name} onChange={next => onSet(product.id, next)} />
            : <button type="button" className="btn btn-filled btn-sm state-layer" onClick={() => onSet(product.id, 1)}><Icon name="add_shopping_cart" />Add</button>}
        </div>
      </div>
    </li>
  );
}

/** Larger photo, details and quantity for one product. */
function QuickView({ product, qty, onSet, maxQty, onClose, onCart }) {
  return (
    <Dialog wide icon="storefront" title={product.name} description={CATEGORIES.find(item => item.value === product.category)?.label} onClose={onClose}
      actions={<>
        <span className="spacer" />
        <button type="button" className="btn btn-text state-layer" onClick={onClose}>Keep shopping</button>
        {qty ? <button type="button" className="btn btn-filled state-layer" onClick={onCart}><Icon name="shopping_bag" />View cart</button>
          : <button type="button" className="btn btn-filled state-layer" onClick={() => onSet(product.id, 1)}><Icon name="add_shopping_cart" />Add to cart · {naira(product.price)}</button>}
      </>}>
      <div className="st-view">
        <div className="st-view-media"><ProductImage product={product} />{product.badge && <span className="st-badge">{product.badge}</span>}</div>
        <div className="st-view-body">
          <strong className="st-view-price">{naira(product.price)}</strong>
          <p className="body-large">{product.blurb}</p>
          {qty > 0 && <div className="st-view-qty"><span className="body-medium text-variant">In your cart</span><QtyStepper qty={qty} max={maxQty} label={product.name} onChange={next => onSet(product.id, next)} /></div>}
          <ul className="st-view-perks" role="list">
            <li><Icon name="local_shipping" size="18" />Delivered to your door</li>
            <li><Icon name="lock" size="18" />Secure card or bank payment</li>
            <li><Icon name="mail" size="18" />Receipt sent to your email</li>
          </ul>
        </div>
      </div>
    </Dialog>
  );
}

function CartDrawer({ open, onClose, lines, totals, freeFrom, maxQty, onSet, available }) {
  const { user } = useAuth();
  const [step, setStep] = useState('cart');
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const closeRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    setStep('cart');
    setError('');
    setForm(current => ({ ...current, name: current.name || user?.name || '', email: current.email || user?.email || '' }));
    closeRef.current?.focus();
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose, user]);

  const set = (key, value) => { setForm(current => ({ ...current, [key]: value })); setErrors(current => ({ ...current, [key]: '' })); };

  const pay = async event => {
    event.preventDefault();
    const found = {};
    if (form.name.trim().length < 2) found.name = 'Enter your full name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) found.email = 'Enter a valid email address.';
    if (!/^[+0-9 ()-]{7,20}$/.test(form.phone.trim())) found.phone = 'Enter a valid phone number.';
    if (form.address.trim().length < 5) found.address = 'Enter your delivery address.';
    if (form.city.trim().length < 2) found.city = 'Enter your city.';
    if (form.state.trim().length < 2) found.state = 'Enter your state.';
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    setError('');
    try {
      const response = await API.post('/store/checkout', { items: lines.map(line => ({ id: line.product.id, qty: line.qty })), customer: form });
      window.location.assign(response.data.checkoutUrl);
    } catch (payError) {
      setError(apiError(payError, 'Could not start the payment. Please try again.'));
      setBusy(false);
    }
  };

  if (!open) return null;
  const left = freeFrom - totals.subtotal;
  return (
    <div className="st-drawer-wrap">
      <button type="button" className="st-scrim" aria-label="Close cart" tabIndex={-1} onClick={onClose} />
      <aside className="st-drawer" role="dialog" aria-modal="true" aria-labelledby="st-drawer-title">
        <header className="st-drawer-head">
          {step === 'details' && <button type="button" className="icon-btn state-layer" onClick={() => setStep('cart')} aria-label="Back to cart"><Icon name="arrow_back" /></button>}
          <h2 id="st-drawer-title" className="title-large">{step === 'cart' ? 'Your cart' : 'Delivery details'}</h2>
          <button ref={closeRef} type="button" className="icon-btn state-layer" onClick={onClose} aria-label="Close cart"><Icon name="close" /></button>
        </header>

        {lines.length === 0 ? (
          <div className="st-empty"><Icon name="shopping_bag" /><p className="title-medium">Your cart is empty</p><p className="body-medium text-variant">Add a planner or a desk essential to get started.</p></div>
        ) : step === 'cart' ? (
          <>
            <ul className="st-lines" role="list">
              {lines.map(line => (
                <li key={line.product.id} className="st-line">
                  <span className="st-line-thumb"><ProductImage product={line.product} small /></span>
                  <span className="st-line-info"><strong>{line.product.name}</strong><span>{naira(line.product.price)} each</span></span>
                  <QtyStepper qty={line.qty} max={maxQty} label={line.product.name} onChange={next => onSet(line.product.id, next)} />
                  <strong className="st-line-total">{naira(line.product.price * line.qty)}</strong>
                </li>
              ))}
            </ul>
            {left > 0 && <p className="st-free-hint"><Icon name="local_shipping" size="18" />Add {naira(left)} more for free delivery</p>}
          </>
        ) : (
          <form id="st-checkout" className="st-form" onSubmit={pay} noValidate>
            <TextField label="Full name" value={form.name} onChange={event => set('name', event.target.value)} error={errors.name} autoComplete="name" maxLength={80} />
            <TextField label="Email" type="email" value={form.email} onChange={event => set('email', event.target.value)} error={errors.email} autoComplete="email" help="We'll send your receipt here." />
            <TextField label="Phone" type="tel" value={form.phone} onChange={event => set('phone', event.target.value)} error={errors.phone} autoComplete="tel" placeholder="0801 234 5678" />
            <TextField label="Delivery address" value={form.address} onChange={event => set('address', event.target.value)} error={errors.address} autoComplete="street-address" maxLength={240} />
            <div className="st-form-row">
              <TextField label="City" value={form.city} onChange={event => set('city', event.target.value)} error={errors.city} autoComplete="address-level2" />
              <TextField label="State" value={form.state} onChange={event => set('state', event.target.value)} error={errors.state} autoComplete="address-level1" />
            </div>
            <TextField label="Note for delivery (optional)" as="textarea" rows={2} value={form.note} onChange={event => set('note', event.target.value)} maxLength={300} />
            {error && <p className="st-error" role="alert"><Icon name="error" size="18" />{error}</p>}
          </form>
        )}

        {lines.length > 0 && (
          <footer className="st-drawer-foot">
            <dl className="st-totals">
              <div><dt>Subtotal</dt><dd>{naira(totals.subtotal)}</dd></div>
              <div><dt>Delivery</dt><dd>{totals.delivery ? naira(totals.delivery) : 'Free'}</dd></div>
              <div className="st-grand"><dt>Total</dt><dd>{naira(totals.total)}</dd></div>
            </dl>
            {!available && <p className="st-note"><Icon name="info" size="18" />Payments are being set up. Please check back soon.</p>}
            {step === 'cart'
              ? <button type="button" className="btn btn-filled btn-block state-layer st-cta" onClick={() => setStep('details')} disabled={!available}>Checkout<Icon name="arrow_forward" /></button>
              : <button type="submit" form="st-checkout" className="btn btn-filled btn-block state-layer st-cta" disabled={busy || !available}><Icon name="lock" />{busy ? 'Opening secure payment…' : `Pay ${naira(totals.total)}`}</button>}
            <p className="st-secure"><Icon name="verified_user" size="16" />Secure card and bank payment. You'll return here after paying.</p>
          </footer>
        )}
      </aside>
    </div>
  );
}

/** After returning from checkout: confirm the order (polls while the payment settles). */
function OrderResult({ orderId, accessKey, payment, onDone, onPaid }) {
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const tries = useRef(0);
  useEffect(() => {
    if (payment === 'cancelled') return undefined;
    let timer;
    let alive = true;
    const check = async () => {
      try {
        const response = await API.get(`/store/orders/${orderId}`, { params: { key: accessKey } });
        if (!alive) return;
        setOrder(response.data.order);
        if (response.data.order.status === 'paid') { onPaid(); return; }
        if (response.data.order.status === 'pending' && tries.current < 20) { tries.current += 1; timer = setTimeout(check, 3000); }
      } catch (checkError) {
        if (alive) setError(apiError(checkError, 'Could not check your order.'));
      }
    };
    check();
    return () => { alive = false; clearTimeout(timer); };
  }, [orderId, accessKey, payment, onPaid]);

  const paid = order?.status === 'paid';
  const code = String(orderId).slice(-6).toUpperCase();
  return (
    <Dialog icon={payment === 'cancelled' ? 'remove_shopping_cart' : paid ? 'celebration' : 'hourglass_top'}
      title={payment === 'cancelled' ? 'Payment cancelled' : paid ? 'Order confirmed 🎉' : 'Confirming your payment…'}
      description={payment === 'cancelled' ? 'No money was taken. Your cart is still saved.' : paid ? `Order #${code} is paid. We've emailed your receipt.` : 'This usually takes a few seconds.'}
      onClose={onDone}
      actions={<><span className="spacer" /><button type="button" className="btn btn-filled state-layer" onClick={onDone}>{paid ? 'Keep shopping' : 'Close'}</button></>}>
      {error && <p className="st-error" role="alert"><Icon name="error" size="18" />{error}</p>}
      {!order && !error && payment !== 'cancelled' && <div className="st-center"><Spinner /></div>}
      {order && payment !== 'cancelled' && (
        <ul className="st-receipt" role="list">
          {order.items.map(item => <li key={item.productId}><span>{item.qty} × {item.name}</span><strong>{naira(item.total)}</strong></li>)}
          <li><span>Delivery</span><strong>{order.delivery ? naira(order.delivery) : 'Free'}</strong></li>
          <li className="st-grand"><span>Total</span><strong>{naira(order.total)}</strong></li>
        </ul>
      )}
      {order && !paid && order.status === 'pending' && tries.current >= 20 && <p className="body-medium text-variant">Still waiting for the bank. If you paid, you'll get an email as soon as it's confirmed.</p>}
    </Dialog>
  );
}

export default function Store() {
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState(null);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('all');
  const [cart, setCart] = useState(readCart);
  const [open, setOpen] = useState(false);
  const [bump, setBump] = useState(0);
  const [sort, setSort] = useState('featured');
  const [viewing, setViewing] = useState(null);

  const load = useCallback(async () => {
    setError('');
    try { setCatalog((await API.get('/store/products')).data); } catch (loadError) { setError(apiError(loadError, 'Could not load the store.')); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { try { window.localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch { /* storage unavailable */ } }, [cart]);

  const products = useMemo(() => catalog?.products || [], [catalog]);
  const maxQty = catalog?.maxQty || 20;
  const setQty = useCallback((id, qty) => {
    setCart(current => {
      const next = { ...current };
      if (qty <= 0) delete next[id]; else next[id] = Math.min(maxQty, qty);
      return next;
    });
    if (qty > 0) setBump(count => count + 1);
  }, [maxQty]);

  const lines = products.filter(product => cart[product.id]).map(product => ({ product, qty: cart[product.id] }));
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const subtotal = lines.reduce((sum, line) => sum + line.product.price * line.qty, 0);
  const delivery = !subtotal || subtotal >= (catalog?.freeDeliveryFrom || Infinity) ? 0 : catalog?.delivery || 0;
  const totals = { subtotal, delivery, total: subtotal + delivery };
  const filtered = category === 'all' ? products : products.filter(product => product.category === category);
  const shown = sort === 'low' ? [...filtered].sort((a, b) => a.price - b.price) : sort === 'high' ? [...filtered].sort((a, b) => b.price - a.price) : filtered;
  const featured = products.find(product => product.id === 'planner-2027');

  const orderId = params.get('order');
  const accessKey = params.get('key');
  const closeResult = () => setParams({}, { replace: true });
  const onPaid = useCallback(() => setCart({}), []);

  const cartButton = (
    <button type="button" className="st-cart-btn state-layer" onClick={() => setOpen(true)} aria-label={`Cart, ${count} ${count === 1 ? 'item' : 'items'}`}>
      <Icon name="shopping_bag" />
      {count > 0 && <span key={bump} className="st-cart-count">{count}</span>}
    </button>
  );

  return (
    <PublicShell title="Store" wide actions={cartButton}>
      <section className="st-hero">
        <div className="st-hero-copy">
          <p className="st-eyebrow">keeptab store</p>
          <h1 className="st-title">Tools that help you <span className="italic-accent">show up.</span></h1>
          <p className="body-large text-variant">Planners, journals and desk essentials for people who keep their goals in sight.</p>
          <div className="st-hero-actions">
            <a href="#products" className="btn btn-filled state-layer st-hero-btn"><Icon name="storefront" />Shop the collection</a>
            {featured && <button type="button" className="btn btn-outlined state-layer st-hero-btn" onClick={() => setViewing(featured)}>See the 2027 planner</button>}
          </div>
        </div>
        {featured && (
          <button type="button" className="st-hero-art" onClick={() => setViewing(featured)} aria-label={`Quick view: ${featured.name}`}>
            <img src={featured.image} alt="" />
            <span className="st-hero-tag"><span>{featured.badge}</span><strong>{featured.name}</strong><span>{naira(featured.price)}</span></span>
          </button>
        )}
      </section>

      <ul className="st-trust" role="list">
        <li><Icon name="local_shipping" /><span><strong>{catalog ? `Free delivery over ${naira(catalog.freeDeliveryFrom)}` : 'Delivery to your door'}</strong>{catalog ? `${naira(catalog.delivery)} below that` : ''}</span></li>
        <li><Icon name="lock" /><span><strong>Secure checkout</strong>Card or bank payment</span></li>
        <li><Icon name="local_fire_department" /><span><strong>Made for goal-getters</strong>Picked by the keeptab team</span></li>
      </ul>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="st-toolbar" id="products">
        <div className="st-cats" role="radiogroup" aria-label="Category">
          {CATEGORIES.map(item => (
            <button key={item.value} type="button" role="radio" aria-checked={category === item.value} className={`st-cat state-layer${category === item.value ? ' on' : ''}`} onClick={() => setCategory(item.value)}>{item.label}</button>
          ))}
        </div>
        <label className="st-sort">
          <span className="visually-hidden">Sort by</span>
          <Icon name="swap_vert" size="18" />
          <select value={sort} onChange={event => setSort(event.target.value)}>
            <option value="featured">Featured</option>
            <option value="low">Price: low to high</option>
            <option value="high">Price: high to low</option>
          </select>
        </label>
      </div>

      {!catalog && !error ? <div className="st-center"><Spinner /></div> : (
        <ul className="st-grid" role="list">
          {shown.map(product => <ProductCard key={product.id} product={product} qty={cart[product.id] || 0} onSet={setQty} maxQty={maxQty} onView={setViewing} />)}
        </ul>
      )}

      {count > 0 && !open && (
        <button type="button" className="st-cart-bar state-layer" onClick={() => setOpen(true)}>
          <Icon name="shopping_bag" /><span>{count} {count === 1 ? 'item' : 'items'} · {naira(totals.total)}</span><span className="st-cart-bar-cta">View cart<Icon name="arrow_forward" /></span>
        </button>
      )}

      <CartDrawer open={open} onClose={() => setOpen(false)} lines={lines} totals={totals} freeFrom={catalog?.freeDeliveryFrom || 0} maxQty={maxQty} onSet={setQty} available={Boolean(catalog?.available)} />
      {viewing && <QuickView product={viewing} qty={cart[viewing.id] || 0} onSet={setQty} maxQty={maxQty} onClose={() => setViewing(null)} onCart={() => { setViewing(null); setOpen(true); }} />}
      {orderId && accessKey && <OrderResult orderId={orderId} accessKey={accessKey} payment={params.get('payment')} onDone={closeResult} onPaid={onPaid} />}
    </PublicShell>
  );
}
