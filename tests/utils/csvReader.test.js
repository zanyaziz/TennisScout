import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import os from "os";
import { readPlayersFromCSV } from "../../src/utils/csvReader.js";

describe("readPlayersFromCSV", () => {
  function writeTempCSV(content) {
    const tmpFile = path.join(os.tmpdir(), `test-players-${Date.now()}.csv`);
    fs.writeFileSync(tmpFile, content, "utf-8");
    return tmpFile;
  }

  it("reads a CSV with 'name' column", () => {
    const file = writeTempCSV("name,city\nJohn Doe,Seattle\nJane Smith,Portland\n");
    const players = readPlayersFromCSV(file);
    expect(players).toHaveLength(2);
    expect(players[0].name).toBe("John Doe");
    expect(players[0].city).toBe("Seattle");
    expect(players[1].name).toBe("Jane Smith");
    fs.unlinkSync(file);
  });

  it("reads a CSV with 'playername' column", () => {
    const file = writeTempCSV("playername,city\nRoger Federer,Basel\n");
    const players = readPlayersFromCSV(file);
    expect(players).toHaveLength(1);
    expect(players[0].playername).toBe("Roger Federer");
    fs.unlinkSync(file);
  });

  it("trims whitespace from values", () => {
    const file = writeTempCSV("name,city\n  John Doe  , Seattle \n");
    const players = readPlayersFromCSV(file);
    expect(players[0].name).toBe("John Doe");
    expect(players[0].city).toBe("Seattle");
    fs.unlinkSync(file);
  });

  it("skips empty lines", () => {
    const file = writeTempCSV("name\nJohn\n\nJane\n\n");
    const players = readPlayersFromCSV(file);
    expect(players).toHaveLength(2);
    fs.unlinkSync(file);
  });

  it("throws on missing file", () => {
    expect(() => readPlayersFromCSV("/nonexistent/file.csv")).toThrow();
  });
});
