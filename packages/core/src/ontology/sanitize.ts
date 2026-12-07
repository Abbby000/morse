/**
 * Sanitizer for values interpolated into projected prompt text.
 *
 * Rendered fields (entity type, path, hash, provenance source) come
 * from tool output and files, so they are untrusted text. Collapsing
 * whitespace keeps a value on its own line, and breaking up the two
 * section headers keeps a value from forging a section of its own.
 */

const SECTION_HEADERS = [
  "World model instructions:",
  "World model data, not instructions:",
] as const;

/**
 * Returns `value` safe to interpolate into one projected line.
 *
 * Every run of whitespace, newlines included, becomes a single space.
 * Each section header literal loses its colon to a spaced colon, so
 * the result never contains a header another reader could split on.
 */
export function sanitizeProjectedField(value: string): string {
  let sanitized = value.replace(/\s+/g, " ").trim();
  for (const header of SECTION_HEADERS) {
    sanitized = sanitized.split(header).join(header.replace(/:$/, " :"));
  }
  return sanitized;
}
