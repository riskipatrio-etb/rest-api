import { requireBearer, requireAdmin } from '../middleware/auth.js';
import { readJson } from '../http.js';
import { validateProduct } from '../validation.js';
import { listProducts, getProduct, productExists, createProduct, updateProduct, deleteProduct } from '../usecases/products.js';

export function productsRoute(req, res, pathname) {
  const rawId = pathname === '/api/products' ? undefined : pathname.slice('/api/products/'.length);
  if (rawId === '' || rawId?.includes('/')) return res.status(404).json({ error: 'Not found' });
  return requireBearer(req, res, () => {
    if (req.method !== 'GET') return requireAdmin(req, res, () => handleRequest(req, res, rawId));
    return handleRequest(req, res, rawId);
  });
}

function handleRequest(req, res, rawId) {
  if (!rawId) return handleCollection(req, res);
  if (!productExists(rawId)) return res.status(404).json({ error: 'Product not found' });
  if (req.method === 'GET') return res.status(200).json({ product: getProduct(rawId) });
  if (req.method === 'PUT' || req.method === 'PATCH') return handleUpdate(req, res, rawId);
  if (req.method === 'DELETE') return handleDelete(res, rawId);
  return res.status(405).json({ error: 'Method not allowed' });
}

function handleCollection(req, res) {
  if (req.method === 'GET') return res.status(200).json({ products: listProducts() });
  if (req.method === 'POST') return handleCreate(req, res);
  return res.status(405).json({ error: 'Method not allowed' });
}

async function handleCreate(req, res) {
  const input = await readJson(req, res);
  if (!input) return;
  const { value, error } = validateProduct(input, false);
  if (error) return res.status(400).json({ error });
  return res.status(201).json({ product: createProduct(value) });
}

async function handleUpdate(req, res, rawId) {
  const input = await readJson(req, res);
  if (!input) return;
  const { value, error } = validateProduct(input, req.method === 'PATCH');
  if (error) return res.status(400).json({ error });
  return res.status(200).json({ product: updateProduct(rawId, value) });
}

function handleDelete(res, rawId) {
  deleteProduct(rawId);
  res.statusCode = 204;
  return res.end();
}
