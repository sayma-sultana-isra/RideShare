/** Escape user input before using it inside a MongoDB $regex / RegExp. */
export function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Parse a positive integer query param with bounds. */
export function parseIntParam(
  value: string | null,
  fallback: number,
  min = 1,
  max = 100,
): number {
  const n = parseInt(value || "", 10);
  if (Number.isNaN(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}
