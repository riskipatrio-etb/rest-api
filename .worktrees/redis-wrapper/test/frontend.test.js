import test from 'node:test';
import assert from 'node:assert/strict';
import { renderGreetingCard } from '../src/frontend/render.js';

test('renderGreetingCard menampilkan nama tanpa timeOfDay', () => {
  assert.equal(renderGreetingCard('Riski'), '<div class="greeting-card"><h1>Hello, Riski!</h1></div>');
});

test('renderGreetingCard menampilkan sapaan dan badge sesuai waktu', () => {
  const cases = [
    ['morning', 'Budi Santoso', 'Good morning, Budi Santoso!', '☀️'],
    ['afternoon', 'Toko Sinar Jaya', 'Good afternoon, Toko Sinar Jaya!', '🌤️'],
    ['evening', 'Apotek Sehat Sentosa', 'Good evening, Apotek Sehat Sentosa!', '🌙'],
  ];
  for (const [timeOfDay, name, greeting, badge] of cases) {
    assert.equal(
      renderGreetingCard(name, timeOfDay),
      `<div class="greeting-card"><span class="greeting-badge" aria-hidden="true">${badge}</span><h1>${greeting}</h1></div>`,
    );
  }
});

test('renderGreetingCard memakai fallback untuk nilai kosong atau tidak dikenal', () => {
  for (const timeOfDay of [null, undefined, '', 'Morning', 'night', 'toString']) {
    const html = renderGreetingCard('Riski', timeOfDay);
    assert.equal(html, '<div class="greeting-card"><h1>Hello, Riski!</h1></div>');
    assert.doesNotMatch(html, /greeting-badge|☀️|🌤️|🌙/);
  }
});

test('renderGreetingCard meng-escape HTML/script pada nama', () => {
  const html = renderGreetingCard('<script>alert("xss")</script>', 'morning');
  assert.equal(
    html,
    '<div class="greeting-card"><span class="greeting-badge" aria-hidden="true">☀️</span><h1>Good morning, &lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;!</h1></div>',
  );
  assert.doesNotMatch(html, /<script>/);
});

test('renderGreetingCard aman untuk nama kosong/null/undefined', () => {
  assert.equal(renderGreetingCard(''), '<div class="greeting-card"><h1>Hello, !</h1></div>');
  assert.equal(renderGreetingCard(null), '<div class="greeting-card"><h1>Hello, !</h1></div>');
  assert.equal(renderGreetingCard(undefined), '<div class="greeting-card"><h1>Hello, !</h1></div>');
});

test('renderGreetingResult menampilkan greeting dan meng-escape HTML', async () => {
  const { renderGreetingResult } = await import('../src/frontend/graphqlClient.js');
  assert.equal(
    renderGreetingResult({ data: { greeting: 'Good morning, <b>Riski</b>!' } }),
    '<p class="greeting-result">Good morning, &lt;b&gt;Riski&lt;/b&gt;!</p>',
  );
  assert.equal(
    renderGreetingResult({ errors: [{ message: '<script>' }] }),
    '<p class="greeting-error" role="alert">&lt;script&gt;</p>',
  );
  assert.match(renderGreetingResult({}), /greeting-error/);
});

test('fetchGreeting memanggil POST /graphql dengan Bearer token (AC-5)', async () => {
  const { fetchGreeting } = await import('../src/frontend/graphqlClient.js');
  let captured;
  const fetchImpl = async (url, init) => {
    captured = { url, init };
    return { status: 200, json: async () => ({ data: { greeting: 'Good afternoon, Riski!' } }) };
  };
  const payload = await fetchGreeting({ token: 'tok', name: 'Riski', timeOfDay: 'afternoon' }, fetchImpl);
  assert.equal(captured.url, '/graphql');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.authorization, 'Bearer tok');
  const body = JSON.parse(captured.init.body);
  assert.deepEqual(body.variables, { name: 'Riski', timeOfDay: 'afternoon' });
  assert.match(body.query, /greeting\(name: \$name, timeOfDay: \$timeOfDay\)/);
  assert.deepEqual(payload, { data: { greeting: 'Good afternoon, Riski!' } });

  const unauth = await fetchGreeting({ token: 'x', name: 'A' }, async () => ({ status: 401 }));
  assert.match(unauth.errors[0].message, /401/);
});
