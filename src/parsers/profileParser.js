/**
 * Parses the TennisRecord player profile page.
 * Extracts: name, location, gender, NTRP rating, dynamic rating, dynamic rating date.
 *
 * The site uses plain HTML tables — no JS rendering needed.
 *
 * @param {CheerioAPI} $ - Loaded cheerio document
 * @param {string} queryName - The name used in the URL query (fallback)
 * @returns {ProfileData}
 */
export function parseProfilePage($, queryName) {
  const result = {
    name: queryName,
    location: null,
    gender: null,
    ntrpRating: null,
    ntrpRatingDate: null,
    dynamicRating: null,
    dynamicRatingDate: null,
    projectedYearEndRating: null,
    playingAreas: [],
    seasonStats: [],
  };

  // ── Player header: "Mak Abulhosn (Mercer Island, WA)  Male | 3.5 C 12/31/2024"
  // It's inside an anchor tag in the first data table
  const headerText = $('a[href*="profile.aspx?playername"]').first().parent().text().trim();

  // Extract location from parentheses
  const locationMatch = headerText.match(/\(([^)]+)\)/);
  if (locationMatch) result.location = locationMatch[1].trim();

  // Extract gender
  if (/Male/i.test(headerText)) result.gender = "Male";
  else if (/Female/i.test(headerText)) result.gender = "Female";

  // Extract NTRP rating (e.g. "3.5 C 12/31/2024" or from separate td "3.5 C12/31/2025")
  let ntrpMatch = headerText.match(/\|\s*([\d.]+)\s+\w+\s+([\d/]+)/);
  if (ntrpMatch) {
    result.ntrpRating = parseFloat(ntrpMatch[1]);
    result.ntrpRatingDate = ntrpMatch[2];
  } else {
    // New format: NTRP rating is in a separate <td> after the player header
    // Look for the td containing the player name, then find the next td with a rating pattern
    const headerTd = $('a[href*="profile.aspx?playername"]').first().closest("td");
    if (headerTd.length) {
      const nextTd = headerTd.next("td").text().trim();
      // Match "3.5 C12/31/2025" - rating, letter, date with format MM/DD/YYYY or M/DD/YYYY
      const newFormatMatch = nextTd.match(/([\d.]+)\s*[A-Z]+(\d{1,2}\/\d{1,2}\/\d{4})/);
      if (newFormatMatch) {
        result.ntrpRating = parseFloat(newFormatMatch[1]);
        result.ntrpRatingDate = newFormatMatch[2];
      }
    }
  }

  // ── Dynamic Rating row: "Estimated Dynamic Rating | 3.0662  2/12/2026"
  // Walk all table rows and look for the label
  $("td, th").each((_, el) => {
    const text = $(el).text().trim();

    if (/Estimated Dynamic Rating/i.test(text)) {
      // The value is in the next sibling td
      const valueText = $(el).next("td").text().trim();
      // Match "3.0662  2/12/2026"
      const dynMatch = valueText.match(/([\d.]+)\s+([\d/]+)/);
      if (dynMatch) {
        result.dynamicRating = parseFloat(dynMatch[1]);
        result.dynamicRatingDate = dynMatch[2];
      } else if (/[\d.]+/.test(valueText)) {
        result.dynamicRating = parseFloat(valueText.match(/[\d.]+/)[0]);
      }
    }

    if (/Projected Year End Rating/i.test(text)) {
      const valueText = $(el).next("td").text().trim();
      const projMatch = valueText.match(/([\d.]+)/);
      if (projMatch) result.projectedYearEndRating = parseFloat(projMatch[1]);
    }
  });

  // ── Playing Areas
  $('a[href*="ratings.aspx"]').each((_, el) => {
    const areaText = $(el).text().trim();
    if (areaText) result.playingAreas.push(areaText);
  });

  // ── Season stats table (year | total matches | wins | losses | wpct | ...)
  const seasonRows = [];
  $("table").each((_, table) => {
    const headers = [];
    $(table)
      .find("th")
      .each((_, th) => headers.push($(th).text().trim().toLowerCase()));

    if (headers.includes("total matches") || headers.includes("win")) {
      $(table)
        .find("tr")
        .each((_, row) => {
          const cells = [];
          $(row)
            .find("td")
            .each((_, td) => cells.push($(td).text().trim()));
          if (cells.length >= 4) {
            const yearLink = $(row).find("a").first().text().trim();
            const year = yearLink || cells[0];
            if (/^\d{4}$/.test(year) || /^Total$/i.test(year)) {
              seasonRows.push({
                year,
                totalMatches: parseInt(cells[1]) || 0,
                wins: parseInt(cells[2]) || 0,
                losses: parseInt(cells[3]) || 0,
                winPct: parseFloat(cells[4]) || 0,
              });
            }
          }
        });
    }
  });
  result.seasonStats = seasonRows;

  return result;
}
