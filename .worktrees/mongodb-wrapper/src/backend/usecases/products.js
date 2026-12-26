import { products, allocateProductId } from '../repositories/memory.js';

export function listProducts() {
  return [...products.values()];
}

export function getProduct(id) {
  return products.get(id) ?? null;
}

export function productExists(id) {
  return products.has(id);
}

export function createProduct(value) {
  const now = new Date().toISOString();
  const product = { id: allocateProductId(), ...value, createdAt: now, updatedAt: now };
  products.set(product.id, product);
  return product;
}

export function updateProduct(id, value) {
  const next = { ...products.get(id), ...value, updatedAt: new Date().toISOString() };
  products.set(id, next);
  return next;
}

export function deleteProduct(id) {
  products.delete(id);
}
