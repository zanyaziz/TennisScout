/**
 * importUstaRoster.js
 *
 * Crawls a USTA TennisLink team page and outputs a CSV of player names
 * and cities suitable for use as input to the main TennisScout crawler.
 *
 * Accepts any team tab URL (Team Summary, Match Schedule, Player Roster, etc.)
 * and automatically navigates to the Player Roster tab.
 *
 * Usage:
 *   node src/tools/importUstaRoster.js --url "<team URL>" [--output data/players.csv]
 *
 * Credentials (required — never pass on command line in shared environments):
 *   USTA_USERNAME=your@email.com
 *   USTA_PASSWORD=yourpassword
 *   node src/tools/importUstaRoster.js ...
 *
 * Options:
 *   --url       USTA TennisLink team URL (any tab — required)
 *   --output    Output CSV path (default: data/players_usta.csv)
 *   --headless  Set to "false" to watch the browser (default: true)
 *   --slow      Add ms delay between actions, e.g. --slow 100 (default: 0)
 */

import puppeteer from "puppeteer";
import { stringify } from "csv-stringify/sync";
import fs from "fs";
import os from "os";
import { execSync } from "child_process";
import path from "path";
import minimist from "minimist";
import chalk from "chalk";

/**
 * Finds a native arm64 Chrome/Chromium executable on macOS to avoid the Rosetta
 * performance penalty when running arm64 Chrome under x64 Node.
 * Falls back to undefined (letting Puppeteer use its bundled binary) on other platforms.
 */
function findSystemChrome() {
  if (process.platform !== "darwin") return undefined;

  // If Node is x64 but the system is arm64, system Chrome will be arm64 and
  // Puppeteer (x64) will Rosetta-translate it, causing IPC hangs and timeouts.
  // Fall back to Puppeteer's bundled x64 browser instead.
  if (process.arch === "x64") {
    try {
      const cpuBrand = execSync("sysctl -n machdep.cpu.brand_string", {
        stdio: ["pipe", "pipe", "ignore"],
      })
        .toString()
        .trim();
      if (/Apple M/i.test(cpuBrand)) {
        console.log(
          chalk.yellow(
            "  ⚠ x64 Node on Apple Silicon detected — using Puppeteer bundled browser to avoid Rosetta IPC issues.\n" +
            "    Install arm64 Node (e.g. via nvm) for best performance."
          )
        );
        return undefined;
      }
    } catch {
      // sysctl not available — not Apple Silicon
    }
  }

  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Google Chrome Canary.app/Contents/MacOS/Google Chrome Canary",
    "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  // Try `which chromium` or `which google-chrome` (Homebrew installs)
  for (const cmd of ["google-chrome", "chromium", "chromium-browser"]) {
    try {
      const found = execSync(`which ${cmd}`, { stdio: ["pipe", "pipe", "ignore"] })
        .toString()
        .trim();
      if (found) return found;
    } catch {
      // not found
    }
  }

  return undefined;
}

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
 */
