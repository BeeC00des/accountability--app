const mongoose = require('mongoose');

/** A store order paid through Bachs hosted checkout. Guests can order; signed-in members are linked. */
const orderSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  items: [{
    productId: { type: String, required: true },
    name: { type: String, required: true },
    unitPrice: { type: Number, required: true },
    qty: { type: Number, required: true, min: 1 },
    total: { type: Number, required: true }
  }],
  subtotal: { type: Number, required: true },
  delivery: { type: Number, required: true },
  total: { type: Number, required: true },
  currency: { type: String, default: 'NGN' },
  customer: {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, trim: true, lowercase: true, maxlength: 120 },
    phone: { type: String, required: true, trim: true, maxlength: 30 },
    address: { type: String, required: true, trim: true, maxlength: 240 },
    city: { type: String, required: true, trim: true, maxlength: 60 },
    state: { type: String, required: true, trim: true, maxlength: 60 },
    note: { type: String, trim: true, maxlength: 300, default: '' }
  },
  // Random token so a guest can check their own order status without signing in.
  accessKey: { type: String, required: true, select: false },
  checkoutId: { type: String, index: true, sparse: true },
  chargeId: { type: String },
  status: { type: String, enum: ['pending', 'paid', 'failed', 'expired', 'shipped', 'delivered'], default: 'pending', index: true },
  paidAt: { type: Date },
  events: [{ type: String }]
}, { timestamps: true });

module.exports = mongoose.model('Order', orderSchema);
