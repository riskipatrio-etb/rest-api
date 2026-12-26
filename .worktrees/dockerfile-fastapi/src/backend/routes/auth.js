import { login } from '../auth.js';
import { ensureAuthenticated } from '../middleware/auth.js';
import { readJson } from '../http.js';
import { executeGraphQL } from '../graphql.js';

export async function loginRoute(req, res) {
  if (req.method !== 'POST') return res.status(404).json({ error: 'Not found' });
  const creds = await readJson(req, res);
  if (!creds) return;
  const token = login(creds.username, creds.password);
  if (!token) return res.status(401).json({ error: 'Invalid credentials' });
  return res.status(200).json({ token });
}

export function meRoute(req, res) {
  if (req.method !== 'GET') return res.status(404).json({ error: 'Not found' });
  return ensureAuthenticated(req, res, () => res.status(200).json({ user: req.user }));
}

export async function graphqlRoute(req, res) {
  if (req.method !== 'POST') return res.status(404).json({ error: 'Not found' });
  return ensureAuthenticated(req, res, async () => {
    const payload = await readJson(req, res);
    if (!payload) return;
    const result = await executeGraphQL({ ...payload, user: req.user });
    return res.status(result.status).json(result.body);
  });
}
