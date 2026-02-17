/**
 * Flips a name between "First Last" and "Last First" formats.
 *
 * @param {string} name - The player's name
 * @returns {string} The name with word order reversed
 */
export function flipName(name) {
  if (!name) return name;

  // If it has a comma ("Last, First"), split on comma
  if (name.includes(",")) {
    const [last, first] = name.split(",").map((s) => s.trim());
    return `${first} ${last}`;
  }

  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;

  // Move the first token to the end (or last to front)
  const first = parts.shift();
  return `${parts.join(" ")} ${first}`;
}

/**
 * Formats a name for output display.
 * - "first-last" → "First Last"  (e.g. "Mak Abulhosn")
 * - "last-first" → "Last, First" (e.g. "Abulhosn, Mak")
 *
 * Input names are assumed to already be in "First Last" order.
 *
 * @param {string} name - The player's name in "First Last" order
 * @param {string} format - "first-last" or "last-first"
 * @returns {string}
 */
export function formatName(name, format) {
  if (!name || format === "first-last") return name;

  if (format === "last-first") {
    // If already in "Last, First" format, return as-is
    if (name.includes(",")) return name;

    const parts = name.trim().split(/\s+/);
    if (parts.length < 2) return name;

    const last = parts.pop();
    return `${last}, ${parts.join(" ")}`;
  }

  return name;
}
