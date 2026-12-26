import { validateToken, authenticate } from '../auth.js';
import { roles } from '../repositories/memory.js';

export function requireBearer(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing bearer token' });
  }
  const username = validateToken(header.slice(7));
  if (!username) return res.status(401).json({ error: 'Invalid or expired token' });
  req.user = { username };
  return next();
}

export function isAdmin(username) {
  return roles.get(username) === 'admin';
}

export function requireAdmin(req, res, next) {
  if (!isAdmin(req.user.username)) {
    return res.status(403).json({ error: 'Admin role required' });
  }
  return next();
}

export function ensureAuthenticated(req, res, next) {
  const header = req.headers.authorization;
  if (!header) return res.status(401).json({ error: 'Missing authorization header' });
  if (header.startsWith('Bearer ')) return bearerAuth(req, res, next, header.slice(7));
  const parts = header.split(' ');
  if (parts.length !== 2 || parts[0] !== 'Basic') {
    return res.status(401).json({ error: 'Invalid authentication scheme' });
  }
  return basicAuth(req, res, next, parts[1]);
}

function bearerAuth(req, res, next, token) {
  const username = validateToken(token);
  if (!username) return res.status(401).json({ error: 'Invalid or expired token' });
  req.user = { username };
  return next();
}

function basicAuth(req, res, next, encoded) {
  const decoded = Buffer.from(encoded, 'base64').toString();
  const sep = decoded.indexOf(':');
  const username = sep === -1 ? '' : decoded.slice(0, sep);
  const password = sep === -1 ? '' : decoded.slice(sep + 1);
  if (!username || !password) return res.status(401).json({ error: 'Invalid credentials format' });
  if (!authenticate(username, password)) return res.status(401).json({ error: 'Invalid credentials' });
  req.user = { username };
  return next();
}
