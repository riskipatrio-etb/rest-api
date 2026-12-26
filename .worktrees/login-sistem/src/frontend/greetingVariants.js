const GREETING_VARIANTS = Object.freeze({
  morning: Object.freeze({ text: 'Good morning', badge: '☀️' }),
  afternoon: Object.freeze({ text: 'Good afternoon', badge: '🌤️' }),
  evening: Object.freeze({ text: 'Good evening', badge: '🌙' }),
});

export function getGreetingVariant(timeOfDay) {
  return Object.hasOwn(GREETING_VARIANTS, timeOfDay) ? GREETING_VARIANTS[timeOfDay] : null;
}
