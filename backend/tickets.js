const express = require('express');
const crypto = require('crypto');
const Joi = require('joi');
const Ticket = require('./models/Ticket');
const { signTicketJwt, verifyTicketJwt } = require('./utils/jwt-utils');
const { loadPublicKey } = require('./utils/keys');

const router = express.Router();

function signHmac(code) {
  const secret = process.env.HMAC_SECRET || 'default_dev_secret';
  return crypto.createHmac('sha256', secret).update(code).digest('hex');
}

function safeEqual(a, b) {
  try {
    const aBuf = Buffer.from(a || '', 'utf8');
    const bBuf = Buffer.from(b || '', 'utf8');
    if (aBuf.length !== bBuf.length) return false;
    return crypto.timingSafeEqual(aBuf, bBuf);
  } catch {
    return false;
  }
}

// Validation schemas
const createSchema = Joi.object({
  code: Joi.string().optional(),
  movie: Joi.string().optional(),
  seat: Joi.string().optional(),
  showTime: Joi.date().optional(),
  purchaser: Joi.string().optional(),
  useRS256: Joi.boolean().optional() // request to use RS256 if server supports it
});

const verifySchema = Joi.object({
  token: Joi.string().optional(),
  code: Joi.string().optional(),
  signature: Joi.string().optional(),
  markUsed: Joi.boolean().optional().default(true),
  verifierId: Joi.string().optional()
});

// Helper admin check (keeps ADMIN_KEY for compat, also supports ADMIN_JWT optional)
function isAdmin(req) {
  const headerKey = req.header('x-admin-key');
  if (process.env.ADMIN_KEY && headerKey && headerKey === process.env.ADMIN_KEY) return true;
  // optional: ADMIN_JWT
  const adminJwt = req.header('authorization') ? req.header('authorization').split(' ')[1] : null;
  if (adminJwt && process.env.ADMIN_JWT_SECRET) {
    try {
      const jwt = require('jsonwebtoken');
      const decoded = jwt.verify(adminJwt, process.env.ADMIN_JWT_SECRET);
      if (decoded && decoded.role === 'admin') return true;
    } catch (err) {
      // ignore
    }
  }
  return false;
}

// Create ticket (protected)
router.post('/tickets/create', async (req, res) => {
  if (!isAdmin(req)) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  const { error, value } = createSchema.validate(req.body);
  if (error) return res.status(400).json({ error: error.message });

  const { code, movie, seat, showTime, purchaser, useRS256 } = value;
  const ticketCode = code || ('TCK-' + Math.random().toString(36).slice(2, 10).toUpperCase());

  try {
    // decide which algorithm to use
    let ticketData = {
      code: ticketCode,
      movie,
      seat,
      showTime,
      purchaser
    };

    const privateKeyAvailable = !!process.env.PRIVATE_KEY || !!process.env.PRIVATE_KEY_PATH;
    if (useRS256 && privateKeyAvailable) {
      // create JWT token with payload
      const payload = { code: ticketCode, movie, seat, showTime };
      const token = signTicketJwt(payload, { expiresIn: '30d' });
      ticketData = { ...ticketData, token, algo: 'RS256' };
    } else {
      // legacy HMAC signature
      const signature = signHmac(ticketCode);
      ticketData = { ...ticketData, signature, algo: 'HMAC' };
    }

    const ticket = new Ticket(ticketData);
    await ticket.save();

    // response: if RS256 we return token, else token style code:signature for legacy
    if (ticket.algo === 'RS256') {
      return res.json({ ticket: { code: ticket.code, algo: ticket.algo }, token: ticket.token });
    } else {
      const tokenOut = `${ticket.code}:${ticket.signature}`;
      return res.json({ ticket: { code: ticket.code, algo: ticket.algo }, token: tokenOut });
    }
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'create failed', details: err.message });
  }
});

