/**
 * Returns a promise that resolves after `ms` milliseconds.
 * Used to add polite delays between requests.
 * @param {number} ms
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
