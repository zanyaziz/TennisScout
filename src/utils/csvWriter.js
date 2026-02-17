import fs from "fs";
import { stringify } from "csv-stringify/sync";

/**
 * Writes the crawl results to a CSV file.
 * Flattens nested objects (recentMatches become columns match1_date, etc.)
 *
 * @param {object[]} results
 * @param {string} filePath
 */
export function writeResults(results, filePath) {
  const rows = results.map((r) => {
    const base = {
      name: r.name,
      location: r.location ?? "",
      gender: r.gender ?? "",
      ntrp_rating: r.ntrpRating ?? "",
      ntrp_rating_date: r.ntrpRatingDate ?? "",
      dynamic_rating: r.dynamicRating ?? "",
      dynamic_rating_date: r.dynamicRatingDate ?? "",
      error: r.error ?? "",
    };

    // Flatten last 3 matches into columns
    const matches = r.recentMatches ?? [];
    for (let i = 0; i < 3; i++) {
      const m = matches[i];
      const prefix = `match${i + 1}`;
      base[`${prefix}_date`] = m?.date ?? "";
      base[`${prefix}_type`] = m?.matchType ?? "";
      base[`${prefix}_opponents`] = Array.isArray(m?.opponents)
        ? m.opponents.join(" / ")
        : m?.opponents ?? "";
      base[`${prefix}_score`] = m?.score ?? "";
      base[`${prefix}_result`] = m?.result ?? "";
      base[`${prefix}_rating_after`] = m?.dynamicRatingAfter ?? "";
    }

    return base;
  });

  const csv = stringify(rows, { header: true });
  fs.writeFileSync(filePath, csv, "utf-8");
}
