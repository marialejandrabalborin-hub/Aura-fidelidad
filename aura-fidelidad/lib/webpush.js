// Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) usando solo el módulo crypto de Node.
// Sin dependencias externas.
'use strict';
const crypto = require('crypto');

const b64u = {
  enc: (buf) => Buffer.from(buf).toString('base64url'),
  dec: (str) => Buffer.from(str, 'base64url'),
};

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

/** Genera un par de claves VAPID (P-256). */
function generateVAPIDKeys() {
  const ecdh = crypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    publicKey: b64u.enc(ecdh.getPublicKey()), // 65 bytes sin comprimir
    privateKey: b64u.enc(ecdh.getPrivateKey()), // 32 bytes
  };
}

function vapidPrivateKeyObject(publicKey, privateKey) {
  const pub = b64u.dec(publicKey);
  return crypto.createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64u.enc(pub.subarray(1, 33)),
      y: b64u.enc(pub.subarray(33, 65)),
      d: privateKey,
    },
    format: 'jwk',
  });
}

function vapidHeader(endpoint, { publicKey, privateKey, subject }) {
  const aud = new URL(endpoint).origin;
  const header = b64u.enc(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const body = b64u.enc(
    JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject })
  );
  const unsigned = `${header}.${body}`;
  const sig = crypto.sign('sha256', Buffer.from(unsigned), {
    key: vapidPrivateKeyObject(publicKey, privateKey),
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${unsigned}.${b64u.enc(sig)}, k=${publicKey}`;
}

/** Cifra el contenido para una suscripción (aes128gcm). */
function encrypt(payload, subscription, { salt, asKeys } = {}) {
  const uaPublic = b64u.dec(subscription.keys.p256dh);
  const authSecret = b64u.dec(subscription.keys.auth);

  const ecdh = asKeys || crypto.createECDH('prime256v1');
  if (!asKeys) ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);

  salt = salt || crypto.randomBytes(16);

  const prkKey = hmac(authSecret, shared);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic, Buffer.from([1])]);
  const ikm = hmac(prkKey, keyInfo);

  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: aes128gcm\0'), Buffer.from([1])])).subarray(0, 16);
  const nonce = hmac(prk, Buffer.concat([Buffer.from('Content-Encoding: nonce\0'), Buffer.from([1])])).subarray(0, 12);

  const plaintext = Buffer.concat([Buffer.from(payload), Buffer.from([2])]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);

  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, ciphertext]);
}

/**
 * Envía una notificación. Devuelve { ok, status, gone }.
 * gone = true cuando la suscripción ya no existe (hay que borrarla).
 */
async function sendNotification(subscription, payload, vapid, ttl = 86400) {
  const body = encrypt(typeof payload === 'string' ? payload : JSON.stringify(payload), subscription);
  const res = await fetch(subscription.endpoint, {
    method: 'POST',
    headers: {
      Authorization: vapidHeader(subscription.endpoint, vapid),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'normal',
    },
    body,
  });
  return { ok: res.ok, status: res.status, gone: res.status === 404 || res.status === 410 };
}

module.exports = { generateVAPIDKeys, sendNotification, encrypt, vapidHeader, b64u };
