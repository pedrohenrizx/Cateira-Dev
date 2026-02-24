const express = require('express');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const securityMiddleware = require('./middleware/security');
const cors = require('cors');
const pino = require('pino');

dotenv.config();

const log = pino({ level: process.env.LOG_LEVEL || 'info' });

const app = express();
app.use(express.json());

// security middleware (helmet, cors restrict, rate-limit)
securityMiddleware(app);

// simple request logger
app.use((req, res, next) => {
  log.info({ method: req.method, url: req.url, ip: req.ip }, 'incoming request');
  next();
});

const ticketsRouter = require('./tickets');
app.use('/api', ticketsRouter);

// expose a healthcheck
app.get('/healthz', (req, res) => res.json({ ok: true }));

const port = process.env.PORT || 4000;

async function start() {
  if (!process.env.MONGO_URI) {
    console.error('MONGO_URI não definido em .env');
    process.exit(1);
  }
  await mongoose.connect(process.env.MONGO_URI, {});
  app.listen(port, () => {
    log.info(`Server running on http://localhost:${port}`);
  });
}

start().catch(err => {
  console.error(err);
  process.exit(1);
});