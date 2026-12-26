import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/backend/server.js';
import { generateToken } from '../src/backend/auth.js';

async function withServer(fn) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const admin = () => ({ authorization: `Bearer ${generateToken('admin')}` });
const req = (base, path, { method = 'GET', body, headers = admin() } = {}) =>
  fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

test('CRUD product: create -> list -> get -> patch -> put -> delete', () =>
  withServer(async (base) => {
    const created = await req(base, '/api/products', {
      method: 'POST',
      body: { name: 'Kopi', price: 15000 },
    });
    assert.equal(created.status, 201);
    const { product } = await created.json();
    assert.equal(product.name, 'Kopi');
    assert.equal(product.price, 15000);
    assert.equal(product.stock, 0);
    assert.ok(product.id);
    assert.ok(product.createdAt);
    assert.equal(product.createdAt, product.updatedAt);

    const list = await req(base, '/api/products');
    assert.equal(list.status, 200);
    const { products } = await list.json();
    assert.equal(products.length, 1);

    const detail = await req(base, `/api/products/${product.id}`);
    assert.equal(detail.status, 200);
    assert.deepEqual((await detail.json()).product, product);

    const patch = await req(base, `/api/products/${product.id}`, {
      method: 'PATCH',
      body: { stock: 5 },
    });
    assert.equal(patch.status, 200);
    assert.equal((await patch.json()).product.stock, 5);

    const put = await req(base, `/api/products/${product.id}`, {
      method: 'PUT',
      body: { name: 'Teh', price: 8000, stock: 2 },
    });
    assert.equal(put.status, 200);
    const updated = (await put.json()).product;
    assert.equal(updated.name, 'Teh');
    assert.equal(updated.id, product.id);

    const del = await req(base, `/api/products/${product.id}`, { method: 'DELETE' });
    assert.equal(del.status, 204);
    assert.equal((await req(base, `/api/products/${product.id}`)).status, 404);
  }));

test('semua endpoint /api/products wajib Bearer -> 401', () =>
  withServer(async (base) => {
    const calls = [
      ['GET', '/api/products'],
      ['POST', '/api/products'],
      ['GET', '/api/products/1'],
      ['PUT', '/api/products/1'],
      ['PATCH', '/api/products/1'],
      ['DELETE', '/api/products/1'],
    ];
    for (const [method, path] of calls) {
      assert.equal((await req(base, path, { method, headers: {} })).status, 401, `${method} ${path}`);
      const bogus = await req(base, path, { method, headers: { authorization: 'Bearer nope' } });
      assert.equal(bogus.status, 401, `${method} ${path} bogus`);
    }
  }));

test('validasi input invalid -> 400', () =>
  withServer(async (base) => {
    const bad = [
      {},
      { name: '', price: 1 },
      { name: 12, price: 1 },
      { name: 'A', price: '1' },
      { name: 'A', price: -1 },
      { name: 'A', price: 1, stock: 1.5 },
      { name: 'A', price: 1, stock: -1 },
    ];
    for (const body of bad) {
      const res = await req(base, '/api/products', { method: 'POST', body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal((await req(base, '/api/products', { method: 'POST', body: '{oops' })).status, 400);
    assert.equal((await req(base, '/api/products', { method: 'POST', body: '[]' })).status, 400);
  }));

test('not found 404 dan method tidak didukung 405', () =>
  withServer(async (base) => {
    for (const [method, path] of [
      ['GET', '/api/products/ghost'],
      ['PATCH', '/api/products/ghost'],
      ['PUT', '/api/products/ghost'],
      ['DELETE', '/api/products/ghost'],
    ]) {
      const body = method === 'GET' || method === 'DELETE' ? undefined : { name: 'A' };
      assert.equal((await req(base, path, { method, body })).status, 404, `${method} ${path}`);
    }
    assert.equal((await req(base, '/api/products/1/extra')).status, 404);
  }));

test('role user biasa: baca 200, tulis 403', () =>
  withServer(async (base) => {
    const created = await req(base, '/api/products', {
      method: 'POST',
      body: { name: 'Roti', price: 5000 },
    });
    const { product } = await created.json();
    await req(base, '/api/users', {
      method: 'POST',
      body: { username: 'nonadmin', password: 'secret1', role: 'user' },
    });
    const userHeaders = { authorization: `Bearer ${generateToken('nonadmin')}` };
    assert.equal((await req(base, '/api/products', { headers: userHeaders })).status, 200);
    assert.equal((await req(base, `/api/products/${product.id}`, { headers: userHeaders })).status, 200);
    for (const [method, path, body] of [
      ['POST', '/api/products', { name: 'X', price: 1 }],
      ['PUT', `/api/products/${product.id}`, { name: 'X', price: 1 }],
      ['PATCH', `/api/products/${product.id}`, { stock: 1 }],
      ['DELETE', `/api/products/${product.id}`],
    ]) {
      assert.equal((await req(base, path, { method, body, headers: userHeaders })).status, 403, `${method} ${path}`);
    }
    await req(base, `/api/products/${product.id}`, { method: 'DELETE' });
    await req(base, '/api/users/nonadmin', { method: 'DELETE' });
  }));
