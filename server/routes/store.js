const crypto = require('crypto');
const express = require('express');
const jwt = require('jsonwebtoken');
const { body, param, query } = require('express-validator');
const Order = require('../models/Order');
const { handleValidation } = require('../utils/validate');
const { PRODUCTS, DELIVERY_NGN, FREE_DELIVERY_FROM, MAX_QTY, priceCart } = require('../utils/storeCatalog');
const bachs = require('../services/bachs');
const { ADMIN_EMAIL, sendMail, escape } = require('../services/mailer');

const router = express.Router();

const siteUrl = path => `${(process.env.CLIENT_URL || 'http://localhost:3000').split(',')[0].trim().replace(/\/+$/, '')}${path}`;
const returnUrl = path => (process.env.PUBLIC_SITE_URL ? `${process.env.PUBLIC_SITE_URL.trim().replace(/\/+$/, '')}${path}` : siteUrl(path));
const naira = amount => `₦${Number(amount).toLocaleString('en-NG')}`;

/** Signed-in shoppers get their order linked to their account; guests are fine too. */
const optionalUserId = req => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try { return jwt.verify(header.slice(7), process.env.JWT_SECRET).id; } catch { return null; }
};

// Small per-IP limit on starting checkouts (public endpoint).
const hits = new Map();
const checkoutLimit = (req, res, next) => {
  const now = Date.now();
  const recent = (hits.get(req.ip) || []).filter(time => now - time < 10 * 60 * 1000);
  if (recent.length >= 10) return res.status(429).json({ message: 'Too many checkout attempts. Please wait a few minutes.' });
  recent.push(now);
  hits.set(req.ip, recent);
  if (hits.size > 5000) hits.clear();
  next();
};

/** Marks an order paid (once) and emails the customer and the shop owner. */
const fulfilOrder = async (order, { chargeId } = {}) => {
  const claimed = await Order.findOneAndUpdate({ _id: order._id, status: 'pending' }, { status: 'paid', paidAt: new Date(), ...(chargeId ? { chargeId } : {}) }, { new: true });
  if (!claimed) return false;
  const lines = claimed.items.map(item => `${item.qty} × ${item.name} — ${naira(item.total)}`).join('\n');
  const where = `${claimed.customer.address}, ${claimed.customer.city}, ${claimed.customer.state}`;
  sendMail({
    to: claimed.customer.email,
    subject: `Your keeptab order #${String(claimed._id).slice(-6).toUpperCase()}`,
    text: `Hi ${claimed.customer.name},\n\nThanks for your order. We've received your payment of ${naira(claimed.total)}.\n\n${lines}\nDelivery: ${naira(claimed.delivery)}\n\nWe'll deliver to: ${where}\n\n— keeptab`,
    html: `<div style="font:15px/1.5 -apple-system,Segoe UI,sans-serif;color:#111;max-width:520px"><h2 style="margin:0 0 12px">Thanks for your order 🎉</h2>
      <p>Hi ${escape(claimed.customer.name)}, we've received your payment of <strong>${naira(claimed.total)}</strong>.</p>
      <pre style="font:14px/1.6 inherit;white-space:pre-wrap">${escape(lines)}\nDelivery: ${naira(claimed.delivery)}</pre>
      <p>We'll deliver to: ${escape(where)}</p></div>`
  }).catch(() => {});
  sendMail({
    to: ADMIN_EMAIL,
    subject: `New store order ${naira(claimed.total)} — ${claimed.customer.name}`,
    text: `Order ${claimed._id}\n\n${lines}\nDelivery: ${naira(claimed.delivery)}\nTotal: ${naira(claimed.total)}\n\n${claimed.customer.name}\n${claimed.customer.email} · ${claimed.customer.phone}\n${where}\n${claimed.customer.note ? `Note: ${claimed.customer.note}` : ''}`
  }).catch(() => {});
  return true;
};

/** Called by the Bachs webhook when the event isn't for a Community payment. Returns true if it was a store order. */
const handleOrderWebhook = async ({ checkoutId, reference, data, eventId }) => {
  let order = checkoutId ? await Order.findOne({ checkoutId }) : null;
  if (!order && reference && /^[a-f0-9]{24}$/i.test(reference)) order = await Order.findById(reference);
  if (!order) return false;
  if (eventId && order.events.includes(eventId)) return true;
  if (data?.currency && data?.amount && (String(data.currency).toUpperCase() !== order.currency || Number(data.amount) + 0.001 < order.total)) {
    console.warn(`Bachs webhook amount mismatch for order ${order._id}: ${data.amount} ${data.currency}`);
    return true;
  }
  if (eventId) await Order.updateOne({ _id: order._id }, { $addToSet: { events: eventId } });
  await fulfilOrder(order, { chargeId: data?.charge_id });
  return true;
};

