const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
const ROLES_ALLOWED = new Set(['admin', 'user']);

export function validateProduct(input, partial) {
  const out = {};
  for (const field of PRODUCT_FIELDS) {
    const result = field.validate(input[field.key], partial);
    if (result.error) return result;
    if (result.value !== undefined) out[field.key] = result.value;
  }
  return { value: out };
}

export function validateUserFields(input, { partial }) {
  const out = {};
  for (const field of USER_FIELDS) {
    const result = field.validate(input[field.key], partial);
    if (result.error) return result;
    if (result.value !== undefined) out[field.key] = result.value;
  }
  return { value: out };
}

function required(value, partial, error) {
  return value === undefined && !partial ? { error } : null;
}

const PRODUCT_FIELDS = [
  {
    key: 'name',
    validate(name, partial) {
      const missing = required(name, partial, 'Invalid name');
      if (missing) return missing;
      if (name === undefined) return {};
      if (typeof name !== 'string' || !name.trim()) return { error: 'Invalid name' };
      return { value: name.trim() };
    },
  },
  {
    key: 'price',
    validate(price, partial) {
      const missing = required(price, partial, 'Invalid price');
      if (missing) return missing;
      if (price === undefined) return {};
      if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
        return { error: 'Invalid price' };
      }
      return { value: price };
    },
  },
  {
    key: 'stock',
    validate(stock, partial) {
      if (stock === undefined) return partial ? {} : { value: 0 };
      if (!Number.isInteger(stock) || stock < 0) return { error: 'Invalid stock' };
      return { value: stock };
    },
  },
];

const USER_FIELDS = [
  {
    key: 'username',
    validate(username, partial) {
      const missing = required(username, partial, 'Invalid username');
      if (missing) return missing;
      if (username === undefined) return {};
      if (typeof username !== 'string' || !USERNAME_RE.test(username.toLowerCase())) {
        return { error: 'Invalid username' };
      }
      return { value: username.toLowerCase() };
    },
  },
  {
    key: 'password',
    validate(password, partial) {
      const missing = required(password, partial, 'Invalid password');
      if (missing) return missing;
      if (password === undefined) return {};
      if (typeof password !== 'string' || password.length < 6) {
        return { error: 'Invalid password' };
      }
      return { value: password };
    },
  },
  {
    key: 'role',
    validate(role) {
      if (role === undefined) return {};
      if (typeof role !== 'string' || !ROLES_ALLOWED.has(role)) return { error: 'Invalid role' };
      return { value: role };
    },
  },
];
