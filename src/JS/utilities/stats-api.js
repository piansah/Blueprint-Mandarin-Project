import { supa } from "../core/config.js";

let _statsCache = null;
let _statsCacheTime = 0;
const CACHE_TTL_MS = 60_000;

export async function fetchUserStats(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && _statsCache && now - _statsCacheTime < CACHE_TTL_MS) {
    return _statsCache;
  }
  try {
    const { data, error } = await supa.rpc("get_user_stats");
    if (error) {
      console.error("fetchUserStats:", error);
      return null;
    }
    _statsCache = data;
    _statsCacheTime = now;
    return data;
  } catch (err) {
    console.error("fetchUserStats:", err);
    return null;
  }
}

export function invalidateStatsCache() {
  _statsCache = null;
  _statsCacheTime = 0;
}

// FIX: expose ke window agar modul lain (nada, fc, hanzi, cerita, lesson) bisa invalidate tanpa circular import
window.invalidateStatsCache = invalidateStatsCache;
