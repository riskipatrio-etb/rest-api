import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateProduct, validateUserFields } from '../src/backend/validation.js';
import { requireBearer, requireAdmin, isAdmin } from '../src/backend/middleware/auth.js';
import { generateToken } from '../src/backend/auth.js';
import { roles, products, publicUser } from '../src/backend/repositories/memory.js';
import { createUser, renameUser, deleteUser, userExists } from '../src/backend/usecases/users.js';
import { createProduct, updateProduct, deleteProduct, productExists } from '../src/backend/usecases/products.js';
import { createServer } from '../src/backend/server.js';

test('server.js tidak memuat store/validasi inline (AC-1)', async () => {
  const source = await readFile(new URL('../src/backend/server.js', import.meta.url), 'utf8');
  assert.equal(/\b(const|let)\s+(ROLES|PRODUCTS|USERS)\b/.test(source), false);
  assert.equal(/function\s+(validateProduct|validateUserFields|requireBearer|readJson)/.test(source), false);
  assert.equal(/JSON\.parse|scrypt|new Map\(/.test(source), false);
});

test('middleware/auth.js tidak lagi menyentuh USERS (QA minor)', async () => {
  const source = await readFile(new URL('../src/backend/middleware/auth.js', import.meta.url), 'utf8');
  assert.equal(/\bUSERS\b/.test(source), false);
});

test('validasi input: kasus sukses dan gagal (AC-2)', () => {
  assert.deepEqual(validateProduct({ name: ' A ', price: 1 }, false), { value: { name: 'A', price: 1, stock: 0 } });
  assert.equal(validateProduct({ name: 'A' }, false).error, 'Invalid price');
  assert.equal(validateProduct({ name: 'A', price: -1 }, false).error, 'Invalid price');
  assert.equal(validateProduct({ name: 'A', price: 1, stock: 1.5 }, false).error, 'Invalid stock');
  assert.deepEqual(validateUserFields({ username: 'Alice', password: 'secret1' }, { partial: false }), { value: { username: 'alice', password: 'secret1' } });
  assert.equal(validateUserFields({ username: 'a', password: 'secret1' }, { partial: false }).error, 'Invalid username');
  assert.equal(validateUserFields({ username: 'alice' }, { partial: false }).error, 'Invalid password');
  assert.equal(validateUserFields({ role: 'root' }, { partial: true }).error, 'Invalid role');
});

test('middleware auth/otorisasi: 401 tanpa/salah bearer, 403 non-admin (AC-3)', () => {
  const res = (() => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } }))();
  requireBearer({ headers: {} }, res, () => assert.fail('tidak boleh lanjut'));
  assert.equal(res.statusCode, 401);
  const res2 = (() => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } }))();
  requireBearer({ headers: { authorization: 'Bearer invalid' } }, res2, () => assert.fail('tidak boleh lanjut'));
  assert.equal(res2.statusCode, 401);
  const req = { headers: { authorization: `Bearer ${generateToken('admin')}` } };
  let called = false;
  requireBearer(req, null, () => { called = true; });
  assert.equal(called, true);
  assert.equal(req.user.username, 'admin');
  assert.equal(isAdmin('admin'), true);
  assert.equal(isAdmin('nobody'), false);
  const res3 = (() => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(b) { this.body = b; return this; } }))();
  requireAdmin({ user: { username: 'nobody' } }, res3, () => assert.fail('tidak boleh lanjut'));
  assert.equal(res3.statusCode, 403);
});

test('repository & use case: users/roles/products tetap berfungsi lintas modul (AC-4)', () => {
  createUser({ username: 'reftest', password: 'secret1', role: 'user' });
  assert.equal(userExists('reftest'), true);
  assert.deepEqual(publicUser('reftest'), { username: 'reftest', role: 'user' });
  renameUser('reftest', { role: 'admin' });
  assert.equal(roles.get('reftest'), 'admin');
  deleteUser('reftest');
  assert.equal(userExists('reftest'), false);
  const product = createProduct({ name: 'P', price: 2, stock: 1 });
  assert.equal(productExists(product.id), true);
  const updated = updateProduct(product.id, { stock: 5 });
  assert.equal(updated.stock, 5);
  deleteProduct(product.id);
  assert.equal(productExists(product.id), false);
  assert.equal(products.size, 0);
});

test('kontrak endpoint error tetap sama (AC-2)', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://localhost:${server.address().port}`;
  try {
    const bad = await fetch(base + '/api/login', { method: 'POST', body: '{' });
    assert.equal(bad.status, 400);
    assert.deepEqual(await bad.json(), { error: 'Invalid JSON' });
    const missing = await fetch(base + '/api/products');
    assert.equal(missing.status, 401);
    assert.deepEqual(await missing.json(), { error: 'Missing bearer token' });
    const notFound = await fetch(base + '/api/products/a/b');
    assert.equal(notFound.status, 404);
    assert.deepEqual(await notFound.json(), { error: 'Not found' });
  } finally {
    server.close();
  }
});
