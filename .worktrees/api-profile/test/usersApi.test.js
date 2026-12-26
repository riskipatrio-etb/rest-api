import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/backend/server.js';
import { generateToken, USERS } from '../src/backend/auth.js';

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

const bearer = () => ({ authorization: `Bearer ${generateToken('admin')}` });
const req = (base, path, { method = 'GET', body, headers = bearer() } = {}) =>
  fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

test('CRUD user: create -> list -> get -> patch -> put -> delete', () =>
  withServer(async (base) => {
    const created = await req(base, '/api/users', {
      method: 'POST',
      body: { username: 'alice', password: 'secret1', role: 'user' },
    });
    assert.equal(created.status, 201);
    const createdBody = await created.json();
    assert.deepEqual(createdBody, { user: { username: 'alice', role: 'user' } });
    assert.equal(JSON.stringify(createdBody).includes('secret1'), false);
    assert.equal(JSON.stringify([...USERS.values()]).includes('secret1'), false);
    assert.match(USERS.get('alice'), /^[0-9a-f]+:[0-9a-f]+$/);

    const list = await req(base, '/api/users');
    assert.equal(list.status, 200);
    const { users } = await list.json();
    assert.ok(users.some((u) => u.username === 'alice'));
    assert.ok(users.every((u) => !('password' in u)));

    const detail = await req(base, '/api/users/alice');
    assert.equal(detail.status, 200);
    assert.deepEqual(await detail.json(), { user: { username: 'alice', role: 'user' } });

    const patch = await req(base, '/api/users/alice', {
      method: 'PATCH',
      body: { role: 'admin' },
    });
    assert.equal(patch.status, 200);
    assert.deepEqual(await patch.json(), { user: { username: 'alice', role: 'admin' } });

    const put = await req(base, '/api/users/alice', {
      method: 'PUT',
      body: { username: 'alice2', password: 'secret2', role: 'user' },
    });
    assert.equal(put.status, 200);
    assert.deepEqual(await put.json(), { user: { username: 'alice2', role: 'user' } });
    assert.equal(USERS.has('alice'), false);
    assert.equal(USERS.has('alice2'), true);

    const del = await req(base, '/api/users/alice2', { method: 'DELETE' });
    assert.equal(del.status, 204);
    assert.equal(USERS.has('alice2'), false);
    assert.equal((await req(base, '/api/users/alice2')).status, 404);
  }));

test('semua endpoint /api/users wajib Bearer -> 401', () =>
  withServer(async (base) => {
    const calls = [
      ['GET', '/api/users'],
      ['POST', '/api/users'],
      ['GET', '/api/users/admin'],
      ['PUT', '/api/users/admin'],
      ['PATCH', '/api/users/admin'],
      ['DELETE', '/api/users/admin'],
    ];
    for (const [method, path] of calls) {
      const res = await req(base, path, { method, headers: {} });
      assert.equal(res.status, 401, `${method} ${path}`);
      const bogus = await req(base, path, { method, headers: { authorization: 'Bearer nope' } });
      assert.equal(bogus.status, 401, `${method} ${path} bogus`);
    }
  }));

test('validasi input invalid -> 400', () =>
  withServer(async (base) => {
    const bad = [
      {},
      { username: 'x', password: 'secret1' },
      { username: 'bad name', password: 'secret1' },
      { username: 'bob', password: '123' },
      { username: 'bob', password: 'secret1', role: 'root' },
      { username: 123, password: 'secret1' },
    ];
    for (const body of bad) {
      const res = await req(base, '/api/users', { method: 'POST', body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    const broken = await req(base, '/api/users', { method: 'POST', body: '{oops' });
    assert.equal(broken.status, 400);
    const arr = await req(base, '/api/users', { method: 'POST', body: '[]' });
    assert.equal(arr.status, 400);
  }));

test('duplikat 409, tidak ditemukan 404', () =>
  withServer(async (base) => {
    const dup = await req(base, '/api/users', {
      method: 'POST',
      body: { username: 'ADMIN', password: 'secret1' },
    });
    assert.equal(dup.status, 409);
    for (const [method, path] of [
      ['GET', '/api/users/ghost'],
      ['PATCH', '/api/users/ghost'],
      ['PUT', '/api/users/ghost'],
      ['DELETE', '/api/users/ghost'],
    ]) {
      const body = method === 'GET' || method === 'DELETE' ? undefined : { role: 'user' };
      const res = await req(base, path, { method, body });
      assert.equal(res.status, 404, `${method} ${path}`);
    }
  }));

test('login user baru hasil create berhasil dan password ter-hash', () =>
  withServer(async (base) => {
    await req(base, '/api/users', {
      method: 'POST',
      body: { username: 'carol', password: 'secret9' },
    });
    assert.equal(JSON.stringify([...USERS.values()]).includes('secret9'), false);
    const res = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'carol', password: 'secret9' }),
    });
    assert.equal(res.status, 200);
    await req(base, '/api/users/carol', { method: 'DELETE' });
  }));

test('role default user bila tidak dikirim', () =>
  withServer(async (base) => {
    const res = await req(base, '/api/users', {
      method: 'POST',
      body: { username: 'dave', password: 'secret1' },
    });
    assert.equal(res.status, 201);
    assert.deepEqual(await res.json(), { user: { username: 'dave', role: 'user' } });
    await req(base, '/api/users/dave', { method: 'DELETE' });
  }));

test('token user non-admin ditolak 403 di semua endpoint /api/users', () =>
  withServer(async (base) => {
    const admin = bearer();
    const created = await req(base, '/api/users', {
      method: 'POST',
      body: { username: 'eve', password: 'secret1', role: 'user' },
    });
    assert.equal(created.status, 201);
    const userHeaders = { authorization: `Bearer ${generateToken('eve')}` };
    const calls = [
      ['GET', '/api/users'],
      ['POST', '/api/users', { username: 'frank', password: 'secret1' }],
      ['GET', '/api/users/eve'],
      ['PUT', '/api/users/eve', { username: 'eve', password: 'secret2' }],
      ['PATCH', '/api/users/eve', { role: 'admin' }],
      ['DELETE', '/api/users/eve'],
    ];
    for (const [method, path, body] of calls) {
      const res = await req(base, path, { method, body, headers: userHeaders });
      assert.equal(res.status, 403, `${method} ${path}`);
    }
    assert.equal((await req(base, '/api/users/eve', { headers: admin })).status, 200);
    await req(base, '/api/users/eve', { method: 'DELETE', headers: admin });
  }));

test('spec openapi punya path user', async () => {
  const { readFile } = await import('node:fs/promises');
  const spec = JSON.parse(await readFile(new URL('../public/openapi.json', import.meta.url), 'utf8'));
  assert.ok(spec.paths['/api/users'].get);
  assert.ok(spec.paths['/api/users'].post);
  for (const m of ['get', 'put', 'patch', 'delete']) {
    assert.ok(spec.paths['/api/users/{username}'][m]);
  }
  assert.deepEqual(spec.paths['/api/users'].post.security, [{ bearerAuth: [] }]);
  assert.ok(spec.paths['/api/users'].get.responses['403']);
  assert.ok(spec.paths['/api/users/{username}'].delete.responses['403']);
});
