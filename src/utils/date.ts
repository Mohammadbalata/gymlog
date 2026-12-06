const pad = (n: number) => String(n).padStart(2, '0');

/** Today's local date as `YYYY-MM-DD` (not UTC – a 1am workout belongs to today). */
export function todayKey(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
}

// Arabic text with Latin digits, so dates match the numbers typed into inputs.
const longFmt = new Intl.DateTimeFormat('ar-u-nu-latn', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
const shortFmt = new Intl.DateTimeFormat('ar-u-nu-latn', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

export function formatDateLong(key: string): string {
  return longFmt.format(parseKey(key));
}

export function formatDateShort(key: string): string {
  const today = todayKey();
  if (key === today) return 'اليوم';
  const y = new Date();
  y.setDate(y.getDate() - 1);
  if (key === todayKey(y)) return 'أمس';
  const d = parseKey(key);
  const s = shortFmt.format(d);
  return d.getFullYear() === new Date().getFullYear() ? s : `${s} ${d.getFullYear()}`;
}

export function formatTimestamp(ms: number): string {
  return new Intl.DateTimeFormat('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' }).format(ms);
}
