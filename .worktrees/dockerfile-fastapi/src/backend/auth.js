import crypto from 'node:crypto';
import { users } from './repositories/memory.js';
import { signToken, verifyToken } from './jwt.js';

// scrypt hash "salt:derivedKey" — plaintext tidak pernah disimpan.
export const USERS = users;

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
  return signToken({ sub: username, iat: Math.floor(timestamp / 1000) });
}

export function validateToken(token) {
  const payload = verifyToken(token);
  if (!payload || typeof payload.sub !== 'string' || typeof payload.iat !== 'number') return null;
  if (payload.iat * 1000 > Date.now()) return null;
  const key = payload.sub.toLowerCase();
  return USERS.has(key) ? key : null;
}

function verifyPassword(password, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const actual = crypto.scryptSync(String(password), salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

