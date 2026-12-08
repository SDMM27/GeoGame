// Mistakes notebook ("Mes erreurs"): the countries a player missed, per solo mode, kept on this device only
// (localStorage, which the app polyfills). Shared by the website and the app. Nothing reaches Firestore.
//
// Fed by reportEloAnswer (src/utils/eloReport.js), so every rated solo answer counts, signed in or not, and by the
// practice games ("Rejouer mes erreurs"), which are not rated. A country enters its mode's list when it is missed or
// found after errors; it leaves after CLEAR_AFTER finds at the first try (a new miss resets that progress).
//
// Stored as { [mode]: { [ADMIN]: { misses, lastMissAt (ms), cleared } } } under STORAGE_KEY.
import { GAME_TYPES } from './gameTypes'

export const STORAGE_KEY = 'geogame:mistakes:v1'
export const CLEAR_AFTER = 2
export const MAX_PER_MODE = 200

// The modes the notebook follows (the solo modes that report answers), in display order.
export const MISTAKE_MODES = [
  GAME_TYPES.PLACEMENT,
  GAME_TYPES.HARDCORE,
  GAME_TYPES.FLAGS,
  GAME_TYPES.MISSING_FLAG,
  GAME_TYPES.CAPITALS,
  GAME_TYPES.BORDER_GUESS,
  GAME_TYPES.SURVIVAL,
]

// The modes with a "Rejouer mes erreurs" practice game.
export const REPLAY_MODES = [
  GAME_TYPES.PLACEMENT,
  GAME_TYPES.HARDCORE,
  GAME_TYPES.FLAGS,
  GAME_TYPES.MISSING_FLAG,
  GAME_TYPES.CAPITALS,
  GAME_TYPES.BORDER_GUESS,
  GAME_TYPES.SURVIVAL,
]

const listeners = new Set()

function readAll() {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writeAll(data) {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Full or blocked storage: the notebook is a convenience, the game goes on.
  }
  for (const listener of listeners) listener()
}

/**
 * Records one answer. `found` with no error counts toward leaving the list; anything else is a miss.
 * `type`: the game the country was missed in, kept with the entry (Survival mixes games, see buildSurvivalPracticeRounds).
 */
export function recordAnswer(mode, country, { found, errors, type } = {}, now = Date.now()) {
  if (!MISTAKE_MODES.includes(mode) || typeof country !== 'string' || !country) return
  const data = readAll()
  const list = { ...(data[mode] ?? {}) }
  const entry = list[country]
  if (found && !(errors > 0)) {
    if (!entry) return
    const cleared = (entry.cleared ?? 0) + 1
    if (cleared >= CLEAR_AFTER) delete list[country]
    else list[country] = { ...entry, cleared }
  } else {
    list[country] = { misses: (entry?.misses ?? 0) + 1, lastMissAt: now, cleared: 0, ...(type ? { type } : entry?.type ? { type: entry.type } : {}) }
    const names = Object.keys(list)
    if (names.length > MAX_PER_MODE) {
      names.sort((a, b) => list[a].lastMissAt - list[b].lastMissAt)
      for (const name of names.slice(0, names.length - MAX_PER_MODE)) delete list[name]
    }
  }
  data[mode] = list
  writeAll(data)
}

/** The countries to review in a mode, most missed first: [{ country, misses, lastMissAt, cleared, type }] (type: see recordAnswer, may be undefined). */
export function getMistakes(mode) {
  const list = readAll()[mode] ?? {}
  return Object.entries(list)
    .filter(([, entry]) => entry && Number.isFinite(entry.misses))
    .map(([country, entry]) => ({ country, misses: entry.misses, lastMissAt: entry.lastMissAt ?? 0, cleared: entry.cleared ?? 0, type: entry.type }))
    .sort((a, b) => b.misses - a.misses || b.lastMissAt - a.lastMissAt)
}

/** What a mode's notebook holds right now: { [country]: misses }. Taken when a game starts, see countriesAddedSince. */
export function mistakeSnapshot(mode) {
  return Object.fromEntries(getMistakes(mode).map(({ country, misses }) => [country, misses]))
}

/** How many countries of `list` (getMistakes) are new since `before` (mistakeSnapshot), or were missed again. */
export function countriesAddedSince(before, list) {
  return list.filter(({ country, misses }) => !(country in before) || misses > before[country]).length
}

/** Number of countries to review per mode: { [mode]: count }. */
export function mistakeCounts() {
  const data = readAll()
  return Object.fromEntries(MISTAKE_MODES.map((mode) => [mode, Object.keys(data[mode] ?? {}).length]))
}

/** The features (from the game's own country list) of the countries to review in `mode`, shuffled. */
export function practiceCountries(mode, features, random = Math.random) {
  const names = new Set(getMistakes(mode).map(({ country }) => country))
  const picked = features.filter((feature) => names.has(feature?.properties?.ADMIN))
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[picked[i], picked[j]] = [picked[j], picked[i]]
  }
  return picked
}

/** Calls `listener` after every change made on this page; returns the unsubscribe function. */
export function subscribeMistakes(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
