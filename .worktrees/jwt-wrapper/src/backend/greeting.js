import { DEFAULT_NAME, greetingTextFor } from './domain/greeting.js';

function normalizeName(name, fallback = DEFAULT_NAME) {
  if (name == null) return fallback;
  const text = String(name).trim();
  return text || fallback;
}

export function formatGreeting(name, options = {}) {
  const safeName = normalizeName(name);
  const safeOptions = options && typeof options === 'object' ? options : {};
  const displayName = normalizeName(safeOptions.nickname, safeName);
  return `${greetingTextFor(safeOptions.timeOfDay)}, ${displayName}!`;
}