// Public endpoint to get public key (for offline verifiers)
router.get('/keys/public', (req, res) => {
  const pub = loadPublicKey();
  if (!pub) return res.status(404).json({ error: 'public key not configured' });
  res.type('text/plain').send(pub);
});

// Verify ticket (atomic)
router.post('/tickets/verify', async (req, res) => {
  const { error, value } = verifySchema.validate(req.body);
  if (error) return res.status(400).json({ valid: false, reason: error.message });

  const { token, code, signature, markUsed, verifierId } = value;

  // Case 1: token looks like a JWT (contains '.')
  if (token && token.includes('.')) {
    // verify JWT signature and payload
    try {
      const payload = verifyTicketJwt(token);
      const ticketCode = payload.code;
      if (!ticketCode) return res.json({ valid: false, reason: 'payload sem code' });

      // atomic findOneAndUpdate: mark used only if used:false and token matches
      const now = new Date();
      const updated = await Ticket.findOneAndUpdate(
        { code: ticketCode, token, algo: 'RS256', used: false, revoked: false },
        { $set: { used: markUsed ? true : false, usedAt: markUsed ? now : undefined } },
        { new: true }
      ).lean();

      if (!updated) {
        // determine reason: maybe not found, already used, revoked, or token mismatch
        const exists = await Ticket.findOne({ code: ticketCode }).lean();
        if (!exists) return res.json({ valid: false, reason: 'ingresso não encontrado' });
        if (exists.revoked) return res.json({ valid: false, reason: 'ingresso revogado' });
        if (exists.used) return res.json({ valid: false, reason: 'ingresso já utilizado' });
        return res.json({ valid: false, reason: 'token inválido ou não corresponde ao ingresso' });
      }

      // success
      return res.json({
        valid: true,
        reason: 'ingresso válido',
        ticket: {
          code: updated.code,
          movie: updated.movie,
          seat: updated.seat,
          showTime: updated.showTime,
          purchaser: updated.purchaser,
          issuedAt: updated.issuedAt,
          usedAt: updated.usedAt
        }
      });
    } catch (err) {
      return res.json({ valid: false, reason: 'assinatura JWT inválida: ' + err.message });
    }
  }

  // Case 2: legacy: either token of form code:signature OR code+signature fields
  let c = code, s = signature;
  if (token && !c && !s) {
    const parts = token.split(':');
    if (parts.length !== 2) {
      return res.status(400).json({ valid: false, reason: 'token format inválido' });
    }
    c = parts[0];
    s = parts[1];
  }
  if (!c || !s) return res.status(400).json({ valid: false, reason: 'code e signature obrigatórios' });

  // recompute expected HMAC
  const expected = signHmac(c);
  if (!safeEqual(expected, s)) {
    return res.json({ valid: false, reason: 'assinatura inválida' });
  }

  // atomic update: mark used if not used
  const now = new Date();
  const updated = await Ticket.findOneAndUpdate(
    { code: c, signature: s, algo: 'HMAC', used: false, revoked: false },
    { $set: { used: markUsed ? true : false, usedAt: markUsed ? now : undefined } },
    { new: true }
  ).lean();

  if (!updated) {
    const exists = await Ticket.findOne({ code: c }).lean();
    if (!exists) return res.json({ valid: false, reason: 'ingresso não encontrado' });
    if (exists.revoked) return res.json({ valid: false, reason: 'ingresso revogado' });
    if (exists.used) return res.json({ valid: false, reason: 'ingresso já utilizado' });
    return res.json({ valid: false, reason: 'assinatura não corresponde ao ingresso salvo' });
  }

  return res.json({
    valid: true,
    reason: 'ingresso válido',
    ticket: {
      code: updated.code,
      movie: updated.movie,
      seat: updated.seat,
      showTime: updated.showTime,
      purchaser: updated.purchaser,
      issuedAt: updated.issuedAt,
      usedAt: updated.usedAt
    }
  });
});

module.exports = router;