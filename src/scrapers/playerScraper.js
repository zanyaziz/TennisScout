import axios from "axios";
import axiosRetry from "axios-retry";
import * as cheerio from "cheerio";
import { parseProfilePage } from "../parsers/profileParser.js";
import { parseMatchHistory } from "../parsers/matchHistoryParser.js";
import { sleep } from "../utils/sleep.js";
import { fetchUtrRating } from "./utrScraper.js";
import { normalizeCity } from "../utils/cityNormalizer.js";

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

  if (results.length === 0) return [];
  if (results.length === 1) return [results[0].href];

  // Multiple results — filter by city match, preserving order
  if (city) {
    const inputCity = normalizeCity(city);
    const cityMatches = results.filter((r) => {
      const resultCity = normalizeCity(r.city);
      return resultCity === inputCity || resultCity.includes(inputCity) || inputCity.includes(resultCity);
    });
    if (cityMatches.length > 0) return cityMatches.map((r) => r.href);
  }

  // Fallback: return all results so caller can try them in order
  return results.map((r) => r.href);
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

  // Step 1: Search for the player to get candidate profile URLs
  const candidates = await searchPlayer(firstName, lastName, city);

  await sleep(1000 + Math.random() * 2000);

  // Step 2: Try each candidate profile in order, picking the first one with actual data.
  // This handles the case where multiple players share the same name and city — the first
  // result may have no ratings while a later one does.
  const profilePaths =
    candidates.length > 0
      ? candidates
      : [`/adult/profile.aspx?playername=${encodeURIComponent(playerName)}`];

  let profileData;
  let profileUrl = profilePaths[0].startsWith("/") ? profilePaths[0] : `/${profilePaths[0]}`;

  for (const path of profilePaths) {
    const url = path.startsWith("/") ? path : `/${path}`;
    const $p = await fetchPage(url);
    const data = parseProfilePage($p, playerName);
    if (data.dynamicRating != null || data.ntrpRating != null) {
      profileData = data;
      profileUrl = url;
      break;
    }
    // This candidate has no data — try the next one (with a short polite delay)
    if (path !== profilePaths[profilePaths.length - 1]) {
      await sleep(500 + Math.random() * 500);
    } else {
      // Exhausted all candidates; keep the last result
      profileData = data;
      profileUrl = url;
    }
  }

  await sleep(1000 + Math.random() * 2000);

  // Step 3: Fetch recent match history and UTR rating in parallel
  const profileQuery = profileUrl.split("?")[1] || `playername=${encodeURIComponent(playerName)}`;
  const historyUrl = `/adult/matchhistory.aspx?year=Recent&${profileQuery}`;

  const [recentMatches, utrData] = await Promise.all([
    fetchPage(historyUrl)
      .then(($history) => parseMatchHistory($history))
      .catch(() => []),
    fetchUtrRating(playerName, city),
  ]);

  return {
    ...profileData,
    recentMatches,
    ...utrData,
  };
}
