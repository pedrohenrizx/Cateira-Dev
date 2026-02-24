// Script simples para criar um ingresso de teste (RS256 se PRIVATE_KEY disponível, senão HMAC)
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Ticket = require('./models/Ticket');
const crypto = require('crypto');
const { signTicketJwt } = require('./utils/jwt-utils');

dotenv.config();

function signHmac(code) {
  const secret = process.env.HMAC_SECRET || 'default_dev_secret';
  return crypto.createHmac('sha256', secret).update(code).digest('hex');
}

async function run() {
  if (!process.env.MONGO_URI) {
    console.error('Defina MONGO_URI no .env antes de rodar seed');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI, {});
  const code = 'TEST-' + Math.random().toString(36).slice(2, 10).toUpperCase();

  let ticketData = {
    code,
    movie: 'Spinning Movie',
    seat: 'C12',
    showTime: new Date(Date.now() + 1000 * 60 * 60 * 24),
    purchaser: 'Seed User'
  };

  try {
    if (process.env.PRIVATE_KEY || process.env.PRIVATE_KEY_PATH) {
      const token = signTicketJwt({ code, movie: ticketData.movie, seat: ticketData.seat, showTime: ticketData.showTime }, { expiresIn: '30d' });
      ticketData.token = token;
      ticketData.algo = 'RS256';
    } else {
      const signature = signHmac(code);
      ticketData.signature = signature;
      ticketData.algo = 'HMAC';
    }

    const ticket = new Ticket(ticketData);
    await ticket.save();
    console.log('Ingress created:');
    console.log('code:', code);
    if (ticket.algo === 'RS256') {
      console.log('token (JWT):', ticket.token);
    } else {
      console.log('signature:', ticket.signature);
      console.log('token to encode in QR:', `${code}:${ticket.signature}`);
    }
    await mongoose.disconnect();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
run();