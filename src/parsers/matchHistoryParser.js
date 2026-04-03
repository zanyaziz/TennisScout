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
 *   cells[1]  = League / Event
 *   cells[2]  = Team name
 *   cells[3]  = Match type (S1, D2, D1X, S1M, etc.)
 *   cells[4]  = Partner for doubles  OR  Opponent for singles  (format: "Name(rating)")
 *   cells[5]  = Opponents for doubles (two names concatenated)  OR  Result for singles
 *   cells[6]+ = Result, Score, Dynamic rating after
 */
function parseMatchRow(cells, $, row) {
  // Heuristic: first cell that looks like a date
  const dateCell = cells.find((c) => /^\d{1,2}\/\d{1,2}\/\d{4}$/.test(c));
  if (!dateCell) return null;

  const dateIdx = cells.indexOf(dateCell);

  // Match type: S1, D2, D1X, S1M, etc. — may also be spelled out as "Singles"/"Doubles"
  let matchTypeCell = cells.find((c) => /singles|doubles/i.test(c));
  let isDoubles = matchTypeCell ? /doubles/i.test(matchTypeCell) : false;

  if (!matchTypeCell) {
    const rawType = cells.find((c) => /^[SD]\d*[A-Za-z]*$/.test(c.trim()));
    if (rawType) {
      isDoubles = rawType.trim().toUpperCase().startsWith("D");
      matchTypeCell = isDoubles ? "Doubles" : "Singles";
    }
  }

  // Score: look for a cell matching "d-d" or "d-d d-d" patterns
  const scoreCell = cells.find((c) => /^\d+-\d+(\s+\d+-\d+)*$/.test(c));

  // Result: W or L
  const resultCell = cells.find((c) => /^\s*[WL]\s*$/.test(c));

  // Dynamic rating: decimal number like "3.0662"
  const ratingCell = cells.find((c) => /^\d\.\d{2,4}$/.test(c));

  // Partner and opponents differ by match type.
  // Partner/opponent names have the format "Name(rating)" — strip the rating suffix.
  let partner = null;
  let opponents = null;

  if (isDoubles) {
    const rawPartner = cells[dateIdx + 4] || null;
    if (rawPartner) {
      partner = rawPartner.replace(/\s*\([^)]*\)\s*$/, "").trim() || rawPartner;
    }
    opponents = cells[dateIdx + 5] || null;
  } else {
    opponents = cells[dateIdx + 4] || null;
  }

  return {
    date: dateCell,
    matchType: matchTypeCell || null,
    partner,
    opponents,
    score: scoreCell || null,
    result: resultCell ? resultCell.trim() : null,
    dynamicRatingAfter: ratingCell ? parseFloat(ratingCell) : null,
  };
}
