import { getGreetingVariant } from './greetingVariants.js';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

function formatGreetingMessage(name, variant) {
  const prefix = variant ? variant.text : 'Hello';
  return `${prefix}, ${escapeHtml(name)}!`;
}

function renderBadge(variant) {
  if (!variant) return '';
  return `<span class="greeting-badge" aria-hidden="true">${variant.badge}</span>`;
}

export function renderGreetingCard(name, timeOfDay) {
  const variant = getGreetingVariant(timeOfDay);
  return `<div class="greeting-card">${renderBadge(variant)}<h1>${formatGreetingMessage(name, variant)}</h1></div>`;
}
