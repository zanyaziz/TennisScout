import fs from "fs";
import { stringify } from "csv-stringify/sync";

/**
 * Aggregates doubles partners across all matches for a player.
 * Returns a string like "Simon Zhang: 3;\nAmber Shi: 2;"
 */
function buildDoublesPartners(matches) {
  const counts = {};
  for (const m of matches) {
    if (m?.partner) {
      counts[m.partner] = (counts[m.partner] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([name, count]) => `${name}: ${count}`)
    .join(";\n");
}

/**
 * Writes the crawl results to a CSV file.
 * Flattens nested objects (recentMatches become columns match1_date, etc.)
 *
 * @param {object[]} results
 * @param {string} filePath
 */
export function writeResults(results, filePath) {
  const rows = results.map((r) => {
    // Build match results summary from ALL matches (most recent on left)
    const matches = r.recentMatches ?? [];
    const matchResultsSummary = matches
      .map((m) => (m?.result === "W" ? "W" : m?.result === "L" ? "L" : ""))
      .join("");

    // Count singles and doubles games
    const singlesCount = matches.filter(
      (m) => m?.matchType && /singles/i.test(m.matchType)
    ).length;
    const doublesCount = matches.filter(
      (m) => m?.matchType && /doubles/i.test(m.matchType)
    ).length;

    // Create combined games column
    const gamesPlayed = `${singlesCount} singles, ${doublesCount} doubles`;

    // Create year-specific match results
    const getYearResults = (year) => {
      return matches
        .filter((m) => m?.date && m.date.endsWith(`/${year}`))
        .sort((a, b) => {
          // Sort by date descending (most recent first)
          const dateA = new Date(a.date);
          const dateB = new Date(b.date);
          return dateB - dateA;
        })
        .map((m) => (m?.result === "W" ? "W" : m?.result === "L" ? "L" : ""))
        .join("");
    };

    const matchResults2026 = getYearResults("2026");
    const matchResults2025 = getYearResults("2025");
    const matchResults2024 = getYearResults("2024");

    const base = {
      name: r.name,
      location: r.location ?? "",
      gender: r.gender ?? "",
      games_summary: gamesPlayed,
      ntrp_rating: r.ntrpRating ?? "",
      ntrp_rating_date: r.ntrpRatingDate ?? "",
      dynamic_rating: r.dynamicRating ?? "",
      dynamic_rating_date: r.dynamicRatingDate ?? "",
      utr_singles: r.utrSingles ?? "",
      utr_singles_status: r.utrSinglesStatus ?? "",
      utr_doubles: r.utrDoubles ?? "",
      utr_doubles_status: r.utrDoublesStatus ?? "",
      doubles_partners: buildDoublesPartners(matches),
      match_results: matchResultsSummary,
      match_results_2026: matchResults2026,
      match_results_2025: matchResults2025,
      match_results_2024: matchResults2024,
      games_played: gamesPlayed,
      error: r.error ?? "",
    };

    // Flatten last 3 matches into detailed columns (for quick reference)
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
