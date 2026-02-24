const jwt = require('jsonwebtoken');
const { loadPrivateKey, loadPublicKey } = require('./keys');

function signTicketJwt(payload, opts = {}) {
  const privateKey = loadPrivateKey();
  if (!privateKey) throw new Error('PRIVATE_KEY not available');
  const signOptions = {
    algorithm: 'RS256',
    expiresIn: opts.expiresIn || '30d',
    keyid: opts.kid || 'v1'
  };
  return jwt.sign(payload, privateKey, signOptions);
}

function verifyTicketJwt(token) {
  const publicKey = loadPublicKey();
  if (!publicKey) throw new Error('PUBLIC_KEY not available');
  return jwt.verify(token, publicKey, { algorithms: ['RS256'] });
}

module.exports = { signTicketJwt, verifyTicketJwt };