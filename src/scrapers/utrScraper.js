import axios from "axios";
import { normalizeCity } from "../utils/cityNormalizer.js";

const UTR_SEARCH_URL = "https://app.utrsports.net/api/v2/search/players";

const utrClient = axios.create({
  timeout: 15000,
  headers: {
    Accept: "application/json",
    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
  },
});

/**
 * Fetches a player's UTR rating by searching their name, using city to disambiguate.
 *
 * @param {string} playerName - Full name (e.g., "Alex McDonald")
 * @param {string} [city] - City for disambiguation
 * @returns {Promise<{utrSingles: number|null, utrSinglesStatus: string|null, utrDoubles: number|null, utrDoublesStatus: string|null, utrPlayerId: string|null}>}
 */
export async function fetchUtrRating(playerName, city) {
  let response;
  try {
    response = await utrClient.get(UTR_SEARCH_URL, {
      params: { query: playerName, top: 10 },
    });
  } catch {
    return { utrSingles: null, utrSinglesStatus: null, utrDoubles: null, utrDoublesStatus: null, utrPlayerId: null };
  }

  const hits = response.data?.hits ?? [];
  if (hits.length === 0) {
    return { utrSingles: null, utrSinglesStatus: null, utrDoubles: null, utrDoublesStatus: null, utrPlayerId: null };
  }

  // Filter to exact name matches first
  const nameLower = playerName.toLowerCase().trim();
  const nameMatches = hits.filter((h) => {
    const display = (h.source?.displayName ?? "").toLowerCase().trim();
    return display === nameLower;
  });

  const candidates = nameMatches.length > 0 ? nameMatches : hits;

  // Disambiguate by city if provided and there are multiple candidates
  let best = candidates[0];
  if (city && candidates.length > 1) {
    const inputCity = normalizeCity(city);
    const cityMatch = candidates.find((h) => {
      const locCity = normalizeCity(h.source?.location?.cityName ?? "");
      const locDisplay = normalizeCity(h.source?.location?.display ?? "");
      return locCity === inputCity || locDisplay.includes(inputCity) || inputCity.includes(locCity);
    });
    if (cityMatch) best = cityMatch;
  }

  const src = best.source;
  return {
    utrSingles: src.singlesUtr ?? null,
    utrSinglesStatus: src.ratingStatusSingles ?? null,
    utrDoubles: src.doublesUtr ?? null,
    utrDoublesStatus: src.ratingStatusDoubles ?? null,
    utrPlayerId: String(src.id ?? ""),
  };
}
