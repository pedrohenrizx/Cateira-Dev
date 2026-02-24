const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');

function securityMiddleware(app) {
  app.use(helmet());

  const apiLimiter = rateLimit({
    windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '10000', 10), // default 10s
    max: parseInt(process.env.RATE_LIMIT_MAX || '30', 10), // default 30 reqs per window
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use(apiLimiter);

  app.use(cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    optionsSuccessStatus: 200
  }));
}

module.exports = securityMiddleware;