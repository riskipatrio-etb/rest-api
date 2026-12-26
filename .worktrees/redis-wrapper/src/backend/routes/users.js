import { requireBearer, requireAdmin } from '../middleware/auth.js';
import { readJson } from '../http.js';
import { validateUserFields } from '../validation.js';
import { listUsers, getUser, userExists, createUser, renameUser, deleteUser } from '../usecases/users.js';

export function usersRoute(req, res, pathname) {
  const rawName = pathname === '/api/users' ? undefined : pathname.slice('/api/users/'.length);
  if (rawName === '' || rawName?.includes('/')) return res.status(404).json({ error: 'Not found' });
  return requireBearer(req, res, () => requireAdmin(req, res, () => {
    const username = rawName?.toLowerCase();
    if (username && !userExists(username)) return res.status(404).json({ error: 'User not found' });
    return username ? handleItem(req, res, username) : handleCollection(req, res);
  }));
}

function handleCollection(req, res) {
  if (req.method === 'GET') return res.status(200).json({ users: listUsers() });
  if (req.method === 'POST') return handleCreate(req, res);
  return res.status(405).json({ error: 'Method not allowed' });
}

function handleItem(req, res, username) {
  if (req.method === 'GET') return res.status(200).json({ user: getUser(username) });
  if (req.method === 'PUT' || req.method === 'PATCH') return handleUpdate(req, res, username);
  if (req.method === 'DELETE') return handleDelete(res, username);
  return res.status(405).json({ error: 'Method not allowed' });
}

async function handleCreate(req, res) {
  const input = await readJson(req, res);
  if (!input) return;
  const { value, error } = validateUserFields(input, { partial: false });
  if (error) return res.status(400).json({ error });
  if (userExists(value.username)) return res.status(409).json({ error: 'User already exists' });
  return res.status(201).json({ user: createUser(value) });
}

async function handleUpdate(req, res, username) {
  const input = await readJson(req, res);
  if (!input) return;
  const { value, error } = validateUserFields(input, { partial: req.method === 'PATCH' });
  if (error) return res.status(400).json({ error });
  if (value.username && value.username !== username && userExists(value.username)) {
    return res.status(409).json({ error: 'User already exists' });
  }
  return res.status(200).json({ user: renameUser(username, value) });
}

function handleDelete(res, username) {
  deleteUser(username);
  res.statusCode = 204;
  return res.end();
}
