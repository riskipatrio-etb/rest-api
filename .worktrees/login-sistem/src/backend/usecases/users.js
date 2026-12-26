import { USERS, hashPassword } from '../auth.js';
import { roles, publicUser } from '../repositories/memory.js';

export function listUsers() {
  return [...USERS.keys()].map(publicUser);
}

export function getUser(username) {
  return USERS.has(username) ? publicUser(username) : null;
}

export function userExists(username) {
  return USERS.has(username);
}

export function createUser(value) {
  USERS.set(value.username, hashPassword(value.password));
  roles.set(value.username, value.role || 'user');
  return publicUser(value.username);
}

export function renameUser(username, value) {
  const nextName = value.username || username;
  const storedHash = value.password !== undefined ? hashPassword(value.password) : USERS.get(username);
  const nextRole = value.role !== undefined ? value.role : roles.get(username) || 'user';
  USERS.delete(username);
  roles.delete(username);
  USERS.set(nextName, storedHash);
  roles.set(nextName, nextRole);
  return publicUser(nextName);
}

export function deleteUser(username) {
  USERS.delete(username);
  roles.delete(username);
}
