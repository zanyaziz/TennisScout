import fs from "fs";
import { parse } from "csv-parse/sync";

/**
 * Reads a CSV file and returns an array of row objects.
 * The CSV must have a header row. The column containing the player name
 * should be one of: "name", "playername", "player_name", "player", "full_name".
 *
 * Example CSV:
 *   name,city
 *   Mak Abulhosn,Seattle
 *   Roger Federer,Basel
 *
 * @param {string} filePath
 * @returns {Promise<object[]>}
 */
export function readPlayersFromCSV(filePath) {
  const raw = fs.readFileSync(filePath, "utf-8");

  const records = parse(raw, {
    columns: true,        // use first row as header keys
    skip_empty_lines: true,
    trim: true,
  });

  return records;
}
