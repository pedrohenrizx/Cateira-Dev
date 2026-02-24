const fs = require('fs');

function loadPrivateKey() {
  if (process.env.PRIVATE_KEY) {
    return process.env.PRIVATE_KEY;
  }
  if (process.env.PRIVATE_KEY_PATH) {
    return fs.readFileSync(process.env.PRIVATE_KEY_PATH, 'utf8');
  }
  return null;
}

function loadPublicKey() {
  if (process.env.PUBLIC_KEY) {
    return process.env.PUBLIC_KEY;
  }
  if (process.env.PUBLIC_KEY_PATH) {
    return fs.readFileSync(process.env.PUBLIC_KEY_PATH, 'utf8');
  }
  return null;
}

module.exports = { loadPrivateKey, loadPublicKey };