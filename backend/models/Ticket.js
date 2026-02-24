const mongoose = require('mongoose');

const TicketSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  movie: String,
  seat: String,
  showTime: Date,
  purchaser: String,
  issuedAt: { type: Date, default: Date.now },
  // legacy signature (HMAC) kept for compatibility
  signature: { type: String },
  // new token (JWS / JWT) when using RS256
  token: { type: String },
  // algorithm used to sign/validate: 'RS256' or 'HMAC'
  algo: { type: String, enum: ['RS256', 'HMAC'], default: 'HMAC' },
  used: { type: Boolean, default: false },
  usedAt: { type: Date },
  revoked: {
    type: Boolean,
    default: false
  },
  revokedAt: Date,
  revokedReason: String
});

module.exports = mongoose.model('Ticket', TicketSchema);