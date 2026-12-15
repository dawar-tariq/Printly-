// This file is also bundled in the optional Printly overlay. Only public keys leave Android.
import { createHash, createPublicKey, verify, randomBytes } from 'node:crypto';
export function hash(s) {
  return createHash('sha256').update(s).digest('hex');
}
export function secret() {
  return randomBytes(24).toString('base64url');
}
export function norm(s) {
  return typeof s === 'string' ? s.trim().replace(/[\s-]/g, '').toUpperCase() : '';
}
export function referenceOK(ref) {
  return /^[A-Z0-9]{8,35}$/.test(ref) && /\d/.test(ref);
}
export function verifyDevice(raw, key, signature, now = Date.now()) {
  try {
    if (
      typeof signature !== 'string' ||
      typeof key !== 'string' ||
      key.length > 220 ||
      !/^[A-Za-z0-9+/=]{70,120}$/.test(signature) ||
      raw.length > 4096
    )
      return false;
    const body = JSON.parse(raw);
    if (
      !Number.isSafeInteger(body.ts) ||
      Math.abs(body.ts - now) > 120_000 ||
      typeof body.nonce !== 'string' ||
      !/^[a-zA-Z0-9_-]{20,48}$/.test(body.nonce)
    )
      return false;
    const pub = createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' });
    return (
      pub.asymmetricKeyType === 'ec' &&
      pub.asymmetricKeyDetails?.namedCurve === 'prime256v1' &&
      verify('sha256', Buffer.from('inksett/1\n' + raw), pub, Buffer.from(signature, 'base64'))
    );
  } catch {
    return false;
  }
}
