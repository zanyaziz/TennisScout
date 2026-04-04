/**
 * importUstaRoster.js
 *
 * Crawls a USTA TennisLink team roster page and outputs a CSV of player names
 * and cities suitable for use as input to the main TennisScout crawler.
 *
 * Usage:
 *   node src/tools/importUstaRoster.js --url "<roster URL>" [--output data/players.csv]
 *
 * Credentials (required — never pass on command line in shared environments):
 *   USTA_USERNAME=your@email.com
 *   USTA_PASSWORD=yourpassword
 *   node src/tools/importUstaRoster.js ...
 *
 * Options:
 *   --url       USTA TennisLink team roster URL (required)
 *   --output    Output CSV path (default: data/players_usta.csv)
 *   --headless  Set to "false" to watch the browser (default: true)
 *   --slow      Add ms delay between actions, e.g. --slow 100 (default: 0)
 */

import puppeteer from "puppeteer";
import { stringify } from "csv-stringify/sync";
import fs from "fs";
import path from "path";
import minimist from "minimist";
import chalk from "chalk";

const args = minimist(process.argv.slice(2));
const ROSTER_URL = args.url;
const OUTPUT_FILE = args.output || "data/players_usta.csv";
const HEADLESS = args.headless !== "false";
const SLOW_MO = parseInt(args.slow, 10) || 0;

const USTA_USERNAME = process.env.USTA_USERNAME;
const USTA_PASSWORD = process.env.USTA_PASSWORD;

if (!ROSTER_URL) {
  console.error(chalk.red("✗ --url is required."));
  console.error(
    chalk.gray(
      '  Example: node src/tools/importUstaRoster.js --url "https://tennislink.usta.com/..."'
    )
  );
  process.exit(1);
}

if (!USTA_USERNAME || !USTA_PASSWORD) {
  console.error(
    chalk.red("✗ USTA_USERNAME and USTA_PASSWORD environment variables are required.")
  );
  console.error(
    chalk.gray(
      "  Example: USTA_USERNAME=you@email.com USTA_PASSWORD=secret node src/tools/importUstaRoster.js ..."
    )
  );
  process.exit(1);
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Handles the USTA SSO login flow.
 * Navigates to the login trigger, fills in credentials, and waits for redirect back.
 */
async function login(page) {
  console.log(chalk.yellow("  Navigating to TennisLink..."));
  await page.goto("https://tennislink.usta.com/Dashboard/Main/", {
    waitUntil: "networkidle2",
    timeout: 30000,
  });

  // Check if already logged in
  const isLoggedIn = await page.evaluate(() => {
    const loginLink = document.querySelector('a[href*="logIn"], a.login, li.login a');
    return !loginLink || loginLink.offsetParent === null;
  });

  if (isLoggedIn) {
    console.log(chalk.green("  ✓ Already logged in."));
    return;
  }

  console.log(chalk.yellow("  Triggering login..."));

  // Click the login link — TennisLink uses javascript:logIn() or similar
  await page.evaluate(() => {
    // Try multiple selectors for the login trigger
    const selectors = [
      'a[href="javascript:logIn();"]',
      'a[href*="logIn"]',
      'li.login a',
      '#ctl00_lnkbutLogIn',
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) { el.click(); return; }
    }
    // Fallback: call logIn() directly if defined
    if (typeof logIn === "function") logIn();
  });

  // Wait for the SSO login page to load (USTA redirects to accounts.usta.com or similar)
  await page.waitForNavigation({ waitUntil: "networkidle2", timeout: 15000 }).catch(() => {});

  const loginUrl = page.url();
  console.log(chalk.gray(`  Login page: ${loginUrl}`));

  // Fill credentials — handles both USTA accounts.usta.com and legacy forms
  await fillCredentials(page);

  // Wait for redirect back to tennislink
  console.log(chalk.yellow("  Waiting for login to complete..."));
  await page
    .waitForFunction(() => window.location.hostname.includes("tennislink.usta.com"), {
      timeout: 30000,
    })
    .catch(async () => {
      // May already be on tennislink
      if (!page.url().includes("tennislink.usta.com")) {
        throw new Error(`Login did not redirect back to TennisLink. Current URL: ${page.url()}`);
      }
    });

  console.log(chalk.green("  ✓ Logged in successfully."));
}

/**
 * Fills in the USTA login form. Handles both the modern USTA SSO form and legacy forms.
 */
