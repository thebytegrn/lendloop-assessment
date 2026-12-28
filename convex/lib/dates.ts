import { assert } from "./auth";
export const utcDay = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 10);
export function validDay(s: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(s) &&
    !Number.isNaN(Date.parse(s + "T00:00:00Z")) &&
    utcDay(Date.parse(s + "T00:00:00Z")) === s
  );
}
export function validateRange(start: string, end: string, today = utcDay()) {
  assert(validDay(start) && validDay(end), "Choose valid dates.");
  assert(
    start >= today && end >= start,
    "Choose a future date range with the end on or after the start.",
  );
  assert(
    (Date.parse(end) - Date.parse(start)) / 86400000 <= 30,
    "A loan may span at most 31 calendar days.",
  );
}
export const overlaps = (a: string, b: string, c: string, d: string) => a <= d && c <= b;
