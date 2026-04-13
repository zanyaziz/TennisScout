# Tennis Scout

A Node.js CLI tool that reads a list of players from a CSV file and scrapes [TennisRecord.com](https://www.tennisrecord.com) to extract each player's **dynamic rating**, **NTRP rating**, and **last 3 matches**. Also includes a USTA TennisLink roster importer to build player CSVs from any league team page.

---

## Project Structure

```
TennisScout/
├── data/
│   └── players.csv               ← Your input CSV goes here
├── output/
│   └── results.json              ← Results are written here
├── src/
│   ├── index.js                  ← CLI entry point
│   ├── scrapers/
│   │   ├── playerScraper.js      ← Fetches and parses TennisRecord profiles
│   │   └── utrScraper.js         ← Fetches UTR ratings from UTR Sports API
│   ├── parsers/
│   │   ├── profileParser.js      ← Extracts dynamic rating, NTRP, season stats
│   │   └── matchHistoryParser.js ← Extracts recent match history
│   ├── tools/
│   │   └── importUstaRoster.js   ← USTA TennisLink roster importer
│   └── utils/
│       ├── csvReader.js          ← Parses input CSV
│       ├── csvWriter.js          ← Writes output CSV
│       ├── nameFormatter.js      ← Converts name formats (first-last ↔ last-first)
│       └── sleep.js              ← Polite delay between requests
├── tests/                        ← Vitest unit tests with HTML fixtures
├── package.json
└── README.md
```

---

## Workflow

The typical workflow is two steps:

1. **Import** — Pull a team roster from USTA TennisLink into a CSV
2. **Crawl** — Fetch ratings and match history for every player in that CSV

---

## Step 1 — USTA Roster Importer

Crawls a USTA TennisLink team page, navigates to the Player Roster tab, visits each player's profile, and extracts their city. Outputs a CSV ready to pass into the main crawler.

### Setup

Credentials are passed as environment variables (never on the command line in shared environments):

```bash
export USTA_USERNAME=you@email.com
export USTA_PASSWORD=yourpassword
```

### Usage

```bash
# Basic — pass any team tab URL (Team Summary, Match Schedule, Player Roster, etc.)
node src/tools/importUstaRoster.js \
  --url "https://tennislink.usta.com/Leagues/Main/StatsAndStandings.aspx?t=R-3#&s=..." \
  --output data/players_young_bucks.csv

# Or use the npm alias (reads --url from the command line)
npm run import:usta -- --url "https://tennislink.usta.com/..."

# Watch the browser to debug (useful if city extraction returns empty)
node src/tools/importUstaRoster.js --url "..." --headless false --slow 200
```

### Options

| Flag | Default | Description |
|------|---------|-------------|
| `--url` | (required) | Any USTA TennisLink team tab URL |
| `--output` | `data/players_usta.csv` | Output CSV path |
| `--headless` | `true` | Set to `false` to watch the browser |
| `--slow` | `0` | Milliseconds of delay between browser actions |

### What it does

1. Logs into TennisLink using your credentials (via USTA's Auth0 SSO)
2. Navigates to the team URL — works from any tab (Team Summary, Match Schedule, Player Roster, etc.)
3. Extracts every player name and their ASP.NET postback link
4. Visits each player's profile page and pulls their city/state
5. Writes a CSV with columns `name`, `city`

### Troubleshooting

**Apple Silicon (M1/M2/M3):** The importer auto-detects your CPU and picks the best Chrome binary to avoid Rosetta IPC hangs. If you're running x64 Node on Apple Silicon, it will warn you and fall back to Puppeteer's bundled browser. Install arm64 Node via `nvm` for best performance.

**Login issues:** Two debug screenshots are saved automatically:
- `/tmp/usta-after-submit.png` — captured right after submitting credentials
- `/tmp/usta-login-failed.png` — captured if the login redirect times out

Run with `--headless false --slow 200` to watch the browser step through the flow.

### Output

```csv
name,city
Leo Liu,Kirkland WA
Zeller Zheng,Bellevue WA
Harold Wu,Redmond WA
```

---

## Step 2 — Ratings Crawler

Reads the player CSV and scrapes TennisRecord.com for each player's NTRP rating, dynamic rating, season stats, recent matches, and UTR rating.

### Usage

```bash
# Default: reads data/players.csv, writes output/results.json
npm start

# Custom input/output
node src/index.js --input data/players_myteam.csv --output output/myteam.json

# Output as CSV
node src/index.js --input data/players_myteam.csv --output output/myteam.csv --format csv

# Higher concurrency (be polite — default is 1)
node src/index.js --input data/players_myteam.csv --output output/myteam.csv --format csv --concurrency 3

# Input has names in "Last, First" format
node src/index.js --input data/recruits.csv --output output/recruits.csv --format csv --name-format last-first
```

### Options

| Flag | Default | Description |
|------|---------|-------------|
| `--input` | `data/players.csv` | Path to input CSV |
| `--output` | `output/results.json` | Path to output file |
| `--format` | `json` | Output format: `json` or `csv` |
| `--concurrency` | `1` | Max parallel requests |
| `--name-format` | `first-last` | `first-last` or `last-first` |

---

## Full End-to-End Example

```bash
# 1. Import a rival team's roster from their USTA page. (The url below is the link that you see when you log in and click on the opponents team.)
USTA_USERNAME=you@email.com USTA_PASSWORD=secret \
  node src/tools/importUstaRoster.js \
  --url "https://tennislink.usta.com/Leagues/Main/StatsAndStandings.aspx?t=R-3#&s=2pVc5rGscUHGEAqSai2pod5FLCg7P2wS0" \
  --output data/players_etc-spicychicken.csv

# 2. Fetch ratings for every player in that roster
node src/index.js \
  --input data/players_etc-spicychicken.csv \
  --output output/etc-spicychicken.csv \
  --format csv
```

---

## Input CSV Format

The CSV must have a header row. The player name column can be named: `name`, `playername`, `player_name`, `player`, or `full_name`. `city` is optional but improves disambiguation when multiple players share the same name.

```csv
name,city
Mak Abulhosn,Seattle WA
Jane Smith,Portland OR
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
    ],
    "utrSingles": 4.12,
    "utrDoubles": 3.89,
    "utrPlayerId": "12345"
  }
]
```

---

## Key Design Decisions

- **`cheerio`** — Fast HTML parsing without a headless browser. TennisRecord renders data server-side.
- **`puppeteer`** — Used only for USTA TennisLink, which requires login and hash-based SPA navigation.
- **`p-limit`** — Limits concurrent requests to avoid overloading servers (default: 1).
- **Polite delays** — Random 500–3000ms sleep between requests per player.
- **Exponential backoff** — Retries on 5xx, timeouts, and 429s with jitter (2s → 4s → 8s → 16s → 32s).
- **City disambiguation** — When multiple players share a name, the `city` column is used to pick the right TennisRecord profile.
- **ESM (`"type": "module"`)** — Modern `import/export` syntax throughout.
- **Graceful errors** — A failed player won't crash the whole run; errors are captured in the output.

---

## Testing

Tests use [Vitest](https://vitest.dev/) with HTML fixtures for parser unit tests.

```bash
# Run all tests
npm test

# Watch mode during development
npm run test:watch
```
