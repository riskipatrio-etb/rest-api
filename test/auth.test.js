import test from 'node:test';
import assert from 'node:assert/strict';
import {
  USERS,
  authenticate,
  generateToken,
  validateToken,
  login,
} from '../src/backend/auth.js';
import { ensureAuthenticated } from '../src/backend/middleware/auth.js';

function mockRes() {
  const res = {
    statusCode: null,
    body: null,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

function basicHeader(username, password) {
  return 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
}

test('authenticate menerima kredensial valid', () => {
  assert.equal(authenticate('admin', 'admin123'), true);
  assert.equal(authenticate('ADMIN', 'admin123'), true);
});

test('authenticate menolak kredensial tidak valid/kosong', () => {
  assert.equal(authenticate('admin', 'wrong'), false);
  assert.equal(authenticate('unknown', 'admin123'), false);
  assert.equal(authenticate('', 'admin123'), false);
  assert.equal(authenticate('admin', ''), false);
  assert.equal(authenticate(), false);
  assert.equal(authenticate(null, null), false);
  assert.equal(authenticate('toString', 'toString'), false);
});

test('generateToken menghasilkan JWT HS256 3 segmen', () => {
  const token = generateToken('admin');
  const parts = token.split('.');
  assert.equal(parts.length, 3);
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  assert.equal(header.alg, 'HS256');
  assert.equal(payload.sub, 'admin');
  assert.ok(Number.isInteger(payload.iat));
});

test('validateToken menolak token palsu/dimanipulasi dan kedaluwarsa', () => {
  const token = generateToken('admin');
  const [h, p, sig] = token.split('.');
  const payload = JSON.parse(Buffer.from(p, 'base64url').toString());
  const forged = Buffer.from(JSON.stringify({ ...payload, sub: 'root' })).toString('base64url');
  assert.equal(validateToken(`${h}.${forged}.${sig}`), null); // payload diubah
  const badSig = sig.slice(0, -1) + (sig.endsWith('A') ? 'B' : 'A');
  assert.equal(validateToken(`${h}.${p}.${badSig}`), null); // signature salah
  assert.equal(validateToken(`admin:${Date.now()}`), null); // format lama
  const expired = generateToken('admin', Date.now() - 25 * 60 * 60 * 1000);
  assert.equal(validateToken(expired), null);
});

test('validateToken mengembalikan username untuk token valid', () => {
  const token = generateToken('admin');
  assert.equal(validateToken(token), 'admin');
});

test('validateToken menolak token tidak valid/kedaluwarsa', () => {
  assert.equal(validateToken(null), null);
  assert.equal(validateToken(undefined), null);
  assert.equal(validateToken(''), null);
  assert.equal(validateToken('no-colon'), null);
  assert.equal(validateToken('admin:notanumber'), null);
  assert.equal(validateToken('admin:1'), null); // expired
  assert.equal(validateToken(generateToken('ghost')), null); // user tidak ada
  assert.equal(validateToken(123), null);
  assert.equal(validateToken({}), null);
});

test('validateToken menolak token cacat tanpa crash', () => {
  const valid = generateToken('admin');
  const malformed = [
    'a.b',
    'a.b.c.d',
    '..',
    'e30.e30.e30',
    `${valid}.x`,
    'not-a-token',
    'a.b.ñ',
  ];
  for (const t of malformed) {
    assert.doesNotThrow(() => validateToken(t));
    assert.equal(validateToken(t), null, t);
  }
});

test('validateToken menolak token dengan timestamp masa depan', () => {
  const future = generateToken('admin', Date.now() + 60 * 1000);
  assert.equal(validateToken(future), null);
});

test('validateToken mengembalikan username ternormalisasi lowercase', () => {
  const token = generateToken('ADMIN');
  assert.equal(validateToken(token), 'admin');
});

test('login mengembalikan token untuk kredensial valid dan false untuk tidak valid', () => {
  const token = login('admin', 'admin123');
  assert.equal(typeof token, 'string');
  assert.equal(token.split('.').length, 3);
  assert.equal(validateToken(token), 'admin');
  assert.equal(login('admin', 'wrong'), false);
  assert.equal(login('unknown', 'admin123'), false);
  assert.equal(login(), false);
});

test('ensureAuthenticated meloloskan Basic auth valid', () => {
  const req = { headers: { authorization: basicHeader('admin', 'admin123') } };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.user.username, 'admin');
  assert.equal(res.statusCode, null);
});

test('ensureAuthenticated menolak Basic auth salah', () => {
  const req = { headers: { authorization: basicHeader('admin', 'wrong') } };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, 'Invalid credentials');
});

test('ensureAuthenticated menolak header hilang', () => {
  const req = { headers: {} };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, 'Missing authorization header');
});

test('ensureAuthenticated menolak scheme tidak dikenal', () => {
  const req = { headers: { authorization: 'Digest abc' } };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, 'Invalid authentication scheme');
});

test('ensureAuthenticated menolak Basic auth tanpa password', () => {
  const req = { headers: { authorization: 'Basic ' + Buffer.from('admin').toString('base64') } };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, 'Invalid credentials format');
});

test('ensureAuthenticated meloloskan Bearer token valid', () => {
  const token = generateToken('admin');
  const req = { headers: { authorization: `Bearer ${token}` } };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.user.username, 'admin');
  assert.equal(res.statusCode, null);
});

test('ensureAuthenticated menolak Bearer token tidak valid/kedaluwarsa', () => {
  const req = { headers: { authorization: 'Bearer admin:1' } };
  const res = mockRes();
  let called = false;
  ensureAuthenticated(req, res, () => { called = true; });
  assert.equal(called, false);
  assert.equal(res.statusCode, 401);
  assert.equal(res.body.error, 'Invalid or expired token');
});

test('USERS menyimpan hash, bukan plaintext', () => {
  const stored = USERS.get('admin');
  assert.ok(stored && stored !== 'admin123');
  assert.match(stored, /^[0-9a-f]+:[0-9a-f]+$/);
  assert.equal(USERS.has('toString'), false);
});
