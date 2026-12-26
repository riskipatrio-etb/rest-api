import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from '../src/backend/server.js';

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

const basic = (username, password) =>
  'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');

async function getToken(base) {
  const res = await fetch(base + '/api/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  });
  return (await res.json()).token;
}

test('GET / tanpa auth 401 + Basic realm ZEUS', () =>
  withServer(async (base) => {
    const res = await fetch(base + '/');
    assert.equal(res.status, 401);
    assert.match(res.headers.get('www-authenticate'), /^Basic realm="ZEUS"/);
    assert.deepEqual(await res.json(), { error: 'Missing authorization header' });
  }));

test('GET / dengan Basic valid 200 text/html', () =>
  withServer(async (base) => {
    const res = await fetch(base + '/', { headers: { Authorization: basic('admin', 'admin123') } });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
  }));

test('GET / dengan Bearer valid 200, Basic salah 401', () =>
  withServer(async (base) => {
    const token = await getToken(base);
    const bearer = await fetch(base + '/', { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(bearer.status, 200);

    const wrong = await fetch(base + '/', { headers: { Authorization: basic('admin', 'salah') } });
    assert.equal(wrong.status, 401);
  }));

test('GET /openapi.json tanpa auth 401, Basic valid 200 JSON', () =>
  withServer(async (base) => {
    const noAuth = await fetch(base + '/openapi.json');
    assert.equal(noAuth.status, 401);

    const ok = await fetch(base + '/openapi.json', {
      headers: { Authorization: basic('admin', 'admin123') },
    });
    assert.equal(ok.status, 200);
    assert.match(ok.headers.get('content-type'), /application\/json/);
  }));

test('GET /public/index.html dan /public/openapi.json dilindungi', () =>
  withServer(async (base) => {
    assert.equal((await fetch(base + '/public/index.html')).status, 401);
    assert.equal((await fetch(base + '/public/openapi.json')).status, 401);
  }));
