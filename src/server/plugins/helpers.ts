// What several plugins share: reading a command's arguments safely, and turning readings into the values they report.

// ── Arguments ────────────────────────────────────────────────────────────────

export function text_arg(args: Record<string, unknown>, key: string): string {
  const value = args[key];
  if (typeof value !== "string" || value === "") throw new Error(`${key} is needed.`);
  return value;
}

// ── Readings ─────────────────────────────────────────────────────────────────

// Rates per second of counters that only grow, such as bytes received, worked out between readings of each key;
// null on the first reading and after a counter starts again.
export function rate_tracker() {
  const last = new Map<string, { value: number; at: number }>();
  return (key: string, value: number, now = Date.now()): number | null => {
    const before = last.get(key);
    last.set(key, { value, at: now });
    if (!before || now <= before.at || value < before.value) return null;
    return (value - before.value) / ((now - before.at) / 1000);
  };
}

// Bytes per second in whole kB, so a rate that hardly moves is the same value again.
export function in_kb(bytes: number | null): number | null {
  return bytes === null ? null : Math.round(bytes / 1000);
}

// A share as a whole percentage, or null of nothing.
export function percent(part: number, whole: number): number | null {
  return whole > 0 ? Math.round((part / whole) * 100) : null;
}

// Bytes in GiB with one decimal.
export function in_gib(bytes: number): number {
  return Math.round((bytes / 1024 ** 3) * 10) / 10;
}

// A list of names a user typed, split at commas and spaces.
export function names_in(text: unknown): string[] {
  return typeof text === "string" ? [...new Set(text.split(/[\s,]+/).filter(Boolean))] : [];
}
