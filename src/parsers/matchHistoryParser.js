/**
 * Parses the TennisRecord match history page.
 * Returns an array of matches sorted most-recent first.
 *
 * Expected table columns (approximate):
 *   Date | Partner / Opponent | Score | Result | Dynamic Rating After
 *
 * @param {CheerioAPI} $ - Loaded cheerio document
 * @returns {Match[]}
 */
export function parseMatchHistory($) {
  const matches = [];

  $("table tr").each((rowIndex, row) => {
    if (rowIndex === 0) return; // skip header row

    const cells = [];
    $(row)
      .find("td")
      .each((_, td) => cells.push($(td).text().trim()));

    // Expect at least 4 cells to be a real data row
    if (cells.length < 4) return;

    // Column positions can vary; we attempt a flexible parse
    const match = parseMatchRow(cells, $, row);
    if (match) matches.push(match);
  });

  return matches;
}

/**
 * Attempts to extract a structured match object from a table row's cells.
 * TennisRecord's match history layout (based on inspection):
 *   cells[0]  = Date (e.g. "12/14/2024")
 *   cells[1]  = Event / Team name
 *   cells[2]  = Match Type (Singles / Doubles)
 *   cells[3]  = Partner (for doubles, else empty)
 *   cells[4]  = Opponent(s)
 *   cells[5]  = Score (e.g. "6-3 7-5")
 *   cells[6]  = W/L result
 *   cells[7]  = Dynamic rating after match
 */
function parseMatchRow(cells, $, row) {
  // Heuristic: first cell that looks like a date
  const dateCell = cells.find((c) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c));
  if (!dateCell) return null;

  const dateIdx = cells.indexOf(dateCell);

  // Extract opponents from anchor links in the row (more reliable than raw text)
  const opponentLinks = [];
  $(row)
    .find("a")
    .each((_, a) => {
      const href = $(a).attr("href") || "";
      if (href.includes("profile.aspx")) {
        opponentLinks.push($(a).text().trim());
      }
    });

  // Score: look for a cell matching "d-d" or "d-d d-d" patterns (anchored to avoid false matches)
  const scoreCell = cells.find((c) => /^\d+-\d+(\s+\d+-\d+)*$/.test(c));

  // Result: W or L
  const resultCell = cells.find((c) => /^\s*[WL]\s*$/.test(c));

  // Dynamic rating: look for a decimal number (any rating range)
  const ratingCell = cells.find((c) => /^\d\.\d{2,4}$/.test(c));

  // Match type: look for cells starting with S/D (or containing "Singles"/"Doubles")
  let matchTypeCell = cells.find((c) => /singles|doubles/i.test(c));
  if (!matchTypeCell) {
    // Try to find S or D pattern (e.g., "S", "D2", "D4", etc.)
    matchTypeCell = cells.find((c) => /^[SD]\d*$/i.test(c.trim()));
    // Normalize to "Singles" or "Doubles" for consistency
    if (matchTypeCell) {
      matchTypeCell = matchTypeCell.trim().toUpperCase().startsWith('S') 
        ? "Singles" 
        : "Doubles";
    }
  }

  return {
    date: dateCell,
    matchType: matchTypeCell || null,
    opponents: opponentLinks.length > 0 ? opponentLinks : cells[dateIdx + 4] || null,
    score: scoreCell || null,
    result: resultCell ? resultCell.trim() : null,
    dynamicRatingAfter: ratingCell ? parseFloat(ratingCell) : null,
  };
}
