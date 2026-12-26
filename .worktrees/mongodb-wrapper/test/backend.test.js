import test from 'node:test';
import assert from 'node:assert/strict';
import { formatGreeting } from '../src/backend/greeting.js';
import { greetingTextFor, DEFAULT_GREETING, DEFAULT_NAME } from '../src/backend/domain/greeting.js';

test('greetingTextFor memetakan waktu valid dan fallback', () => {
  assert.equal(greetingTextFor('morning'), 'Good morning');
  assert.equal(greetingTextFor('afternoon'), 'Good afternoon');
  assert.equal(greetingTextFor('evening'), 'Good evening');
  for (const timeOfDay of [null, undefined, '', 'Morning', 'night', 'toString']) {
    assert.equal(greetingTextFor(timeOfDay), DEFAULT_GREETING);
  }
});

test('formatGreeting default tetap kompatibel', () => {
  assert.equal(formatGreeting('Riski'), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', {}), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: null }), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: undefined }), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', null), 'Hello, Riski!');
});

test('formatGreeting menghasilkan sapaan per waktu', () => {
  assert.equal(formatGreeting('Riski', { timeOfDay: 'morning' }), 'Good morning, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: 'afternoon' }), 'Good afternoon, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: 'evening' }), 'Good evening, Riski!');
});

test('formatGreeting fallback untuk nilai tidak dikenal', () => {
  assert.equal(formatGreeting('Riski', { timeOfDay: 'Morning' }), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: 'night' }), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: 'toString' }), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', { timeOfDay: '' }), 'Hello, Riski!');
});

test('formatGreeting menormalkan nama kosong/tidak valid', () => {
  assert.equal(formatGreeting(), `Hello, ${DEFAULT_NAME}!`);
  assert.equal(formatGreeting(undefined), `Hello, ${DEFAULT_NAME}!`);
  assert.equal(formatGreeting(null), `Hello, ${DEFAULT_NAME}!`);
  assert.equal(formatGreeting(''), `Hello, ${DEFAULT_NAME}!`);
  assert.equal(formatGreeting('   '), `Hello, ${DEFAULT_NAME}!`);
  assert.equal(formatGreeting(0), 'Hello, 0!');
  assert.equal(formatGreeting(42), 'Hello, 42!');
});

test('formatGreeting mempertahankan konten nama berbahaya sebagai teks', () => {
  assert.equal(formatGreeting('<script>alert(1)</script>', { timeOfDay: 'morning' }), 'Good morning, <script>alert(1)</script>!');
});

test('formatGreeting memakai nickname dan fallback ke name', () => {
  assert.equal(formatGreeting('Riski', { timeOfDay: 'morning', nickname: 'Dwi' }), 'Good morning, Dwi!');
  assert.equal(formatGreeting('Riski', { nickname: '  ' }), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', { nickname: null }), 'Hello, Riski!');
});

test('formatGreeting aman untuk options bentuk tak terduga', () => {
  assert.equal(formatGreeting('Riski', []), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', 'morning'), 'Hello, Riski!');
  assert.equal(formatGreeting('Riski', 123), 'Hello, Riski!');
});
