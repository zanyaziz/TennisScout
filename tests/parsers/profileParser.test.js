import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import * as cheerio from "cheerio";
import { parseProfilePage } from "../../src/parsers/profileParser.js";

const fixturesDir = path.join(import.meta.dirname, "../fixtures");

function loadFixture(name) {
  const html = fs.readFileSync(path.join(fixturesDir, name), "utf-8");
  return cheerio.load(html);
}

describe("parseProfilePage", () => {
  it("extracts name from the query parameter", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.name).toBe("Mak Abulhosn");
  });

  it("extracts location from parentheses", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.location).toBe("Mercer Island, WA");
  });

  it("extracts gender", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.gender).toBe("Male");
  });

  it("extracts NTRP rating and date", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.ntrpRating).toBe(3.5);
    expect(result.ntrpRatingDate).toBe("12/31/2024");
  });

  it("extracts dynamic rating and date", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.dynamicRating).toBe(3.0662);
    expect(result.dynamicRatingDate).toBe("2/12/2026");
  });

  it("extracts projected year end rating", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.projectedYearEndRating).toBe(3.15);
  });

  it("extracts playing areas", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.playingAreas).toEqual([
      "Pacific NW / Northwest Washington / Area",
      "Seattle Metro",
    ]);
  });

  it("extracts season stats with multiple years", () => {
    const $ = loadFixture("profile.html");
    const result = parseProfilePage($, "Mak Abulhosn");
    expect(result.seasonStats).toEqual([
      { year: "2024", totalMatches: 11, wins: 7, losses: 4, winPct: 63.6 },
      { year: "2023", totalMatches: 20, wins: 12, losses: 8, winPct: 60.0 },
      { year: "Total", totalMatches: 31, wins: 19, losses: 12, winPct: 61.3 },
    ]);
  });

  it("handles missing fields gracefully", () => {
    const $ = loadFixture("profileEmpty.html");
    const result = parseProfilePage($, "Unknown Player");
    expect(result.name).toBe("Unknown Player");
    expect(result.location).toBeNull();
    expect(result.gender).toBeNull();
    expect(result.ntrpRating).toBeNull();
    expect(result.dynamicRating).toBeNull();
    expect(result.projectedYearEndRating).toBeNull();
    expect(result.playingAreas).toEqual([]);
    expect(result.seasonStats).toEqual([]);
  });
});
