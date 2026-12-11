/**
 * Escapes a user-supplied string for safe use inside a RegExp.
 *
 * Search filters are turned into case-insensitive regexes. Without escaping,
 * a search for "c++" or "a|b" would either throw or quietly match far more
 * than the user asked for, and a pathological pattern could pin the CPU.
 *
 * @param {string} value
 * @returns {string}
 */
export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a Mongo date filter from an optional range, omitting it entirely
 * when neither bound is set so the query can still use a plain index scan.
 *
 * @param {Date} [from]
 * @param {Date} [to]
 * @returns {{ $gte?: Date, $lte?: Date } | undefined}
 */
export function dateFilter(from, to) {
  if (!from && !to) return undefined;
  return {
    ...(from ? { $gte: from } : {}),
    ...(to ? { $lte: to } : {}),
  };
}
