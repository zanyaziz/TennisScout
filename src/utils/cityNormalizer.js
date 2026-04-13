/**
 * Normalizes a city string for fuzzy comparison by stripping state codes and
 * punctuation. Handles all common formats:
 *   "Bellevue WA"   → "bellevue"
 *   "Bellevue, WA"  → "bellevue"
 *   "Bellevue"      → "bellevue"
 *   "BELLEVUE, WA"  → "bellevue"
 *   "Mercer Island WA" → "mercer island"
 *
 * @param {string} city
 * @returns {string}
 */
export function normalizeCity(city) {
  if (!city) return "";
  return city
    .trim()
    .replace(/,.*$/, "")             // strip ", WA" or ", Washington"
    .replace(/\s+[A-Za-z]{2}$/, "") // strip trailing 2-letter state code e.g. " WA"
    .toLowerCase()
    .trim();
}
