// A server that answers for websites with https, on this computer. Its certificate is made for the run, so the browser is
// started with --ignore-certificate-errors.
import crypto from 'node:crypto';
import https from 'node:https';

const der = (tag, ...parts) => { const b = Buffer.concat(parts), n = b.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 129, n] : [tag, 130, n >> 8, n & 255]), b]); };
export function certificate() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const how = der(48, der(6, Buffer.from('2a8648ce3d040302', 'hex'))), who = der(48, der(49, der(48, der(6, Buffer.from([85, 4, 3])), der(12, Buffer.from('test')))));   // (ecdsa with SHA-256; CN=test)
  const date = days => der(23, Buffer.from(new Date(Date.now() + days * 864e5).toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
  const body = der(48, der(160, der(2, Buffer.from([2]))), der(2, Buffer.from([1])), how, who, der(48, date(-1), date(9)), who, publicKey.export({ type: 'spki', format: 'der' }));
  const cert = der(48, body, how, der(3, Buffer.from([0]), crypto.sign('sha256', body, privateKey)));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').replace(/.{64}/g, '$&\n')}\n-----END CERTIFICATE-----\n` };
}
export const serve = answer => new Promise(done => { const s = https.createServer(certificate(), answer).listen(0, '127.0.0.1', () => done(s)); });
