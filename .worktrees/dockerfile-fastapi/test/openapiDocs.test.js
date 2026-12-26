import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from '../src/backend/server.js';

const root = new URL('../', import.meta.url);
const spec = JSON.parse(await readFile(new URL('public/openapi.json', root), 'utf8'));
const html = await readFile(new URL('public/index.html', root), 'utf8');
const basicAuth = { Authorization: 'Basic ' + Buffer.from('admin:admin123').toString('base64') };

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

test('openapi.json valid OpenAPI 3.0.x', () => {
  assert.match(spec.openapi, /^3\.0\./);
  assert.equal(typeof spec.info?.title, 'string');
  assert.equal(typeof spec.info?.version, 'string');
});

test('spec sinkron dengan server: /api/login, /api/me, /graphql; tanpa /auth/login', () => {
  assert.ok(spec.paths['/api/login']?.post);
  assert.ok(spec.paths['/api/me']?.get);
  assert.ok(spec.paths['/graphql']?.post);
  assert.ok(spec.paths['/graphql']?.get);
  assert.equal(spec.paths['/auth/login'], undefined);
  assert.equal(spec.paths['/greeting'], undefined);
  assert.deepEqual(
    spec.paths['/api/login'].post.requestBody.content['application/json'].schema.required,
    ['username', 'password'],
  );
  assert.ok(spec.paths['/api/login'].post.responses['200']);
  assert.ok(spec.paths['/api/login'].post.responses['401']);
  assert.ok(spec.paths['/api/me'].get.responses['200']);
  assert.ok(spec.paths['/api/me'].get.responses['401']);
  assert.ok(spec.paths['/graphql'].post.responses['200']);
  assert.ok(spec.components.securitySchemes.basicAuth);
  assert.ok(spec.components.securitySchemes.bearerAuth);
});

test('setiap path+method di spec /api dan /graphql benar-benar dilayani server (bukan 404)', () =>
  withServer(async (base) => {
    const res = await fetch(base + '/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'admin123' }),
    });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).token.split('.').length, 3);

    const me = await fetch(base + '/api/me');
    assert.equal(me.status, 401);

    const gql = await fetch(base + '/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{ me { username } }' }),
    });
    assert.equal(gql.status, 401);

    const gqlUi = await fetch(base + '/graphql');
    assert.equal(gqlUi.status, 200);
  }));

test('server menyajikan halaman docs + openapi.json', () =>
  withServer(async (base) => {
    const index = await fetch(base + '/', { headers: basicAuth });
    assert.equal(index.status, 200);
    assert.match(index.headers.get('content-type'), /text\/html/);
    assert.match(await index.text(), /swagger-ui/);

    const docs = await fetch(base + '/public/index.html', { headers: basicAuth });
    assert.equal(docs.status, 200);

    const jsonRes = await fetch(base + '/openapi.json', { headers: basicAuth });
    assert.equal(jsonRes.status, 200);
    assert.match(jsonRes.headers.get('content-type'), /application\/json/);
    assert.equal((await jsonRes.json()).openapi, spec.openapi);
  }));

test('public/index.html memuat Swagger UI CDN dan ./openapi.json', () => {
  assert.match(html, /swagger-ui-dist@\d+\/swagger-ui-bundle\.js/);
  assert.match(html, /swagger-ui-dist@\d+\/swagger-ui\.css/);
  assert.match(html, /SwaggerUIBundle\(/);
  assert.match(html, /url:\s*['"]\.\/openapi\.json['"]/);
  assert.doesNotMatch(html, /openapiDocs\.js/);
});
