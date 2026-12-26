export const DEFAULT_GREETING = 'Hello';
export const DEFAULT_NAME = 'there';

const GREETINGS_BY_TIME_OF_DAY = new Map([
  ['morning', 'Good morning'],
  ['afternoon', 'Good afternoon'],
  ['evening', 'Good evening'],
]);

export function greetingTextFor(timeOfDay) {
  return GREETINGS_BY_TIME_OF_DAY.get(timeOfDay) ?? DEFAULT_GREETING;
}
