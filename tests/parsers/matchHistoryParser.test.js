import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import * as cheerio from "cheerio";
import { parseMatchHistory } from "../../src/parsers/matchHistoryParser.js";

const fixturesDir = path.join(import.meta.dirname, "../fixtures");

function loadFixture(name) {
  const html = fs.readFileSync(path.join(fixturesDir, name), "utf-8");
  return cheerio.load(html);
}

describe("parseMatchHistory", () => {
  it("parses all match rows from fixture", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    expect(matches).toHaveLength(4);
  });

  it("extracts date from each match", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    expect(matches[0].date).toBe("12/14/2024");
    expect(matches[1].date).toBe("12/7/2024");
    expect(matches[2].date).toBe("11/30/2024");
  });

  it("extracts match type (singles/doubles)", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    expect(matches[0].matchType).toBe("Doubles");
    expect(matches[1].matchType).toBe("Singles");
  });

  it("extracts opponents from profile links", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    // Doubles match — has partner + opponent links
    expect(matches[0].opponents).toContain("John Doe");
    // Singles match — opponent only
    expect(matches[1].opponents).toContain("Jane Smith");
  });

  it("extracts score", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    expect(matches[0].score).toBe("6-3 7-5");
    expect(matches[1].score).toBe("4-6 6-3 10-7");
  });

  it("extracts result (W/L)", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    expect(matches[0].result).toBe("W");
    expect(matches[2].result).toBe("L");
  });

  it("extracts dynamic rating after match", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    expect(matches[0].dynamicRatingAfter).toBe(3.0712);
    expect(matches[2].dynamicRatingAfter).toBe(3.05);
  });

  it("does not include _raw debug field", () => {
    const $ = loadFixture("matchHistory.html");
    const matches = parseMatchHistory($);
    for (const match of matches) {
      expect(match).not.toHaveProperty("_raw");
    }
  });

  it("returns empty array for empty table", () => {
    const $ = cheerio.load("<html><body><table></table></body></html>");
    const matches = parseMatchHistory($);
    expect(matches).toEqual([]);
  });

  it("skips rows without a valid date", () => {
    const html = `<html><body><table>
      <tr><th>Header</th></tr>
      <tr><td>no-date</td><td>data</td><td>data</td><td>data</td></tr>
    </table></body></html>`;
    const $ = cheerio.load(html);
    const matches = parseMatchHistory($);
    expect(matches).toEqual([]);
  });
});
