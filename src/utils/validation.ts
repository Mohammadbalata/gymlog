/** Convert Arabic-Indic / Persian digits and Arabic decimal separators to ASCII. */
export function normalizeDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, '.')
    .replace(/\s+/g, '');
}

export const MAX_WEIGHT = 2000;
export const MAX_REPS = 1000;
export const MAX_NAME_LENGTH = 80;

/** Weight in KG: non-negative, finite, decimals allowed. Returns null when invalid. */
export function parseWeight(input: string): number | null {
  const s = normalizeDigits(input);
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > MAX_WEIGHT) return null;
  return Math.round(n * 100) / 100;
}

/** Reps: positive integer. Returns null when invalid. */
export function parseReps(input: string): number | null {
  const s = normalizeDigits(input);
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isInteger(n) || n < 1 || n > MAX_REPS) return null;
  return n;
}

export function isValidWeight(n: unknown): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= MAX_WEIGHT;
}

export function isValidReps(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= MAX_REPS;
}

/** Trimmed, whitespace-collapsed exercise name, or null when empty. */
export function cleanExerciseName(input: string): string | null {
  const s = input.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
  return s.length > 0 ? s : null;
}

export function formatWeight(n: number): string {
  return String(Math.round(n * 100) / 100);
}