// GET /api/store/products - Catalog, delivery rules and whether payments are switched on
router.get('/products', (req, res) => {
  res.json({ products: PRODUCTS, delivery: DELIVERY_NGN, freeDeliveryFrom: FREE_DELIVERY_FROM, maxQty: MAX_QTY, currency: 'NGN', available: bachs.configured() });
});

// POST /api/store/checkout - Price the cart on the server, save the order and start a Bachs checkout
router.post('/checkout', checkoutLimit, [
  body('items').isArray({ min: 1, max: 30 }),
  body('customer.name').trim().isLength({ min: 2, max: 80 }).withMessage('Enter your full name.'),
  body('customer.email').trim().isEmail().withMessage('Enter a valid email address.').normalizeEmail(),
  body('customer.phone').trim().matches(/^[+0-9 ()-]{7,20}$/).withMessage('Enter a valid phone number.'),
  body('customer.address').trim().isLength({ min: 5, max: 240 }).withMessage('Enter your delivery address.'),
  body('customer.city').trim().isLength({ min: 2, max: 60 }).withMessage('Enter your city.'),
  body('customer.state').trim().isLength({ min: 2, max: 60 }).withMessage('Enter your state.'),
  body('customer.note').optional().trim().isLength({ max: 300 }),
  handleValidation
], async (req, res) => {
  if (!bachs.configured()) return res.status(503).json({ message: 'Payments aren’t set up yet. Please try again later.' });
  let order;
  try {
    const priced = priceCart(req.body.items);
    const accessKey = crypto.randomBytes(16).toString('hex');
    order = await Order.create({ user: optionalUserId(req), items: priced.lines, subtotal: priced.subtotal, delivery: priced.delivery, total: priced.total, customer: req.body.customer, accessKey });
    const back = `/store?order=${order._id}&key=${accessKey}`;
    const session = await bachs.createCheckout({
      amount: priced.total.toFixed(2),
      currency: 'NGN',
      customer: { email: order.customer.email, name: order.customer.name },
      successUrl: returnUrl(`${back}&payment=success`),
      cancelUrl: returnUrl(`${back}&payment=cancelled`),
      metadata: { order_id: String(order._id), product: 'store_order' },
      reference: String(order._id),
      idempotencyKey: `store-${order._id}`
    });
    const checkoutId = session.checkout_id || session.id;
    const url = session.checkout_url || session.url;
    if (!checkoutId || !url) throw new Error('Bachs did not return a checkout URL');
    await Order.updateOne({ _id: order._id }, { checkoutId });
    res.status(201).json({ checkoutUrl: url, orderId: order._id });
  } catch (error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error('Store checkout error:', error.message, error.details || '');
    if (order) await Order.updateOne({ _id: order._id, status: 'pending' }, { status: 'failed' }).catch(() => {});
    const localhost = /localhost is not allowed/i.test(JSON.stringify(error.details || ''));
    res.status(502).json({ message: localhost ? 'Payments can’t return to a local address. Set PUBLIC_SITE_URL to your live site, or test on the live site.' : 'Could not start the payment. Please try again.' });
  }
});

// GET /api/store/orders/:id?key=… - Order status after returning from checkout (also asks Bachs directly)
router.get('/orders/:id', [param('id').isMongoId(), query('key').isHexadecimal().isLength({ min: 32, max: 32 }), handleValidation], async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).select('+accessKey');
    if (!order || !crypto.timingSafeEqual(Buffer.from(order.accessKey), Buffer.from(String(req.query.key)))) return res.status(404).json({ message: 'Order not found.' });
    if (order.status === 'pending' && order.checkoutId && bachs.configured()) {
      const session = await bachs.getCheckout(order.checkoutId).catch(() => null);
      if (session && bachs.isPaidCheckout(session)) await fulfilOrder(order);
    }
    const latest = await Order.findById(order._id);
    res.json({ order: { _id: latest._id, status: latest.status, items: latest.items, subtotal: latest.subtotal, delivery: latest.delivery, total: latest.total, customer: { name: latest.customer.name, city: latest.customer.city }, createdAt: latest.createdAt } });
  } catch (error) {
    console.error('Order status error:', error);
    res.status(500).json({ message: 'Could not check your order.' });
  }
});

module.exports = { router, handleOrderWebhook };
