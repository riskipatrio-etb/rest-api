const ADMIN_HASH =
  '7ac9f5261264c71a1052736efb8a37d4:5d2428319706bd53a09ece7c2fd7edec87cf52a14924d189ea03274e9bc12e94e1f8bc48bf440c528c1c06ed7767420e043c81b06d9e7f10d17f8a2e719b2274';

// ponytail: store in-memory per proses; ganti ke DB saat butuh persistensi.
export const users = new Map([['admin', ADMIN_HASH]]);
export const roles = new Map([['admin', 'admin']]);
export const products = new Map();
export const greetingPreferences = new Map();

let nextProductId = 1;

export function allocateProductId() {
  return String(nextProductId++);
}

export function publicUser(username) {
  return { username, role: roles.get(username) || 'user' };
}
