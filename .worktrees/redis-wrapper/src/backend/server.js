import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { attachResponseHelpers } from './http.js';
import { usersRoute } from './routes/users.js';
import { productsRoute } from './routes/products.js';
import { loginRoute, meRoute, graphqlRoute } from './routes/auth.js';
import { ensureAuthenticated } from './middleware/auth.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const staticFiles = {
  '/': ['public/index.html', 'text/html; charset=utf-8'],
  '/public/index.html': ['public/index.html', 'text/html; charset=utf-8'],
  '/openapi.json': ['public/openapi.json', 'application/json; charset=utf-8'],
  '/public/openapi.json': ['public/openapi.json', 'application/json; charset=utf-8'],
  '/graphql': ['public/graphql.html', 'text/html; charset=utf-8'],
  '/src/frontend/graphqlClient.js': ['src/frontend/graphqlClient.js', 'text/javascript; charset=utf-8'],
};

const PROTECTED_STATIC = new Set(['/', '/public/index.html', '/openapi.json', '/public/openapi.json']);

const routes = [
  ['/api/users', usersRoute],
  ['/api/products', productsRoute],
  ['/api/login', loginRoute],
  ['/api/me', meRoute],
  ['/graphql', graphqlRoute],
];

export function createServer() {
  return http.createServer(async (req, res) => {
    attachResponseHelpers(res);
    const { pathname } = new URL(req.url, 'http://localhost');
    if (req.method === 'GET' && PROTECTED_STATIC.has(pathname)) {
      res.setHeader('WWW-Authenticate', 'Basic realm="ZEUS"');
      return ensureAuthenticated(req, res, async () => {
        res.removeHeader('WWW-Authenticate');
        await serveStatic(req, res, pathname);
      });
    }
    if (await serveStatic(req, res, pathname)) return;
    for (const [prefix, handler] of routes) {
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return handler(req, res, pathname);
    }
    return res.status(404).json({ error: 'Not found' });
  });
}

async function serveStatic(req, res, pathname) {
  const entry = req.method === 'GET' && staticFiles[pathname];
  if (!entry) return false;
  const [file, contentType] = entry;
  res.setHeader('Content-Type', contentType);
  res.end(await readFile(root + file));
  return true;
}
