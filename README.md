# 🎾 Tennis Scout

A Node.js CLI tool that reads a list of players from a CSV file and scrapes [TennisRecord.com](https://www.tennisrecord.com) to extract each player's **dynamic rating** and **last 3 matches**.

---

## Project Structure

```
tennis-crawler/
├── data/
│   └── players.csv           ← Your input CSV goes here
├── output/
│   └── results.json          ← Results are written here
├── src/
│   ├── index.js              ← CLI entry point
│   ├── scrapers/
│   │   └── playerScraper.js  ← Fetches HTML from TennisRecord
│   ├── parsers/
│   │   ├── profileParser.js  ← Extracts dynamic rating, NTRP, stats
│   │   └── matchHistoryParser.js ← Extracts last 3 matches
│   └── utils/
│       ├── csvReader.js      ← Parses input CSV
│       ├── csvWriter.js      ← Writes output CSV
│       └── sleep.js          ← Polite delay between requests
├── package.json
└── README.md
```

---

## Getting Started

```bash
# Install dependencies
npm install

# Run with defaults (reads data/players.csv, writes output/results.json)
npm start

# Specify custom input/output
npm run crawl

# Output as CSV instead of JSON
npm run crawl:csv
```

### CLI Options

| Flag | Default | Description |
|------|---------|-------------|
| `--input` | `data/players.csv` | Path to input CSV |
| `--output` | `output/results.json` | Path to output file |
| `--format` | `json` | Output format: `json` or `csv` |
| `--concurrency` | `2` | Max parallel requests (be polite!) |

Example:
```bash
node src/index.js --input my-players.csv --output out.csv --format csv --concurrency 3

node src/index.js --input data/recruits.csv --output output/results-recruits.csv --format csv --concurrency 10 --name-format last-first
```

---

## Input CSV Format

The CSV must have a header row. The player name column should be one of:
`name`, `playername`, `player_name`, `player`, or `full_name`.

```csv
name,city,notes
Mak Abulhosn,Seattle WA,captain
Jane Smith,Portland OR,
```

---

## Output Format (JSON)

```json
[
  {
    "name": "Mak Abulhosn",
    "location": "Mercer Island, WA",
    "gender": "Male",
    "ntrpRating": 3.5,
    "ntrpRatingDate": "12/31/2024",
    "dynamicRating": 3.0662,
    "dynamicRatingDate": "2/12/2026",
    "projectedYearEndRating": null,
    "playingAreas": ["Pacific NW / Northwest Washington / Area"],
    "seasonStats": [
      { "year": "2024", "totalMatches": 11, "wins": 7, "losses": 4, "winPct": 63.6 }
    ],
    "recentMatches": [
      {
        "date": "12/14/2024",
        "matchType": "Doubles",
        "opponents": ["John Doe", "Jane Smith"],
        "score": "6-3 7-5",
        "result": "W",
        "dynamicRatingAfter": 3.0712
      }
    ]
  }
]
```

---

## Key Design Decisions

- **`cheerio`** — Fast HTML parsing without a headless browser. TennisRecord renders its data server-side, so no JavaScript execution is needed.
- **`p-limit`** — Limits concurrent requests to avoid overloading the server (default: 2 at a time).
- **Polite delays** — A random 500–1000ms sleep between requests per player.
- **ESM (`"type": "module"`)** — Modern `import/export` syntax throughout.
- **Graceful errors** — A failed player won't crash the whole run; errors are captured in the output.

---

## Extending the Crawler

- **Caching**: Cache raw HTML responses to disk to avoid re-fetching during development.
- **More match history**: Change `slice(0, 3)` in `playerScraper.js` to pull more games, or fetch a specific year.
- **Rate limiting**: Increase `--concurrency` carefully, or add a global rate limiter.

---

## Testing

Tests use [Vitest](https://vitest.dev/) with HTML fixtures for parser unit tests.

```bash
# Run all tests
npm test

# Run tests in watch mode during development
npm run test:watch
```
