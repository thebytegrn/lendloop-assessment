import { assert } from "./auth";
export function cleanText(value: string, field: string, min: number, max: number) {
  const s = value.trim();
  assert(s.length >= min && s.length <= max, `${field} must contain ${min}–${max} characters.`);
  return s;
}