async function fillCredentials(page) {
  // Common selectors across USTA SSO variants
  const emailSelectors = [
    'input[type="email"]',
    'input[name="email"]',
    'input[name="EmailAddress"]',
    'input[id*="email" i]',
    'input[id*="Email" i]',
    'input[id*="username" i]',
    'input[id*="Username" i]',
    "#EmailOrUsernameInput",
  ];
  const passwordSelectors = [
    'input[type="password"]',
    'input[name="password"]',
    'input[id*="password" i]',
    "#PasswordInput",
  ];
  const submitSelectors = [
    'button[type="submit"]',
    'input[type="submit"]',
    'button[id*="submit" i]',
    'button[id*="login" i]',
    'button[id*="signin" i]',
    "#loginButton",
  ];

  // Wait for any email input to appear
  await page.waitForFunction(
    (sels) => sels.some((s) => document.querySelector(s)),
    { timeout: 15000 },
    emailSelectors
  );

  // Type email
  for (const sel of emailSelectors) {
    const el = await page.$(sel);
    if (el) {
      await el.click({ clickCount: 3 });
      await el.type(USTA_USERNAME, { delay: 50 });
      break;
    }
  }

  // Some SSO flows show password on a separate screen after clicking "Next"
  const nextButton = await page.$('button[id*="next" i], button[id*="Next"]');
  if (nextButton) {
    await nextButton.click();
    await page.waitForFunction(
      (sels) => sels.some((s) => document.querySelector(s)),
      { timeout: 10000 },
      passwordSelectors
    );
  }

  // Type password
  for (const sel of passwordSelectors) {
    const el = await page.$(sel);
    if (el) {
      await el.click({ clickCount: 3 });
      await el.type(USTA_PASSWORD, { delay: 50 });
      break;
    }
  }

  // Submit
  for (const sel of submitSelectors) {
    const el = await page.$(sel);
    if (el) {
      await el.click();
      break;
    }
  }
}

/**
 * Extracts the city from an individual player record page.
 * Returns "City, State" string or empty string if not found.
 */
async function getPlayerCity(page, playerUrl) {
  await page.goto(playerUrl, { waitUntil: "networkidle2", timeout: 20000 });
  await sleep(500);

  return await page.evaluate(() => {
    // The player record page has a table with "City/State" header
    const headers = Array.from(document.querySelectorAll("th, td"));
    for (let i = 0; i < headers.length; i++) {
      if (/city[\s/]*state/i.test(headers[i].textContent.trim())) {
        // Value is in the next cell in the same row, or the cell below
        const row = headers[i].closest("tr");
        if (row) {
          const cells = Array.from(row.querySelectorAll("td, th"));
          const idx = cells.indexOf(headers[i]);
          if (idx >= 0 && cells[idx + 1]) {
            return cells[idx + 1].textContent.trim();
          }
          // Try next row
          const nextRow = row.nextElementSibling;
          if (nextRow) {
            const nextCells = Array.from(nextRow.querySelectorAll("td"));
            if (nextCells[idx]) return nextCells[idx].textContent.trim();
          }
        }
      }
    }
    return "";
  });
}

/**
 * Extracts just the city part from "City, ST" format.
 */
function extractCity(cityState) {
  return cityState.split(",")[0].trim();
}

async function main() {
  console.log(chalk.bold.cyan("\n🎾 USTA Roster Importer\n"));

  const browser = await puppeteer.launch({
    headless: HEADLESS,
    slowMo: SLOW_MO,
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  await page.setUserAgent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
  );

  try {
    // Step 1: Log in
    console.log(chalk.bold("Step 1: Login"));
    await login(page);

    // Step 2: Navigate to roster page
    console.log(chalk.bold("\nStep 2: Loading roster"));
    console.log(chalk.gray(`  URL: ${ROSTER_URL}`));
    await page.goto(ROSTER_URL, { waitUntil: "networkidle2", timeout: 30000 });
    await sleep(1500); // allow JS to render the roster table

    // Step 3: Extract player names and profile links from the roster table
    const players = await page.evaluate(() => {
      const results = [];
      // Find all anchor tags that link to individual player stats
      const links = Array.from(
        document.querySelectorAll('a[href*="StatsAndStandings"], a[href*="PlayerRecord"]')
      );

      for (const link of links) {
        const name = link.textContent.trim();
        const href = link.href;
        // Filter out nav/section links — player names look like "First Last"
        if (name && /^[A-Z][a-z]+\s+\S+/.test(name) && href) {
          results.push({ name, href });
        }
      }
      return results;
    });

    if (players.length === 0) {
      console.error(chalk.red("✗ No players found on the roster page."));
      console.error(
        chalk.gray(
          "  Try running with --headless false to inspect the page, or check the URL."
        )
      );
      await browser.close();
      process.exit(1);
    }

    console.log(chalk.green(`  ✓ Found ${players.length} player(s) on roster`));

    // Step 4: Visit each player's page to get their city
    console.log(chalk.bold("\nStep 3: Fetching player cities"));
    const rows = [];

    for (const player of players) {
      process.stdout.write(`  ${chalk.bold(player.name)}... `);
      try {
        const cityState = await getPlayerCity(page, player.href);
        const city = extractCity(cityState);
        console.log(chalk.green(`✓ ${cityState || "(no city found)"}`));
        rows.push({ name: player.name, city, notes: "" });
        await sleep(500 + Math.random() * 500);
      } catch (err) {
        console.log(chalk.red(`✗ ${err.message}`));
        rows.push({ name: player.name, city: "", notes: "" });
      }
    }

    // Step 5: Write CSV
    const outputDir = path.dirname(OUTPUT_FILE);
    if (outputDir && outputDir !== "." && !fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const csv = stringify(rows, { header: true, columns: ["name", "city", "notes"] });
    fs.writeFileSync(OUTPUT_FILE, csv, "utf-8");

    console.log(chalk.bold.green(`\n✅ Done! ${rows.length} players written to ${OUTPUT_FILE}\n`));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(chalk.red("\nFatal error:"), err.message);
  process.exit(1);
});
