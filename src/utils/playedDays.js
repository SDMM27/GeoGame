// Days with at least one game, kept by the server in users/{uid}.played = { days, day } (api/_lib/xp.mjs): the
// profile's history only holds the last games (HISTORY_LIMIT in gameHistory.js), so it can't count them all.
// `day` is the last day counted (Paris time, like dailyKey.js). Pure: shared by the server and the clients.
import { missionDayAt } from './missions.js'

// The count after `playedAts` (game times, ms): each day after `stored.day` adds one. `stored` null: counts from scratch.
export function countPlayedDays(stored, playedAts) {
  const after = stored?.day ?? ''
  const days = new Set(playedAts.filter(Number.isFinite).map(missionDayAt).filter((day) => day > after))
  if (days.size === 0) return stored ?? { days: 0, day: null }
  return { days: (stored?.days ?? 0) + days.size, day: [...days].sort().at(-1) }
}

// The stored count of a users document (null when the server hasn't counted yet).
export function readPlayedDays(data) {
  const played = data?.played
  return played && Number.isFinite(played.days) ? played : null
}
