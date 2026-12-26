import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/backend/server.js';
import { generateToken } from '../src/backend/auth.js';

async function withServer(fn) {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const postJson = (base, path, payload) =>
  fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });

test('POST /api/login kredensial valid -> 200 { token }', () =>
  withServer(async (base) => {
    const res = await postJson(base, '/api/login', { username: 'admin', password: 'admin123' });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.match(body.token, /^admin:\d+:[0-9a-f]{64}$/);
  }));

test('POST /api/login kredensial salah -> 401', () =>
  withServer(async (base) => {
    const res = await postJson(base, '/api/login', { username: 'admin', password: 'wrong' });
    assert.equal(res.status, 401);
    assert.deepEqual(await res.json(), { error: 'Invalid credentials' });
  }));

test('POST /api/login body kosong/JSON rusak -> 401/400', () =>
  withServer(async (base) => {
    const empty = await postJson(base, '/api/login', {});
    assert.equal(empty.status, 401);
    const broken = await postJson(base, '/api/login', '{oops');
    assert.equal(broken.status, 400);
  }));

test('GET /api/me tanpa header -> 401', () =>
  withServer(async (base) => {
    const res = await fetch(base + '/api/me');
    assert.equal(res.status, 401);
  }));

test('GET /api/me token valid -> 200 { user }', () =>
  withServer(async (base) => {
    const res = await fetch(base + '/api/me', {
      headers: { authorization: `Bearer ${generateToken('admin')}` },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { user: { username: 'admin' } });
  }));

test('GET /api/me token expired/invalid -> 401', () =>
  withServer(async (base) => {
    const valid = generateToken('admin');
    const [u, ts, sig] = valid.split(':');
    const forged = `${u}:${Number(ts) + 1}:${sig}`;
    const expired = generateToken('admin', Date.now() - 25 * 60 * 60 * 1000);
    for (const token of ['admin:1', 'nope', `ghost:${Date.now()}`, forged, expired]) {
      const res = await fetch(base + '/api/me', {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 401);
    }
  }));

test('GET /api/me Basic auth valid -> 200, salah -> 401', () =>
  withServer(async (base) => {
    const bad = await fetch(base + '/api/me', {
      headers: { authorization: 'Basic ' + Buffer.from('admin:wrong').toString('base64') },
    });
    assert.equal(bad.status, 401);
    const ok = await fetch(base + '/api/me', {
      headers: { authorization: 'Basic ' + Buffer.from('admin:admin123').toString('base64') },
    });
    assert.equal(ok.status, 200);
    assert.deepEqual(await ok.json(), { user: { username: 'admin' } });
  }));

test('GET /api/me token cacat/multibyte/future -> 401 (tidak crash)', () =>
  withServer(async (base) => {
    const valid = generateToken('admin');
    const [u, ts, sig] = valid.split(':');
    const tokens = [
      `${u}:${ts}:${sig.slice(0, 63)}\u00e9`,
      `${u}:${ts}:${sig}ff`,
      `${u}:12abc:${sig}`,
      generateToken('admin', Date.now() + 60 * 1000),
    ];
    for (const token of tokens) {
      const res = await fetch(base + '/api/me', {
        headers: { authorization: `Bearer ${token}` },
      });
      assert.equal(res.status, 401);
    }
  }));

test('POST /api/login password dengan titik dua tetap ditolak/valid sesuai hash', () =>
  withServer(async (base) => {
    const res = await postJson(base, '/api/login', { username: 'admin', password: 'a:b' });
    assert.equal(res.status, 401);
  }));

test('route tidak dikenal -> 404', () =>
  withServer(async (base) => {
    const res = await fetch(base + '/api/nope');
    assert.equal(res.status, 404);
  }));
