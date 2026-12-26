import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

export const DEFAULT_TTL_SECONDS = 86400;

// ponytail: secret acak per proses; set JWT_SECRET untuk token lintas-restart/deploy.
const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getConfig() {
  const rawSecret = process.env.JWT_SECRET;
  let secret;
  if (rawSecret === undefined) secret = FALLBACK_SECRET;
  else if (rawSecret.trim() === '') throw new Error('JWT_SECRET tidak boleh kosong');
  else secret = rawSecret;

  const algorithm = process.env.JWT_ALGORITHM ?? 'HS256';
  if (algorithm !== 'HS256') throw new Error(`JWT_ALGORITHM tidak didukung: ${algorithm}`);

  const rawTtl = process.env.JWT_TTL_SECONDS;
  let ttlSeconds = DEFAULT_TTL_SECONDS;
  if (rawTtl !== undefined) {
    if (typeof rawTtl !== 'string' || !/^\d+$/.test(rawTtl) || Number(rawTtl) <= 0) {
      throw new Error(`JWT_TTL_SECONDS tidak valid: ${rawTtl}`);
    }
    ttlSeconds = Number(rawTtl);
  }

  return { secret, algorithm, ttlSeconds };
}

function assertTtl(ttlSeconds) {
  if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) {
    throw new Error(`ttlSeconds tidak valid: ${ttlSeconds}`);
  }
}

export function signToken(payload, { ttlSeconds } = {}) {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new TypeError('payload harus object non-array');
  }
  const config = getConfig();
  if (ttlSeconds !== undefined) assertTtl(ttlSeconds);
  const ttl = ttlSeconds ?? config.ttlSeconds;
  return jwt.sign(payload, config.secret, { algorithm: config.algorithm, expiresIn: ttl });
}

export function verifyToken(token) {
  if (typeof token !== 'string' || token === '') return null;
  try {
    const { secret } = getConfig();
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'] });
    if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null;
    if (typeof payload.exp !== 'number') return null;
    return payload;
  } catch {
    return null;
  }
}
