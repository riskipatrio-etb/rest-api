import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import jwt from 'jsonwebtoken';
import {
  DEFAULT_TTL_SECONDS,
  getConfig,
  signToken,
  verifyToken,
} from '../src/backend/jwt.js';

const ENV_KEYS = ['JWT_SECRET', 'JWT_ALGORITHM', 'JWT_TTL_SECONDS'];
let saved;

beforeEach(() => {
  saved = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  process.env.JWT_SECRET = 'test-secret';
  delete process.env.JWT_ALGORITHM;
  delete process.env.JWT_TTL_SECONDS;
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}

test('getConfig default: HS256, ttl 86400, secret dari env', () => {
  assert.equal(DEFAULT_TTL_SECONDS, 86400);
  const cfg = getConfig();
  assert.deepEqual(cfg, { secret: 'test-secret', algorithm: 'HS256', ttlSeconds: 86400 });
});

test('getConfig tanpa JWT_SECRET memakai fallback acak stabil per proses', () => {
  delete process.env.JWT_SECRET;
  const a = getConfig();
  const b = getConfig();
  assert.equal(typeof a.secret, 'string');
  assert.ok(a.secret.length >= 32);
  assert.equal(a.secret, b.secret);
});

test('getConfig env override valid', () => {
  process.env.JWT_SECRET = 'other';
  process.env.JWT_ALGORITHM = 'HS256';
  process.env.JWT_TTL_SECONDS = '60';
  assert.deepEqual(getConfig(), { secret: 'other', algorithm: 'HS256', ttlSeconds: 60 });
});

test('getConfig menolak JWT_SECRET kosong/whitespace', () => {
  for (const v of ['', '   ', '\t\n']) {
    process.env.JWT_SECRET = v;
    assert.throws(() => getConfig(), Error, JSON.stringify(v));
  }
});

test('getConfig menolak JWT_ALGORITHM selain HS256', () => {
  for (const v of ['none', 'RS256', 'hs256', '']) {
    process.env.JWT_ALGORITHM = v;
    assert.throws(() => getConfig(), Error, v);
  }
});

test('getConfig menolak JWT_TTL_SECONDS invalid', () => {
  for (const v of ['0', '-1', 'abc', 'true', '1.5', '']) {
    process.env.JWT_TTL_SECONDS = v;
    assert.throws(() => getConfig(), Error, v);
  }
});

test('signToken/verifyToken roundtrip payload', () => {
  const token = signToken({ sub: 'admin', role: 'x' });
  assert.equal(token.split('.').length, 3);
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const payload = verifyToken(token);
  assert.equal(payload.sub, 'admin');
  assert.equal(payload.role, 'x');
  assert.equal(typeof payload.iat, 'number');
  assert.equal(typeof payload.exp, 'number');
  assert.equal(payload.exp - payload.iat, 86400);
});

test('signToken tidak memodifikasi objek payload', () => {
  const input = { sub: 'admin' };
  signToken(input);
  assert.deepEqual(input, { sub: 'admin' });
});

test('signToken menghormati iat payload (backdate)', () => {
  const iat = Math.floor(Date.now() / 1000) - 100;
  const token = signToken({ sub: 'admin', iat });
  const payload = verifyToken(token);
  assert.equal(payload.iat, iat);
  assert.equal(payload.exp, iat + 86400);
});

test('token dari env sama saling verify; secret beda ditolak', () => {
  const token = signToken({ sub: 'admin' });
  process.env.JWT_SECRET = 'different-secret';
  assert.equal(verifyToken(token), null);
});

test('verifyToken menolak signature diubah', () => {
  const token = signToken({ sub: 'admin' });
  const [h, p, s] = token.split('.');
  const tampered = s.slice(0, -1) + (s.endsWith('A') ? 'B' : 'A');
  assert.equal(verifyToken(`${h}.${p}.${tampered}`), null);
});

test('verifyToken menolak payload diubah', () => {
  const token = signToken({ sub: 'admin' });
  const [h, , s] = token.split('.');
  const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());
  payload.sub = 'root';
  assert.equal(verifyToken(`${h}.${b64url(payload)}.${s}`), null);
});

test('verifyToken menolak alg none', () => {
  const token = `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url({ sub: 'admin', exp: 9999999999 })}.`;
  assert.equal(verifyToken(token), null);
});

test('verifyToken menolak HS384 dengan secret sama', () => {
  const token = jwt.sign({ sub: 'admin' }, 'test-secret', { algorithm: 'HS384' });
  assert.equal(verifyToken(token), null);
});

test('verifyToken menolak token acak/rusak/tipe salah', () => {
  for (const t of ['', null, undefined, 123, {}, [], 'abc', 'a.b', 'a.b.c.d', '..']) {
    assert.doesNotThrow(() => verifyToken(t));
    assert.equal(verifyToken(t), null, JSON.stringify(t));
  }
});

test('verifyToken menolak token expired', () => {
  const past = Math.floor(Date.now() / 1000) - 10;
  const token = jwt.sign({ sub: 'a', exp: past }, 'test-secret', { algorithm: 'HS256' });
  assert.equal(verifyToken(token), null);
});

test('verifyToken menolak token tanpa exp', () => {
  const token = jwt.sign({ sub: 'a' }, 'test-secret', { algorithm: 'HS256' });
  assert.equal(verifyToken(token), null);
});

test('verifyToken menolak nbf di masa depan', () => {
  const future = Math.floor(Date.now() / 1000) + 3600;
  const token = jwt.sign({ sub: 'a', nbf: future }, 'test-secret', { algorithm: 'HS256', expiresIn: 7200 });
  assert.equal(verifyToken(token), null);
});

test('signToken menolak payload non-object dengan TypeError', () => {
  for (const p of [null, undefined, [], 's', 1, true]) {
    assert.throws(() => signToken(p), TypeError);
  }
});

test('signToken menolak ttlSeconds invalid dengan Error', () => {
  for (const ttlSeconds of [0, -1, true, '10', 1.5, NaN, Infinity]) {
    assert.throws(() => signToken({ sub: 'a' }, { ttlSeconds }), Error, String(ttlSeconds));
  }
});

test('signToken menerima ttlSeconds valid', () => {
  const token = signToken({ sub: 'a' }, { ttlSeconds: 60 });
  const payload = verifyToken(token);
  assert.equal(payload.exp - payload.iat, 60);
});
