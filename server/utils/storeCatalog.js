/**
 * keeptab store catalog. Prices are in naira and are the only prices the checkout trusts:
 * the browser sends product ids and quantities, never amounts.
 * PLACEHOLDER PRICES — set your real prices here.
 */
const PRODUCTS = [
  { id: 'planner-2027', badge: 'Bestseller', name: '2027 Linen Planner', category: 'planning', price: 12500, image: '/store/planner.jpg', blurb: 'Hardcover linen planner with gold foil, monthly + weekly spreads and a ribbon marker.' },
  { id: 'journal', name: 'Goal Journal', category: 'planning', price: 8500, image: '/store/journal.jpg', blurb: 'Hardcover journal with gold lettering and prompts for your goals, wins and daily reflections.' },
  { id: 'pen-gold', name: 'Gold Writing Pen', category: 'planning', price: 3500, image: '/store/gold-pen.jpg', blurb: 'Engraved metal pen in polished gold. Smooth to write with, and pairs with the planner.' },
  { id: 'affirmation-calendar', badge: 'New', name: 'Affirmation Desk Calendar', category: 'wellbeing', price: 7500, image: '/store/affirmation-calendar.jpg', blurb: 'Stand-up flip calendar with a new affirmation every day, to start each morning with intention.' },
  { id: 'sticky-notes', name: 'Sticky Note Cube', category: 'planning', price: 2500, image: '/store/sticky-notes.jpg', blurb: 'Five bright colours, 400 sheets, for reminders that stay in sight.' },
  { id: 'mug-gratitude', name: 'Gratitude Mug', category: 'desk', price: 6500, image: '/store/mug.jpg', blurb: 'Matte black ceramic mug for slow mornings and focused afternoons.' },
  { id: 'desk-mat', badge: 'Popular', name: 'World Map Desk Mat', category: 'desk', price: 9500, image: '/store/desk-mat.jpg', blurb: 'Extra-large mouse and keyboard pad with stitched edges and a non-slip base.' },
  { id: 'pen-holder', name: 'Mesh Pen Holder', category: 'desk', price: 4500, image: '/store/pen-holder.jpg', blurb: 'Black metal mesh organiser with four compartments.' },
  { id: 'globe', name: 'Desk Globe', category: 'desk', price: 24000, image: '/store/globe.jpg', blurb: 'Vintage-style globe on a wooden base, for the places on your vision board.' },
  { id: 'stress-balls', badge: 'Gift idea', name: 'Motivation Stress Balls (4)', category: 'wellbeing', price: 5000, image: '/store/stress-balls.jpg', blurb: '“Yes I can do it”, “Don’t give up” and more. Squeeze, breathe, keep going.' }
];

const DELIVERY_NGN = Number(process.env.STORE_DELIVERY_NGN || 3000);
const FREE_DELIVERY_FROM = Number(process.env.STORE_FREE_DELIVERY_FROM || 50000);
const MAX_QTY = 20;

const byId = new Map(PRODUCTS.map(product => [product.id, product]));

/** Turns [{ id, qty }] from the browser into priced lines and totals (throws on bad input). */
const priceCart = items => {
  if (!Array.isArray(items) || !items.length) throw Object.assign(new Error('Your cart is empty.'), { status: 400 });
  const merged = new Map();
  items.forEach(item => {
    const product = byId.get(String(item?.id));
    const qty = Math.floor(Number(item?.qty));
    if (!product || !Number.isFinite(qty) || qty < 1) throw Object.assign(new Error('Something in your cart is no longer available.'), { status: 400 });
    merged.set(product.id, Math.min(MAX_QTY, (merged.get(product.id) || 0) + qty));
  });
  const lines = [...merged].map(([id, qty]) => {
    const product = byId.get(id);
    return { productId: id, name: product.name, unitPrice: product.price, qty, total: product.price * qty };
  });
  const subtotal = lines.reduce((sum, line) => sum + line.total, 0);
  const delivery = subtotal >= FREE_DELIVERY_FROM ? 0 : DELIVERY_NGN;
  return { lines, subtotal, delivery, total: subtotal + delivery };
};

module.exports = { PRODUCTS, DELIVERY_NGN, FREE_DELIVERY_FROM, MAX_QTY, priceCart };
