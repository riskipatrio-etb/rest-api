import crypto from 'node:crypto';
import { users } from './repositories/memory.js';

// scrypt hash "salt:derivedKey" — plaintext tidak pernah disimpan.
export const USERS = users;

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;
// ponytail: secret acak per proses; set AUTH_SECRET untuk token lintas-restart/deploy.
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function authenticate(username, password) {
  if (!username || !password) return false;
  const stored = USERS.get(String(username).toLowerCase());
  return stored !== undefined && verifyPassword(password, stored);
}

export function login(username, password) {
  return authenticate(username, password) ? generateToken(username) : false;
}

export function generateToken(username, timestamp = Date.now()) {
  const payload = `${username}:${timestamp}`;
  return `${payload}:${sign(payload)}`;
}

export function validateToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [username, timestampStr, sig, ...rest] = token.split(':');
  if (rest.length || !username || !hasValidShape(timestampStr, sig)) return null;
  if (!safeEqual(sig, sign(`${username}:${timestampStr}`))) return null;
  if (!isFresh(Number(timestampStr))) return null;
  const key = username.toLowerCase();
  return USERS.has(key) ? key : null;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function sign(payload) {
  return crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('hex');
}

function hasValidShape(timestampStr, sig) {
  return /^\d+$/.test(timestampStr || '') && /^[0-9a-f]{64}$/.test(sig || '');
}

function safeEqual(a, b) {
  return crypto.timingSafeEqual(Buffer.from(a, 'latin1'), Buffer.from(b, 'latin1'));
}

function isFresh(timestamp) {
  const now = Date.now();
  return timestamp <= now && now - timestamp <= TOKEN_TTL_MS;
}
