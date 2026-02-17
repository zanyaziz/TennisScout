import axios from "axios";
import axiosRetry from "axios-retry";
import * as cheerio from "cheerio";
import { parseProfilePage } from "../parsers/profileParser.js";
import { parseMatchHistory } from "../parsers/matchHistoryParser.js";
import { sleep } from "../utils/sleep.js";

const BASE_URL = "https://www.tennisrecord.com";

const USER_AGENTS = [
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:122.0) Gecko/20100101 Firefox/122.0",
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
];

function randomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

// Reusable axios instance
const client = axios.create({
  baseURL: BASE_URL,
  timeout: 30000,
  headers: {
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.5",
  },
});

// Retry on transient errors (5xx, timeouts, network errors) with exponential backoff
axiosRetry(client, {
  retries: 5,
  retryDelay: (retryCount) => {
    // Exponential backoff: ~2s, ~4s, ~8s, ~16s, ~32s + jitter
    const delay = Math.pow(2, retryCount) * 1000;
    const jitter = Math.random() * 1000;
    return delay + jitter;
  },
  retryCondition: (error) =>
    axiosRetry.isNetworkOrIdempotentRequestError(error) ||
    error.code === "ECONNABORTED" ||
    error.response?.status === 429,
});

/**
 * Fetches an HTML page (GET) and returns a cheerio-loaded document.
 */
async function fetchPage(url) {
  const response = await client.get(url, {
    headers: { "User-Agent": randomUserAgent() },
  });
  return cheerio.load(response.data);
}

/**
 * Searches for a player via the search form and returns the best matching
 * profile URL, using city to disambiguate when there are multiple results.
 *
 * @param {string} firstName
 * @param {string} lastName
 * @param {string} [city] - City from the CSV for disambiguation
 * @returns {Promise<string|null>} The profile URL path, or null if not found
 */
async function searchPlayer(firstName, lastName, city) {
  const response = await client.post(
    "/adult/search.aspx",
    `firstname=${encodeURIComponent(firstName)}&lastname=${encodeURIComponent(lastName)}`,
    {
      headers: {
        "User-Agent": randomUserAgent(),
        "Content-Type": "application/x-www-form-urlencoded",
      },
    }
  );

  const $ = cheerio.load(response.data);

  // Parse all search result rows: each has a profile link + city text
  const results = [];
  $('a[href*="profile.aspx?playername"]').each((_, el) => {
    const href = $(el).attr("href");
    const name = $(el).text().trim();
    // City is in the next <td> sibling
    const cityText = $(el).closest("td").next("td").text().trim();
    results.push({ href, name, city: cityText });
  });

  if (results.length === 0) return null;
  if (results.length === 1) return results[0].href;

  // Multiple results — try to match by city
  if (city) {
    const normalizedCity = city.toLowerCase().trim();
    const match = results.find((r) => {
      // Search result city is like "Seattle, WA" — match against CSV city (e.g. "Seattle")
      const resultCity = r.city.toLowerCase();
      return resultCity.startsWith(normalizedCity) || resultCity.includes(normalizedCity);
    });
    if (match) return match.href;
  }

  // Fallback: return first result
  return results[0].href;
}

/**
 * Main entry point: crawl a player's profile + recent match history.
 * Uses search to find the correct player, disambiguating by city when needed.
 *
 * @param {string} playerName - The player's full name (e.g., "Mak Abulhosn")
 * @param {string} [city] - City from the CSV for disambiguation
 * @returns {Promise<PlayerData>}
 */
export async function crawlPlayer(playerName, city) {
  // Split name into first/last for search
  const parts = playerName.trim().split(/\s+/);
  const firstName = parts[0];
  const lastName = parts.slice(1).join(" ");

  // Step 1: Search for the player to get the correct profile URL
  const profilePath = await searchPlayer(firstName, lastName, city);

  await sleep(1000 + Math.random() * 2000);

  // Step 2: Fetch the player profile page
  let profileUrl;
  if (profilePath) {
    // Use the search result URL (includes &s= for disambiguation)
    profileUrl = profilePath.startsWith("/") ? profilePath : `/${profilePath}`;
  } else {
    // Fallback to direct URL if search returned nothing
    profileUrl = `/adult/profile.aspx?playername=${encodeURIComponent(playerName)}`;
  }

  const $profile = await fetchPage(profileUrl);
  const profileData = parseProfilePage($profile, playerName);

  // Polite delay between requests to avoid throttling
  await sleep(1000 + Math.random() * 2000);

  // Step 3: Fetch recent match history
  // Build history URL from the profile URL's query params to preserve the &s= param
  const profileQuery = profileUrl.split("?")[1] || `playername=${encodeURIComponent(playerName)}`;
  const historyUrl = `/adult/matchhistory.aspx?year=Recent&${profileQuery}`;
  let recentMatches = [];
  try {
    const $history = await fetchPage(historyUrl);
    recentMatches = parseMatchHistory($history).slice(0, 3);
  } catch (err) {
    // Match history is best-effort; don't fail the whole player
    recentMatches = [];
  }

  return {
    ...profileData,
    recentMatches,
  };
}
