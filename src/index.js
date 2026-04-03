import fs from "fs";
import path from "path";
import minimist from "minimist";
import chalk from "chalk";
import { readPlayersFromCSV } from "./utils/csvReader.js";
import { writeResults } from "./utils/csvWriter.js";
import { flipName, formatName } from "./utils/nameFormatter.js";
import { crawlPlayer } from "./scrapers/playerScraper.js";
import pLimit from "p-limit";

const args = minimist(process.argv.slice(2));
const INPUT_FILE = args.input || "data/players.csv";
const OUTPUT_FILE = args.output || "output/results.json";
const OUTPUT_FORMAT = args.format || "json"; // "json" or "csv"
const CONCURRENCY = Math.max(1, parseInt(args.concurrency, 10) || 1); // default 1 to avoid throttling
const NAME_FORMAT = args["name-format"] || "first-last"; // "first-last" or "last-first"

async function main() {
  console.log(chalk.bold.cyan("\n🎾 TennisRecord Crawler\n"));

  // 1. Read players from CSV
  let players;
  try {
    players = await readPlayersFromCSV(INPUT_FILE);
    console.log(chalk.green(`✓ Loaded ${players.length} player(s) from ${INPUT_FILE}`));
  } catch (err) {
    console.error(chalk.red(`✗ Failed to read CSV: ${err.message}`));
    process.exit(1);
  }

  // 2. Crawl each player with limited concurrency (avoid hammering the server)
  const limit = pLimit(CONCURRENCY);
  const results = [];

  console.log(chalk.yellow(`\nCrawling with concurrency=${CONCURRENCY}...\n`));

  await Promise.all(
    players.map((player) =>
      limit(async () => {
        const name = player.name || player.playername || player.player_name || player.player || player.full_name;
        if (!name) {
          console.warn(chalk.yellow(`⚠ Skipping row with no name: ${JSON.stringify(player)}`));
          return;
        }

        // If CSV names are in "Last First" format, flip for the TennisRecord query
        const queryName = NAME_FORMAT === "last-first" ? flipName(name) : name;

        const city = player.city || "";
        process.stdout.write(`  Fetching ${chalk.bold(queryName)}... `);
        try {
          const data = await crawlPlayer(queryName, city);
          results.push({ ...data, csvRow: player });
          console.log(chalk.green(`✓ Rating: ${data.dynamicRating ?? "n/a"}`));
        } catch (err) {
          console.log(chalk.red(`✗ ${err.message}`));
          results.push({ name, error: err.message, csvRow: player });
        }
      })
    )
  );

  // 3. Format names if needed
  for (const r of results) {
    r.name = formatName(r.name, NAME_FORMAT);
  }

  // 4. Write output
  const outputDir = path.dirname(OUTPUT_FILE);
  if (!fs.existsSync(outputDir)) fs.mkdirSync(outputDir, { recursive: true });

  if (OUTPUT_FORMAT === "csv") {
    await writeResults(results, OUTPUT_FILE);
  } else {
    fs.writeFileSync(OUTPUT_FILE, JSON.stringify(results, null, 2));
  }

  console.log(chalk.bold.green(`\n✅ Done! Results written to ${OUTPUT_FILE}\n`));

  // Print a quick summary table
  console.log(chalk.bold("Summary:"));
  for (const r of results) {
    if (r.error) {
      console.log(`  ${chalk.red("✗")} ${r.name}: ${r.error}`);
    } else {
      console.log(
        `  ${chalk.green("✓")} ${chalk.bold(r.name)} — Dynamic: ${r.dynamicRating ?? "n/a"} | NTRP: ${r.ntrpRating ?? "n/a"} | UTR: ${r.utrSingles ?? "n/a"} | Total games: ${r.recentMatches?.length ?? 0}`
      );
    }
  }
}

main().catch((err) => {
  console.error(chalk.red("\nFatal error:"), err);
  process.exit(1);
});
