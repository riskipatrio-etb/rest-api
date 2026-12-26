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

const gql = (base, payload, token = generateToken('admin')) =>
  fetch(base + '/graphql', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  });

test('POST /graphql query me + greeting -> data valid', () =>
  withServer(async (base) => {
    const res = await gql(base, {
      query: `query ($name: String, $timeOfDay: String, $nickname: String) {
        me { username }
        greeting(name: $name, timeOfDay: $timeOfDay, nickname: $nickname)
      }`,
      variables: { name: 'Riski', timeOfDay: 'morning', nickname: 'Dwi' },
      operationName: null,
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body, {
      data: { me: { username: 'admin' }, greeting: 'Good morning, Dwi!' },
    });
  }));

test('POST /graphql greeting tanpa argumen -> fallback default', () =>
  withServer(async (base) => {
    const res = await gql(base, { query: '{ greeting }' });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { data: { greeting: 'Hello, there!' } });
  }));

test('POST /graphql tanpa token / token invalid -> 401', () =>
  withServer(async (base) => {
    const query = { query: '{ me { username } }' };
    assert.equal((await gql(base, query, null)).status, 401);
    assert.equal((await gql(base, query, 'admin:1:bad')).status, 401);
  }));

test('POST /graphql terautentikasi tapi query invalid -> error GraphQL', () =>
  withServer(async (base) => {
    for (const query of ['{ nope }', '{ me { username', 'mutation { x }']) {
      const res = await gql(base, { query });
      assert.equal(res.status, 200);
      const body = await res.json();
      assert.ok(Array.isArray(body.errors) && body.errors.length > 0);
    }
  }));

test('POST /graphql body query kosong/bukan string -> 400, JSON rusak -> 400', () =>
  withServer(async (base) => {
    for (const payload of [{}, { query: '' }, { query: 42 }]) {
      const res = await gql(base, payload);
      assert.equal(res.status, 400);
      assert.ok(Array.isArray((await res.json()).errors));
    }
    assert.equal((await gql(base, '{oops')).status, 400);
  }));

test('POST /graphql regression: REST login + /api/me tetap jalan', () =>
  withServer(async (base) => {
    const login = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' }),
    });
    assert.equal(login.status, 200);
    const { token } = await login.json();
    const me = await fetch(base + '/api/me', { headers: { authorization: `Bearer ${token}` } });
    assert.equal(me.status, 200);
    assert.deepEqual(await me.json(), { user: { username: 'admin' } });
    const g = await gql(base, { query: '{ me { username } }' }, token);
    assert.deepEqual(await g.json(), { data: { me: { username: 'admin' } } });
  }));

test('GET /graphql menyajikan UI dan client JS (AC-5)', () =>
  withServer(async (base) => {
    const page = await fetch(base + '/graphql');
    assert.equal(page.status, 200);
    assert.match(page.headers.get('content-type'), /text\/html/);
    const html = await page.text();
    assert.match(html, /<form id="greeting-form">/);
    assert.match(html, /graphqlClient\.js/);

    const client = await fetch(base + '/src/frontend/graphqlClient.js');
    assert.equal(client.status, 200);
    assert.match(client.headers.get('content-type'), /javascript/);
    assert.match(await client.text(), /export async function fetchGreeting/);
  }));

test('mutation updateGreeting mengubah greeting untuk user terautentikasi (AC-1)', () =>
  withServer(async (base) => {
    const res = await gql(base, {
      query: `mutation {
        updateGreeting(name: "Riski", timeOfDay: "evening", nickname: "Dwi")
      }`,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { data: { updateGreeting: 'Good evening, Dwi!' } });

    const followUp = await gql(base, { query: '{ greeting }' });
    assert.deepEqual(await followUp.json(), { data: { greeting: 'Good evening, Dwi!' } });

    // argumen eksplisit tetap menang atas preferensi tersimpan
    const override = await gql(base, { query: '{ greeting(name: "Budi", timeOfDay: "morning", nickname: "Budi") }' });
    assert.deepEqual(await override.json(), { data: { greeting: 'Good morning, Budi!' } });
  }));

test('mutation updateGreeting tanpa auth -> 401 (AC-2)', () =>
  withServer(async (base) => {
    const res = await gql(base, { query: 'mutation { updateGreeting(name: "X") }' }, null);
    assert.equal(res.status, 401);
  }));

test('query terlalu dalam / field berlebih -> error GraphQL (AC-3)', () =>
  withServer(async (base) => {
    const deep = `{ ${Array.from({ length: 7 }, (_, i) => `f${i} {`).join(' ')} x ${'}'.repeat(7)} }`;
    const res = await gql(base, { query: deep });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.match(body.errors?.[0]?.message ?? '', /too complex/);

    const okDepth = `{ ${Array.from({ length: 3 }, (_, i) => `f${i} {`).join(' ')} x ${'}'.repeat(3)} }`;
    const shallow = await gql(base, { query: okDepth });
    assert.doesNotMatch((await shallow.json()).errors?.[0]?.message ?? '', /too complex/);

    const wide = `{ ${Array.from({ length: 60 }, (_, i) => `f${i}`).join(' ')} }`;
    const wideRes = await gql(base, { query: wide });
    assert.match((await wideRes.json()).errors?.[0]?.message ?? '', /too complex/);
  }));