async function login(page) {
  console.log(chalk.yellow("  Navigating to TennisLink..."));
  await page.goto("https://tennislink.usta.com/Dashboard/Main/", {
    waitUntil: "load",
    timeout: 60000,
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

  // Set up navigation promise BEFORE clicking to avoid missing it
  const navPromise = page.waitForNavigation({ waitUntil: "load", timeout: 30000 }).catch(() => {});

  await page.evaluate(() => {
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
    if (typeof logIn === "function") logIn();
  });

  await navPromise;
  // Auth0 renders the form via JS after page load
  await sleep(4000);

  const loginUrl = page.url();
  console.log(chalk.gray(`  Login page: ${loginUrl}`));

  await fillCredentials(page);

  // Screenshot immediately after submit to catch errors/CAPTCHAs
  await sleep(2000);
  await page.screenshot({ path: "/tmp/usta-after-submit.png", fullPage: true });
  console.log(chalk.gray(`  Post-submit URL: ${page.url()}`));
  console.log(chalk.gray("  Screenshot saved to /tmp/usta-after-submit.png"));

  console.log(chalk.yellow("  Waiting for login to complete..."));
  await page
    .waitForFunction(() => window.location.hostname.includes("tennislink.usta.com"), {
      timeout: 60000,
    })
    .catch(async () => {
      await page.screenshot({ path: "/tmp/usta-login-failed.png", fullPage: true });
      console.error(chalk.yellow("  Screenshot saved to /tmp/usta-login-failed.png"));
      if (!page.url().includes("tennislink.usta.com")) {
        throw new Error(`Login did not redirect back to TennisLink. Current URL: ${page.url()}`);
      }
    });

  console.log(chalk.green("  ✓ Logged in successfully."));
}

/**
 * Fills in the USTA login form.
 */
async function fillCredentials(page) {
  // Auth0 (used by USTA) renders via JS — wait generously for the email/username field.
  const emailSelectors = [
    'input[name="username"]',   // Auth0 default
    'input[type="email"]',
    'input[name="email"]',
    'input[name="EmailAddress"]',
    'input[id*="email" i]',
    'input[id*="username" i]',
    "#EmailOrUsernameInput",
  ];
  const passwordSelectors = [
    'input[type="password"]',
    'input[name="password"]',
    'input[id*="password" i]',
    "#PasswordInput",
  ];

  // Wait for username field (we know it's input[name="username"] on USTA's Auth0)
  await page.waitForSelector('input[name="username"]', { timeout: 30000 });

  // Fill email
  const emailEl = await page.$('input[name="username"]');
  await emailEl.focus();
  await page.keyboard.down("Control");
  await page.keyboard.press("a");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await emailEl.type(USTA_USERNAME, { delay: 50 });
  console.log(chalk.gray("  Email filled."));

  // Wait for password field (both fields are visible at once on this form)
  await page.waitForSelector('input[type="password"]', { timeout: 10000 });

  // Fill password
  let passwordFilled = false;
  for (const sel of passwordSelectors) {
    const el = await page.$(sel);
    if (el) {
      await el.focus();
      await page.keyboard.down("Control");
      await page.keyboard.press("a");
      await page.keyboard.up("Control");
      await page.keyboard.press("Backspace");
      await el.type(USTA_PASSWORD, { delay: 50 });
      passwordFilled = true;
      console.log(chalk.gray(`  Password filled via: ${sel}`));
      break;
    }
  }
  if (!passwordFilled) {
    console.error(chalk.red("  ✗ Could not find password field!"));
  }

  // Submit by pressing Enter — more reliable than clicking the button on Auth0
  console.log(chalk.gray("  Submitting login form..."));
  await page.keyboard.press("Enter");
}

/**
 * Navigates to the team page (Team Summary tab has the Players section we need).
 */
async function navigateToRosterTab(page, teamUrl) {
  console.log(chalk.gray(`  URL: ${teamUrl}`));
  await page.goto(teamUrl, { waitUntil: "load", timeout: 60000 });
  await sleep(2000);

  // Wait for the Players section to appear
  await page.waitForFunction(
    () => {
      const headings = Array.from(document.querySelectorAll("h2, h3, h4, div, td, th"));
      return headings.some((h) => h.textContent.trim() === "Players");
    },
    { timeout: 20000 }
  );
}

/**
 * Extracts player names and profile URLs from the "Players" section table
 * on the Team Summary page.
 */
async function extractRosterPlayers(page) {
  return page.evaluate(() => {
    const results = [];

    // Find the "Players" section heading, then grab the next table
    const allEls = Array.from(document.querySelectorAll("*"));
    let playersTable = null;

    for (const el of allEls) {
      if (el.textContent.trim() === "Players" && el.children.length === 0) {
        // Walk up to find the containing section, then find the next table
        let node = el;
        for (let i = 0; i < 5; i++) {
          node = node.parentElement;
          if (!node) break;
          const table = node.querySelector("table") ||
            (node.nextElementSibling && node.nextElementSibling.querySelector("table"));
          if (table) { playersTable = table; break; }
        }
        if (playersTable) break;
      }
    }

    // Fallback: find any table that has "Player Name" as a header
    if (!playersTable) {
      const tables = Array.from(document.querySelectorAll("table"));
      playersTable = tables.find((t) =>
        Array.from(t.querySelectorAll("th")).some((th) => /player\s*name/i.test(th.textContent))
      );
    }

    if (!playersTable) return [];

    // Extract all links from td cells (skip header rows)
    const links = Array.from(playersTable.querySelectorAll("td a"));
    for (const link of links) {
      const name = link.textContent.trim();
      const href = link.getAttribute("href") || "";
      if (!name || !/^[A-Z][a-z]/.test(name) || !name.includes(" ")) continue;
      // ASP.NET postback links: javascript:__doPostBack('TARGET','')
      const postbackMatch = href.match(/__doPostBack\('([^']+)'/);
      if (postbackMatch) {
        results.push({ name, postbackTarget: postbackMatch[1] });
      }
    }

    // De-duplicate by name
    const seen = new Set();
    return results.filter(({ name }) => {
      if (seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  });
}

/**
 * Extracts the player record header (Player Name + City/State) from the current page.
 * Returns { playerName, cityState } or null if the player record section isn't present.
 */
async function extractPlayerRecord(page) {
  return page.evaluate(() => {
    // Find the table that has both "Player Name" and "City/State" column headers
    const tables = Array.from(document.querySelectorAll("table"));
    for (const table of tables) {
      const allRows = Array.from(table.rows);
      for (let rowIdx = 0; rowIdx < allRows.length - 1; rowIdx++) {
        const headerRow = allRows[rowIdx];
        const headerCells = Array.from(headerRow.querySelectorAll("th, td"));
        const nameHeaderCell = headerCells.find((c) => /player\s*name/i.test(c.textContent.trim()));
        const cityHeaderCell = headerCells.find((c) => /city\s*[/,]?\s*state/i.test(c.textContent.trim()));
        if (!nameHeaderCell || !cityHeaderCell) continue;

        const dataRow = allRows[rowIdx + 1];
        if (!dataRow) continue;

        const getDataCell = (headerCell) => {
          const idx = headerCell.cellIndex;
          return (
            Array.from(dataRow.querySelectorAll("td")).find((td) => td.cellIndex === idx) ??
            Array.from(dataRow.querySelectorAll("td"))[idx]
          );
        };

        const playerName = getDataCell(nameHeaderCell)?.textContent.trim() ?? "";
        const cityState = getDataCell(cityHeaderCell)?.textContent.trim() ?? "";
        if (playerName || cityState) return { playerName, cityState };
      }
    }
    return null;
  });
}

/**
 * Clicks a player's postback link on the team page, extracts their City/State,
 * then navigates back to the team page for the next player.
 */
async function getPlayerCity(page, teamUrl, postbackTarget, expectedName) {
  // Ensure we're on the team page (needed for ViewState)
  const baseUrl = teamUrl.split("#")[0];
  if (!page.url().startsWith(baseUrl)) {
    await page.goto(teamUrl, { waitUntil: "load", timeout: 60000 });
    await sleep(2000);
  }

  // Dismiss any cookie consent popup that may be blocking clicks
  await page.evaluate(() => {
    const cookieSelectors = [
      'button[id*="accept" i]',
      'button[class*="accept" i]',
      'a[id*="accept" i]',
      'input[id*="accept" i]',
      '#onetrust-accept-btn-handler',
      '.cookie-accept',
      '[data-testid*="cookie-accept"]',
    ];
    for (const sel of cookieSelectors) {
      const el = document.querySelector(sel);
      if (el && el.offsetParent !== null) { el.click(); return; }
    }
    // Fallback: look for any visible button/link containing "Accept" text
    const btns = Array.from(document.querySelectorAll('button, a, input[type="button"]'));
    const acceptBtn = btns.find(
      (b) => /accept\s*(all)?/i.test(b.textContent.trim()) && b.offsetParent !== null
    );
    if (acceptBtn) acceptBtn.click();
  }).catch(() => {});
  await sleep(300);

  // Click the player link and wait for the City/State label to appear on the player page
  const linkHandle = await page.$(`a[href*="${postbackTarget.replace(/\$/g, "\\$")}"]`);
  if (!linkHandle) throw new Error(`Could not find link for postback target: ${postbackTarget}`);

  // Start watching for navigation BEFORE clicking (full postback players)
  const navPromise = page.waitForNavigation({ waitUntil: "load", timeout: 20000 }).catch(() => null);
  await linkHandle.click();
  await navPromise;

  // Wait for THIS player's record to appear — keying on their name in the "Player Name"
  // column ensures we don't read stale data from the previous player still in the DOM.
  const nameParts = expectedName.trim().toLowerCase().split(/\s+/);
  await page.waitForFunction(
    (parts) => {
      const cells = Array.from(document.querySelectorAll("th, td"));
      const nameHeader = cells.find((c) => /player\s*name/i.test(c.textContent.trim()));
      if (!nameHeader) return false;
      const row = nameHeader.closest("tr");
      const table = row?.closest("table");
      if (!table) return false;
      const allRows = Array.from(table.rows);
      const rowIdx = allRows.indexOf(row);
      const dataRow = allRows[rowIdx + 1];
      if (!dataRow) return false;
      const idx = nameHeader.cellIndex;
      const dataCell =
        Array.from(dataRow.querySelectorAll("td")).find((td) => td.cellIndex === idx) ??
        Array.from(dataRow.querySelectorAll("td"))[idx];
      const name = (dataCell?.textContent ?? "").trim().toLowerCase();
      return parts.every((part) => name.includes(part));
    },
    { timeout: 15000 },
    nameParts
  ).catch(() => null);

  // Extract both name and city from the player record header table
  const record = await extractPlayerRecord(page);
  const cityState = record?.cityState ?? "";

  // Go back to the team page for the next player (handle both full nav and AJAX)
  const currentUrl = page.url();
  if (!currentUrl.startsWith(teamUrl.split("#")[0])) {
    await page.goBack({ waitUntil: "load", timeout: 20000 });
  } else {
    // AJAX postback — reload the team page
    await page.goto(teamUrl, { waitUntil: "load", timeout: 60000 });
  }
  await sleep(1000);

  return cityState;
}

/**
 * Extracts just the city part from "City, ST" or "City ST" format.
 */
function extractCity(cityState) {
  if (!cityState) return "";
  // "Seattle, WA" → "Seattle WA"  (keep state for disambiguation in TennisRecord search)
  return cityState.replace(",", "").replace(/\s+/, " ").trim();
}

async function main() {
  console.log(chalk.bold.cyan("\n🎾 USTA Roster Importer\n"));

  const systemChrome = findSystemChrome();
  if (systemChrome) {
    console.log(chalk.gray(`  Using system Chrome: ${systemChrome}`));
  }

  // Use a dedicated temp profile so this process gets its own Chrome instance,
  // even when Chrome is already open. Without this, Chrome hands the launch off
  // to the existing window and exits — Puppeteer never sees the WS endpoint.
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), "puppeteer-usta-"));

  const browser = await puppeteer.launch({
    headless: HEADLESS,
    slowMo: SLOW_MO,
    executablePath: systemChrome,
    userDataDir,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--no-first-run", "--no-default-browser-check"],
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

    // Step 2: Navigate to team page and click Player Roster tab
    console.log(chalk.bold("\nStep 2: Loading Player Roster tab"));
    await navigateToRosterTab(page, ROSTER_URL);

    // Step 3: Extract player names and profile links
    const players = await extractRosterPlayers(page);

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
        const cityState = await getPlayerCity(page, ROSTER_URL, player.postbackTarget, player.name);
        const city = extractCity(cityState);
        console.log(chalk.green(`✓ ${cityState || "(no city found)"}`));
        rows.push({ name: player.name, city });
        await sleep(300 + Math.random() * 300);
      } catch (err) {
        console.log(chalk.red(`✗ ${err.message}`));
        rows.push({ name: player.name, city: "" });
      }
    }

    // Step 5: Write CSV
    const outputDir = path.dirname(OUTPUT_FILE);
    if (outputDir && outputDir !== "." && !fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    const csv = stringify(rows, { header: true, columns: ["name", "city"] });
    fs.writeFileSync(OUTPUT_FILE, csv, "utf-8");

    console.log(chalk.bold.green(`\n✅ Done! ${rows.length} players written to ${OUTPUT_FILE}\n`));
    console.log(
      chalk.gray(
        `  To fetch ratings: node src/index.js --input ${OUTPUT_FILE} --output output/results.csv --format csv`
      )
    );
  } finally {
    await browser.close();
    fs.rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(chalk.red("\nFatal error:"), err.message);
  process.exit(1);
});
