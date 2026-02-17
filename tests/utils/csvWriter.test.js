import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { writeResults } from "../../src/utils/csvWriter.js";

describe("writeResults", () => {
  function getTmpPath() {
    return path.join(os.tmpdir(), `test-output-${Date.now()}.csv`);
  }

  it("writes results to CSV with flattened match columns", () => {
    const file = getTmpPath();
    const results = [
      {
        name: "John Doe",
        location: "Seattle, WA",
        gender: "Male",
        ntrpRating: 4.0,
        ntrpRatingDate: "12/31/2024",
        dynamicRating: 3.85,
        dynamicRatingDate: "1/1/2025",
        recentMatches: [
          {
            date: "12/14/2024",
            matchType: "Singles",
            opponents: ["Jane Smith"],
            score: "6-3 6-4",
            result: "W",
            dynamicRatingAfter: 3.86,
          },
        ],
      },
    ];

    writeResults(results, file);
    const csv = fs.readFileSync(file, "utf-8");

    expect(csv).toContain("name");
    expect(csv).toContain("John Doe");
    expect(csv).toContain("match1_date");
    expect(csv).toContain("12/14/2024");
    expect(csv).toContain("6-3 6-4");

    fs.unlinkSync(file);
  });

  it("handles results with no matches", () => {
    const file = getTmpPath();
    const results = [
      {
        name: "No Match Player",
        recentMatches: [],
      },
    ];

    writeResults(results, file);
    const csv = fs.readFileSync(file, "utf-8");

    expect(csv).toContain("No Match Player");
    expect(csv).toContain("match1_date");

    fs.unlinkSync(file);
  });

  it("handles results with errors", () => {
    const file = getTmpPath();
    const results = [
      {
        name: "Error Player",
        error: "Player not found",
      },
    ];

    writeResults(results, file);
    const csv = fs.readFileSync(file, "utf-8");

    expect(csv).toContain("Error Player");
    expect(csv).toContain("Player not found");

    fs.unlinkSync(file);
  });
});
