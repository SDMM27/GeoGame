// Missions and XP (docs/plan-fonctionnalites.md, step 5): the rules, shared by the server (api/_lib/xp.mjs, which alone
// writes XP) and the clients (progress shown on the home page and the profile). No Firebase import: the API bundles
// this file.
//
// - Every day (Paris midnight, like the dailies) 3 missions are drawn from DAILY_POOL, the same for everyone; every
//   week (Monday to Sunday, Paris) 5 from WEEKLY_POOL: 2 easy, 2 medium and 1 hard (WEEKLY_TIERS: the harder, the
//   more XP and fragments). Every mission has a family, and a draw never holds two of the same family, even across
//   the tiers of the week. A mission is done when the player's games of that day or week reach its target. Each
//   one pays once, plus a bonus when all those of the period are done.
// - Each game in the history also pays GAME_XP, for at most GAMES_PER_DAY games a day.
// - Progress is read from the game history (users/{uid}/games, see gameHistory.js), so a mission is only as honest as
//   the history; what bounds a cheater is that the XP of a day and of a week is capped.
// - XP makes a level: going from level n to n + 1 takes LEVEL_BASE + LEVEL_STEP × (n - 1) XP. Levels unlock items
//   (decorations.js).
// - Flag fragments (flagCollection.js) are paid in the same call as the XP: by the weekly missions and bonus, by each
//   level gained, by the dailies of the day (all played, 3 won, all won: once a day each) and by the streak (days in a
//   row with a daily played, same definition as the profile: every 7th day, the 30th, the 100th). The daily missions
//   pay XP only.
// - Scroll seals (scrollCollection.js) are paid in the same call too: by the weekly bonus (not the daily one) and by each
//   LEVEL_SEAL_EVERY levels reached.
import {
  DAILIES_ALL_FRAGMENTS,
  DAILIES_WON_FRAGMENTS,
  DAILY_BONUS_FRAGMENTS,
  DAILY_MISSION_FRAGMENTS,
  LEVEL_UP_FRAGMENTS,
  WEEKLY_BONUS_FRAGMENTS,
  WEEKLY_TIER_FRAGMENTS,
  streakFragments,
} from './flagCollection.js'
import { LEVEL_SEAL_EVERY, WEEKLY_BONUS_SEALS } from './scrollCollection.js'
import { dailyTypesOn, previousDayKey } from './dailyGames.js'
import { isGameHidden } from './gameAvailability.js'
import { GAME_TYPES } from './gameTypes.js'
import { seededShuffle } from './prng.js'

export const DAILY_MISSIONS = 3
// Weekly missions drawn from each tier of WEEKLY_POOL, easy first.
export const WEEKLY_MISSIONS_BY_TIER = { easy: 2, medium: 2, hard: 1 }
export const WEEKLY_MISSIONS = Object.values(WEEKLY_MISSIONS_BY_TIER).reduce((sum, count) => sum + count, 0)
export const DAILY_MISSION_XP = 60
export const DAILY_BONUS_XP = 40
// What a weekly mission pays, by tier.
export const WEEKLY_TIERS = {
  easy: { xp: 150, fragments: WEEKLY_TIER_FRAGMENTS.easy },
  medium: { xp: 250, fragments: WEEKLY_TIER_FRAGMENTS.medium },
  hard: { xp: 400, fragments: WEEKLY_TIER_FRAGMENTS.hard },
}
export const WEEKLY_BONUS_XP = 250
export const GAME_XP = 10
export const GAMES_PER_DAY = 10
export const LEVEL_BASE = 100
export const LEVEL_STEP = 50
// Id stored with the missions of a period once its bonus is paid.
export const BONUS_ID = 'bonus'

const SETUP_TYPES = [GAME_TYPES.PLACEMENT, GAME_TYPES.FLAGS, GAME_TYPES.CAPITALS, GAME_TYPES.HARDCORE, GAME_TYPES.MISSING_FLAG]

const isDaily = (game) => game.mode === 'daily'
const isPerfect = (game) => SETUP_TYPES.includes(game.gameType) && game.total >= 10 && game.found === game.total
const count = (games, predicate) => games.filter(predicate).length
const sumFound = (games, gameType) =>
  games.reduce((sum, game) => (game.gameType === gameType && Number.isFinite(game.found) ? sum + game.found : sum), 0)
// Games that never count toward the "find N countries" missions (nothing is found there: countries are ranked or
// chained), whatever their record says (a multiplayer round of them records `found`).
const NOT_FINDING_TYPES = [GAME_TYPES.RANKING, GAME_TYPES.VOYAGE_VOYAGE]

/**
 * The countries a game of any type found, for the "find N countries" missions: `found` when the game records it
 * (Placement, Flags, Capitals, rounds), the right answers of the quizzes and the Daily Challenge (`correct`), the rounds
 * won in Survival (`score`), and 1 for a country found in one go (Border Guess and Country Clue, daily or infinite,
 * daily Quiz, Country of the Day). Ranking and Voyage Voyage count 0. Read from the records the clients already write,
 * so the games of the installed apps count too.
 */
export function countriesFound(game) {
  if (NOT_FINDING_TYPES.includes(game.gameType)) return 0
  const amount = (value) => (Number.isFinite(value) && value > 0 ? Math.floor(value) : 0)
  if (Number.isFinite(game.found)) return amount(game.found)
  if (Number.isFinite(game.correct)) return amount(game.correct)
  if (game.gameType === GAME_TYPES.SURVIVAL) return amount(game.score)
  return game.solved === true ? 1 : 0
}
const allFound = (games) => games.reduce((sum, game) => sum + countriesFound(game), 0)
const distinct = (values) => new Set(values).size
const ofType = (gameType) => (game) => game.gameType === gameType
const dailyOf = (gameType) => (game) => isDaily(game) && game.gameType === gameType
const isChallenge = dailyOf(GAME_TYPES.DAILY_CHALLENGE)
const isCountryOfDay = dailyOf(GAME_TYPES.COUNTRY_OF_DAY)
// The daily challenge has 12 questions: `score` is the number of correct answers.
const isChallengeOf10 = (game) => isChallenge(game) && game.score >= 10
const isMulti = (game) => game.mode === 'multi'
const HARD_DIFFICULTIES = ['Difficile', 'Impossible', 'Hardcore']
const isHardDifficulty = (game) => HARD_DIFFICULTIES.includes(game.difficulty)
const isDifficult = (game) => SETUP_TYPES.includes(game.gameType) && isHardDifficulty(game)

// `value(games)`: progress from the games of the period; weekly missions have a `tier` (WEEKLY_TIERS). `family`: a draw
// never holds two missions of the same family (they would measure almost the same thing). Titles are in i18n under
// `missions.<id>`, with {{count}} the target. `emoji` is used by the website, `icon` (MaterialCommunityIcons) by the app.
// `game`: the mission is only about that game, and isn't drawn while it is hidden (gameAvailability.js).
// `sinceWeek`: a weekly mission added mid-week is only drawn from that week on, so the week under way keeps its draw.
// `untilWeek`: a weekly mission retired is drawn up to the week before, so the past weeks keep theirs (and their titles).
export const DAILY_POOL = [
  { id: 'play_3', family: 'volume', emoji: '🎮', icon: 'gamepad-variant-outline', target: 3, value: (games) => games.length },
  { id: 'play_5', family: 'volume', emoji: '🕹️', icon: 'controller-classic-outline', target: 5, value: (games) => games.length },
  { id: 'dailies_3', family: 'dailies', emoji: '📅', icon: 'calendar-check-outline', target: 3, value: (games) => count(games, isDaily) },
  { id: 'daily_wins_2', family: 'dailies', emoji: '✅', icon: 'check-decagram-outline', target: 2, value: (games) => count(games, (game) => isDaily(game) && game.solved) },
  { id: 'daily_challenge', family: 'challenge', emoji: '🎯', icon: 'bullseye-arrow', target: 1, value: (games) => count(games, isChallenge) },
  { id: 'challenge_10', family: 'challenge', emoji: '🥇', icon: 'bullseye', target: 1, value: (games) => count(games, isChallengeOf10) },
  { id: 'border_guess', family: 'border', emoji: '🗾', icon: 'map-outline', target: 1, value: (games) => count(games, dailyOf(GAME_TYPES.BORDER_GUESS)) },
  { id: 'country_clue', family: 'clue', emoji: '🔎', icon: 'magnify', target: 1, value: (games) => count(games, dailyOf(GAME_TYPES.COUNTRY_CLUE)) },
  { id: 'country_of_day', family: 'country_of_day', emoji: '🌐', icon: 'earth', target: 1, value: (games) => count(games, isCountryOfDay) },
  { id: 'country_of_day_flawless', family: 'country_of_day', emoji: '💯', icon: 'star-circle-outline', target: 1, value: (games) => count(games, (game) => isCountryOfDay(game) && game.solved && game.errors === 0) },
  { id: 'daily_quiz', game: GAME_TYPES.QUIZ, family: 'quiz', emoji: '❓', icon: 'help-circle-outline', target: 1, value: (games) => count(games, dailyOf(GAME_TYPES.QUIZ)) },
  { id: 'quiz_infinite_1', game: GAME_TYPES.QUIZ, family: 'quiz', emoji: '♾️', icon: 'infinity', target: 1, value: (games) => count(games, (game) => game.gameType === GAME_TYPES.QUIZ && game.mode === 'infinite') },
  { id: 'ranking', family: 'ranking', emoji: '📊', icon: 'sort-descending', target: 1, value: (games) => count(games, dailyOf(GAME_TYPES.RANKING)) },
  { id: 'voyage', family: 'voyage', emoji: '🧳', icon: 'airplane', target: 1, value: (games) => count(games, dailyOf(GAME_TYPES.VOYAGE_VOYAGE)) },
  { id: 'flags_20', family: 'flags', emoji: '🚩', icon: 'flag-variant-outline', target: 20, value: (games) => sumFound(games, GAME_TYPES.FLAGS) },
  { id: 'missing_flag_1', family: 'flags', emoji: '🏳️', icon: 'flag-outline', target: 1, value: (games) => count(games, ofType(GAME_TYPES.MISSING_FLAG)) },
  { id: 'placement_20', family: 'placement', emoji: '🌍', icon: 'earth', target: 20, value: (games) => sumFound(games, GAME_TYPES.PLACEMENT) },
  { id: 'hardcore_1', family: 'hardcore', emoji: '🔥', icon: 'fire', target: 1, value: (games) => count(games, ofType(GAME_TYPES.HARDCORE)) },
  { id: 'capitals_15', family: 'capitals', emoji: '🏛️', icon: 'bank-outline', target: 15, value: (games) => sumFound(games, GAME_TYPES.CAPITALS) },
  { id: 'ascension_1', family: 'ascension', emoji: '⛰️', icon: 'image-filter-hdr', target: 1, value: (games) => count(games, (game) => game.mode === 'ascension') },
  { id: 'survival_1', family: 'survival', emoji: '❤️', icon: 'heart-pulse', target: 1, value: (games) => count(games, ofType(GAME_TYPES.SURVIVAL)) },
  { id: 'perfect_1', family: 'perfect', emoji: '💎', icon: 'diamond-stone', target: 1, value: (games) => count(games, isPerfect) },
  { id: 'types_3', family: 'types', emoji: '🧭', icon: 'compass-outline', target: 3, value: (games) => distinct(games.map((game) => game.gameType)) },
  { id: 'multi_1', family: 'multi', emoji: '👥', icon: 'account-group-outline', target: 1, value: (games) => count(games, isMulti) },
  { id: 'found_50', family: 'found', emoji: '🗺️', icon: 'map-marker-multiple-outline', target: 50, value: allFound },
]

export const WEEKLY_POOL = [
  // Easy
  { id: 'week_play_20', family: 'volume', tier: 'easy', untilWeek: '2026-W45', emoji: '🕹️', icon: 'controller-classic-outline', target: 20, value: (games) => games.length },
  { id: 'week_dailies_15', family: 'dailies', tier: 'easy', untilWeek: '2026-W45', emoji: '📆', icon: 'calendar-multiselect', target: 15, value: (games) => count(games, isDaily) },
  { id: 'week_types_6', family: 'types', tier: 'easy', untilWeek: '2026-W45', emoji: '🧩', icon: 'puzzle-outline', target: 6, value: (games) => distinct(games.map((game) => game.gameType)) },
  { id: 'week_found_200', family: 'found', tier: 'easy', untilWeek: '2026-W45', emoji: '🗺️', icon: 'map-marker-multiple-outline', target: 200, value: allFound },
  { id: 'week_flags_60', family: 'flags', tier: 'easy', untilWeek: '2026-W45', emoji: '🚩', icon: 'flag-variant-outline', target: 60, value: (games) => sumFound(games, GAME_TYPES.FLAGS) },
  { id: 'week_placement_60', family: 'placement', tier: 'easy', untilWeek: '2026-W45', emoji: '🌍', icon: 'earth', target: 60, value: (games) => sumFound(games, GAME_TYPES.PLACEMENT) },
  { id: 'week_capitals_40', family: 'capitals', tier: 'easy', untilWeek: '2026-W45', emoji: '🏛️', icon: 'bank-outline', target: 40, value: (games) => sumFound(games, GAME_TYPES.CAPITALS) },
  { id: 'week_country_of_day_5', family: 'country_of_day', tier: 'easy', sinceWeek: '2026-W45', emoji: '🌐', icon: 'earth', target: 5, value: (games) => distinct(games.filter(isCountryOfDay).map((game) => game.dailyKey)) },
  { id: 'week_challenge_3', family: 'challenge', tier: 'easy', untilWeek: '2026-W45', emoji: '🎯', icon: 'bullseye-arrow', target: 3, value: (games) => distinct(games.filter(isChallenge).map((game) => game.dailyKey)) },
  { id: 'week_play_30', family: 'volume', tier: 'easy', sinceWeek: '2026-W45', emoji: '🕹️', icon: 'controller-classic-outline', target: 30, value: (games) => games.length },
  { id: 'week_dailies_25', family: 'dailies', tier: 'easy', sinceWeek: '2026-W45', emoji: '📆', icon: 'calendar-multiselect', target: 25, value: (games) => count(games, isDaily) },
  { id: 'week_types_8', family: 'types', tier: 'easy', sinceWeek: '2026-W45', emoji: '🧩', icon: 'puzzle-outline', target: 8, value: (games) => distinct(games.map((game) => game.gameType)) },
  { id: 'week_found_easy_500', family: 'found', tier: 'easy', sinceWeek: '2026-W45', emoji: '🗺️', icon: 'map-marker-multiple-outline', target: 500, value: allFound },
  { id: 'week_flags_250', family: 'flags', tier: 'easy', sinceWeek: '2026-W45', emoji: '🚩', icon: 'flag-variant-outline', target: 250, value: (games) => sumFound(games, GAME_TYPES.FLAGS) },
  { id: 'week_placement_250', family: 'placement', tier: 'easy', sinceWeek: '2026-W45', emoji: '🌍', icon: 'earth', target: 250, value: (games) => sumFound(games, GAME_TYPES.PLACEMENT) },
  { id: 'week_capitals_250', family: 'capitals', tier: 'easy', sinceWeek: '2026-W45', emoji: '🏛️', icon: 'bank-outline', target: 250, value: (games) => sumFound(games, GAME_TYPES.CAPITALS) },
  { id: 'week_challenge_5', family: 'challenge', tier: 'easy', sinceWeek: '2026-W45', emoji: '🎯', icon: 'bullseye-arrow', target: 5, value: (games) => distinct(games.filter(isChallenge).map((game) => game.dailyKey)) },
  // Medium
  { id: 'week_daily_days_5', family: 'daily_days', tier: 'medium', untilWeek: '2026-W45', emoji: '🔥', icon: 'fire', target: 5, value: (games) => distinct(games.filter(isDaily).map((game) => game.dailyKey)) },
  { id: 'week_daily_wins_10', family: 'daily_wins', tier: 'medium', untilWeek: '2026-W45', emoji: '🏅', icon: 'medal-outline', target: 10, value: (games) => count(games, (game) => isDaily(game) && game.solved) },
  { id: 'week_ascension_3', family: 'ascension', tier: 'medium', untilWeek: '2026-W45', emoji: '🏔️', icon: 'summit', target: 3, value: (games) => count(games, (game) => game.mode === 'ascension') },
  { id: 'week_found_500', family: 'found', tier: 'medium', untilWeek: '2026-W45', emoji: '🌐', icon: 'map-search-outline', target: 500, value: allFound },
  { id: 'week_survival_5', family: 'survival', tier: 'medium', untilWeek: '2026-W45', emoji: '❤️', icon: 'heart-pulse', target: 5, value: (games) => count(games, ofType(GAME_TYPES.SURVIVAL)) },
  { id: 'week_hardcore_3', family: 'hardcore', tier: 'medium', untilWeek: '2026-W45', emoji: '🔥', icon: 'skull-outline', target: 3, value: (games) => count(games, ofType(GAME_TYPES.HARDCORE)) },
  { id: 'week_multi_3', family: 'multi', tier: 'medium', untilWeek: '2026-W45', emoji: '👥', icon: 'account-group-outline', target: 3, value: (games) => count(games, isMulti) },
  { id: 'week_difficult_3', family: 'difficulty', tier: 'medium', untilWeek: '2026-W45', emoji: '💪', icon: 'arm-flex-outline', target: 3, value: (games) => count(games, isDifficult) },
  { id: 'week_missing_flag_3', family: 'flags', tier: 'medium', untilWeek: '2026-W45', emoji: '🏳️', icon: 'flag-outline', target: 3, value: (games) => count(games, ofType(GAME_TYPES.MISSING_FLAG)) },
  { id: 'week_daily_days_6', family: 'daily_days', tier: 'medium', sinceWeek: '2026-W45', emoji: '🔥', icon: 'fire', target: 6, value: (games) => distinct(games.filter(isDaily).map((game) => game.dailyKey)) },
  { id: 'week_daily_wins_18', family: 'daily_wins', tier: 'medium', sinceWeek: '2026-W45', emoji: '🏅', icon: 'medal-outline', target: 18, value: (games) => count(games, (game) => isDaily(game) && game.solved) },
  { id: 'week_ascension_5', family: 'ascension', tier: 'medium', sinceWeek: '2026-W45', emoji: '🏔️', icon: 'summit', target: 5, value: (games) => count(games, (game) => game.mode === 'ascension') },
  { id: 'week_found_medium_1000', family: 'found', tier: 'medium', sinceWeek: '2026-W45', emoji: '🌐', icon: 'map-search-outline', target: 1000, value: allFound },
  { id: 'week_survival_10', family: 'survival', tier: 'medium', sinceWeek: '2026-W45', emoji: '❤️', icon: 'heart-pulse', target: 10, value: (games) => count(games, ofType(GAME_TYPES.SURVIVAL)) },
  { id: 'week_hardcore_5', family: 'hardcore', tier: 'medium', sinceWeek: '2026-W45', emoji: '🔥', icon: 'skull-outline', target: 5, value: (games) => count(games, ofType(GAME_TYPES.HARDCORE)) },
  { id: 'week_multi_5', family: 'multi', tier: 'medium', sinceWeek: '2026-W45', emoji: '👥', icon: 'account-group-outline', target: 5, value: (games) => count(games, isMulti) },
  { id: 'week_difficult_6', family: 'difficulty', tier: 'medium', sinceWeek: '2026-W45', emoji: '💪', icon: 'arm-flex-outline', target: 6, value: (games) => count(games, isDifficult) },
  { id: 'week_missing_flag_8', family: 'flags', tier: 'medium', sinceWeek: '2026-W45', emoji: '🏳️', icon: 'flag-outline', target: 8, value: (games) => count(games, ofType(GAME_TYPES.MISSING_FLAG)) },
  // Hard
  { id: 'week_daily_days_7', family: 'daily_days', tier: 'hard', emoji: '🗓️', icon: 'calendar-star', target: 7, value: (games) => distinct(games.filter(isDaily).map((game) => game.dailyKey)) },
  { id: 'week_daily_wins_20', family: 'daily_wins', tier: 'hard', untilWeek: '2026-W45', emoji: '🏆', icon: 'trophy-outline', target: 20, value: (games) => count(games, (game) => isDaily(game) && game.solved) },
  { id: 'week_perfect_3', family: 'perfect', tier: 'hard', untilWeek: '2026-W45', emoji: '💠', icon: 'star-four-points-outline', target: 3, value: (games) => count(games, isPerfect) },
  { id: 'week_types_10', family: 'types', tier: 'hard', untilWeek: '2026-W45', emoji: '🧭', icon: 'compass-outline', target: 10, value: (games) => distinct(games.map((game) => game.gameType)) },
  { id: 'week_found_1000', family: 'found', tier: 'hard', untilWeek: '2026-W45', emoji: '🌏', icon: 'earth-arrow-right', target: 1000, value: allFound },
  { id: 'week_play_50', family: 'volume', tier: 'hard', untilWeek: '2026-W45', emoji: '🎮', icon: 'gamepad-variant-outline', target: 50, value: (games) => games.length },
  { id: 'week_perfect_hard_1', family: 'perfect', tier: 'hard', untilWeek: '2026-W45', emoji: '👑', icon: 'crown-outline', target: 1, value: (games) => count(games, (game) => isPerfect(game) && isHardDifficulty(game)) },
  { id: 'week_challenge_10', family: 'challenge', tier: 'hard', untilWeek: '2026-W45', emoji: '🥇', icon: 'bullseye', target: 1, value: (games) => count(games, isChallengeOf10) },
  { id: 'week_daily_wins_30', family: 'daily_wins', tier: 'hard', sinceWeek: '2026-W45', emoji: '🏆', icon: 'trophy-outline', target: 30, value: (games) => count(games, (game) => isDaily(game) && game.solved) },
  { id: 'week_perfect_6', family: 'perfect', tier: 'hard', sinceWeek: '2026-W45', emoji: '💠', icon: 'star-four-points-outline', target: 6, value: (games) => count(games, isPerfect) },
  { id: 'week_found_2500', family: 'found', tier: 'hard', sinceWeek: '2026-W45', emoji: '🌏', icon: 'earth-arrow-right', target: 1000, value: allFound },
  { id: 'week_play_70', family: 'volume', tier: 'hard', sinceWeek: '2026-W45', emoji: '🎮', icon: 'gamepad-variant-outline', target: 70, value: (games) => games.length },
  { id: 'week_perfect_hard_3', family: 'perfect', tier: 'hard', sinceWeek: '2026-W45', emoji: '👑', icon: 'crown-outline', target: 3, value: (games) => count(games, (game) => isPerfect(game) && isHardDifficulty(game)) },
  { id: 'week_challenge_10_days_5', family: 'challenge', tier: 'hard', sinceWeek: '2026-W45', emoji: '🥇', icon: 'bullseye', target: 5, value: (games) => distinct(games.filter(isChallengeOf10).map((game) => game.dailyKey)) },
]

// ---------- Periods (Paris time, like dailyKey.js, which can't be imported here: it reads the server clock) ----------

const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
const DAY_MS = 24 * 60 * 60 * 1000

// '2026-10-19'
export const missionDayAt = (time) => dayFormatter.format(new Date(time))

const dayTime = (day) => Date.parse(`${day}T00:00:00Z`)
const dayOf = (time) => new Date(time).toISOString().slice(0, 10)

// ISO week of a day: '2026-W43' (weeks start on Monday; the week of January 4th is the first).
export function weekKeyOf(day) {
  const time = dayTime(day)
  const weekday = (new Date(time).getUTCDay() + 6) % 7
  const thursday = new Date(time + (3 - weekday) * DAY_MS)
  const year = thursday.getUTCFullYear()
  const week = 1 + Math.floor((thursday - Date.UTC(year, 0, 1)) / DAY_MS / 7)
  return `${year}-W${String(week).padStart(2, '0')}`
}

// The 7 days of the week of `day`, Monday first.
export function weekDays(day) {
  const time = dayTime(day)
  const monday = time - ((new Date(time).getUTCDay() + 6) % 7) * DAY_MS
  return Array.from({ length: 7 }, (_, index) => dayOf(monday + index * DAY_MS))
}

// The instant (ms) Paris time reads 00:00 on `day`: Paris is UTC+1 or UTC+2, and DST changes at night, never at midnight.
function parisMidnight(day) {
  const previous = missionDayAt(dayTime(day) - 12 * 60 * 60 * 1000)
  for (const hours of [1, 2]) {
    const time = dayTime(day) - hours * 60 * 60 * 1000
    if (missionDayAt(time) === day && missionDayAt(time - 1) === previous) return time
  }
  return dayTime(day) - 60 * 60 * 1000
}

/** Time left, in ms, before the next missions at `now`: { daily: next Paris midnight, weekly: next Monday 00:00 Paris }. */
export function missionResetsIn(now) {
  const day = missionDayAt(now)
  const weekday = (new Date(dayTime(day)).getUTCDay() + 6) % 7
  return {
    daily: parisMidnight(dayOf(dayTime(day) + DAY_MS)) - now,
    weekly: parisMidnight(dayOf(dayTime(day) + (7 - weekday) * DAY_MS)) - now,
  }
}

// ---------- Missions of a period ----------

function seedOf(text) {
  let hash = 2166136261
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619)
  return hash >>> 0
}

// The first `size` missions of `shuffled` whose family isn't in `families` yet (which gets the families taken).
function pickDistinctFamilies(shuffled, size, families) {
  const picked = []
  for (const mission of shuffled) {
    if (picked.length === size) break
    if (families.has(mission.family)) continue
    families.add(mission.family)
    picked.push(mission)
  }
  return picked
}

// The missions that can be drawn: none about a hidden game
const drawable = (pool, week = null) =>
  pool.filter(
    (mission) =>
      !isGameHidden(mission.game) && !(week && ((mission.sinceWeek && week < mission.sinceWeek) || (mission.untilWeek && week >= mission.untilWeek))),
  )

export const dailyMissions = (day) => pickDistinctFamilies(seededShuffle(drawable(DAILY_POOL), seedOf(`missions:day:${day}`)), DAILY_MISSIONS, new Set())

// Each tier is shuffled with its own seed. The hard tier is drawn first, then medium, then easy, each skipping the
// families already taken; the missions come in the order easy, medium, hard.
export function weeklyMissions(week) {
  const families = new Set()
  const drawn = {}
  for (const tier of Object.keys(WEEKLY_MISSIONS_BY_TIER).reverse()) {
    const shuffled = seededShuffle(
      drawable(WEEKLY_POOL, week).filter((mission) => mission.tier === tier),
      seedOf(`missions:week:${week}:${tier}`),
    )
    drawn[tier] = pickDistinctFamilies(shuffled, WEEKLY_MISSIONS_BY_TIER[tier], families)
  }
  return Object.keys(WEEKLY_MISSIONS_BY_TIER).flatMap((tier) => drawn[tier])
}

// Games of the history with their day: `playedAt` in ms (fromSnapshot in gameHistory.js), Firestore Timestamps too.
const playedTime = (game) => (typeof game.playedAt === 'number' ? game.playedAt : game.playedAt?.toMillis?.())

/**
 * Missions of the day and week of `now` with their progress from `games` (any order, may hold older games):
 * { day, week, daily: [{ mission, progress, done }], weekly: [...], todayGames, todayTypes: [gameType] (the game types played today), dailies: dailiesProgress() }.
 */
export function missionsAt(games, now) {
  const day = missionDayAt(now)
  const week = weekKeyOf(day)
  const days = new Set(weekDays(day))
  const dated = games.map((game) => ({ game, day: Number.isFinite(playedTime(game)) ? missionDayAt(playedTime(game)) : null }))
  const ofWeek = dated.filter((entry) => days.has(entry.day)).map((entry) => entry.game)
  const ofDay = dated.filter((entry) => entry.day === day).map((entry) => entry.game)
  const withProgress = (games) => (mission) => {
    const progress = Math.min(mission.target, mission.value(games))
    return { mission, progress, done: progress >= mission.target }
  }
  return {
    day,
    week,
    daily: dailyMissions(day).map(withProgress(ofDay)),
    weekly: weeklyMissions(week).map(withProgress(ofWeek)),
    todayGames: ofDay.length,
    todayTypes: [...new Set(ofDay.map((game) => game.gameType))],
    dailies: dailiesProgress(games, day),
  }
}

// ---------- Dailies of the day and streak ----------

// Of the 12 questions of the Daily Challenge, the answers right it takes to win it.
export const CHALLENGE_WON_SCORE = 8
// Dailies won for the middle tier (DAILY_TIERS).
export const DAILIES_WON_MIN = 3

/**
 * Whether a daily game of the history was won. The history's `solved` isn't always a result: the Daily Challenge
 * records `solved: true` on every finished game, so it is won from CHALLENGE_WON_SCORE good answers. Voyage Voyage
 * records it too, but only ends when the path is found (there is no losing it), so its `solved` is honest. Border
 * Guess and Country Clue record whether the country was found, the Country of the Day whether all 4 steps were found,
 * the Ranking whether it scored.
 */
export function isDailyWon(game) {
  if (game.gameType === GAME_TYPES.DAILY_CHALLENGE) return game.score >= CHALLENGE_WON_SCORE
  return game.solved === true
}

// A daily of `day`, played that day. dailyKey is written by the player but playedAt is the server's time (rules), so a
// made-up dailyKey can't fill the days of a streak or pay another day's dailies. A game not synced yet (no playedAt,
// on the clients only) is taken at its word.
function isDailyOf(game, day) {
  if (!isDaily(game) || game.dailyKey !== day) return false
  const time = playedTime(game)
  return !Number.isFinite(time) || missionDayAt(time) === day
}

// The rewards of a day's dailies, in the order they are paid: `reached` reads { played, won, total } (distinct dailies).
export const DAILY_TIERS = [
  { id: 'dailies_all', fragments: DAILIES_ALL_FRAGMENTS, reached: ({ played, total }) => played >= total },
  { id: 'dailies_won_3', fragments: DAILIES_WON_FRAGMENTS[3], reached: ({ won }) => won >= DAILIES_WON_MIN },
  { id: 'dailies_won_all', fragments: DAILIES_WON_FRAGMENTS.all, reached: ({ won, total }) => won >= total },
]

/**
 * The dailies of `day` ('2026-10-19', dailyTypesOn) in `games` (any day, any order): { day, total, played, won,
 * status: { [gameType]: 'won' | 'played' }, tiers: [{ id, fragments, done }] } with the dailies played and won (a game
 * counts for its dailyKey, once per game type; `status` leaves out the ones not played).
 */
export function dailiesProgress(games, day) {
  const types = dailyTypesOn(day)
  const ofDay = games.filter((game) => isDailyOf(game, day) && types.includes(game.gameType))
  const counts = {
    played: distinct(ofDay.map((game) => game.gameType)),
    won: distinct(ofDay.filter(isDailyWon).map((game) => game.gameType)),
    total: types.length,
  }
  const status = {}
  for (const game of ofDay) {
    if (status[game.gameType] !== 'won') status[game.gameType] = isDailyWon(game) ? 'won' : 'played'
  }
  return {
    day,
    ...counts,
    status,
    tiers: DAILY_TIERS.map(({ id, fragments, reached }) => ({ id, fragments, done: counts.total > 0 && reached(counts) })),
  }
}

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

// The days with a daily played ('daily' mode, like computeStreaks in profileStats.js; on its own day, isDailyOf),
// sorted and without repeats.
export const dailyDays = (games) =>
  [...new Set(games.filter((game) => DAY_KEY.test(game.dailyKey) && isDailyOf(game, game.dailyKey)).map((game) => game.dailyKey))].sort()

/** The streak ending on the last of `days`: { day, count }, or null without any day. */
export function streakFromDays(days) {
  const sorted = [...new Set(days)].sort()
  if (sorted.length === 0) return null
  let count = 0
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    if (index < sorted.length - 1 && previousDayKey(sorted[index + 1]) !== sorted[index]) break
    count += 1
  }
  return { day: sorted[sorted.length - 1], count }
}

/** The streak of a player who has no stored one, from their history: the one ending on the last day before `today`. Pays nothing. */
export const seedStreak = (games, today) => streakFromDays(dailyDays(games).filter((day) => day < today)) ?? { day: null, count: 0 }

/**
 * Counts the days of `days` after the `streak` ({ day, count }, null when none) up to `today`, in order: the day after
 * the streak's last one makes it longer, any other starts it again at 1. Returns the new streak and the rewards of the
 * milestones reached: { streak, rewards: [{ kind: 'streak', fragments, streak: count }] }.
 */
export function advanceStreak(streak, days, today) {
  let current = streak ?? { day: null, count: 0 }
  const rewards = []
  for (const day of [...new Set(days)].sort()) {
    if (day > today || (current.day && day <= current.day)) continue
    const count = current.day && previousDayKey(day) === current.day ? current.count + 1 : 1
    current = { day, count }
    const fragments = streakFragments(count)
    if (fragments > 0) rewards.push({ kind: 'streak', fragments, streak: count })
  }
  return { streak: current, rewards }
}

/** Length of the streak on `today`: still alive when it ended today or yesterday (today's dailies may not be played yet), else 0. */
export const streakNow = (streak, today) => (streak?.day && (streak.day === today || previousDayKey(today) === streak.day) ? streak.count : 0)

/** The next day of a streak of `count` days that pays: { count, fragments }. */
export function nextStreakReward(count) {
  for (let next = Math.max(0, count) + 1; ; next += 1) {
    const fragments = streakFragments(next)
    if (fragments > 0) return { count: next, fragments }
  }
}

// ---------- XP state (users/{uid}.xp, written by the server only) ----------
//   { total, level, day, dayMissions: [ids paid today, BONUS_ID], dayGames: games paid today,
//     dayRewards: [DAILY_TIERS ids paid today], week, weekMissions: [ids paid this week, BONUS_ID],
//     streak: { day: last day counted | null, count: days in a row ending on it } | null before the server sets it }

// XP from level n to n + 1.
export const levelCost = (level) => LEVEL_BASE + LEVEL_STEP * (level - 1)

/** Level from total XP: { level, into: XP earned in this level, needed: XP of this level }. Level 1 at 0 XP. */
export function levelOf(total) {
  let level = 1
  let rest = Math.max(0, Math.floor(total ?? 0))
  while (rest >= levelCost(level)) {
    rest -= levelCost(level)
    level += 1
  }
  return { level, into: rest, needed: levelCost(level) }
}

const idList = (value) => (Array.isArray(value) ? value.filter((id) => typeof id === 'string') : [])

// users/{uid}.xp.streak read safely: null when the server never set it.
function readStreak(raw) {
  if (!raw || typeof raw !== 'object') return null
  const day = DAY_KEY.test(raw.day) ? raw.day : null
  return { day, count: day && Number.isInteger(raw.count) && raw.count > 0 ? raw.count : 0 }
}

/** users/{uid}.xp read safely (any document, even without it), as it stands on `day` / `week`. */
export function readXp(data, day, week) {
  const raw = data?.xp ?? {}
  const total = Number.isFinite(raw.total) && raw.total > 0 ? Math.floor(raw.total) : 0
  const sameDay = raw.day === day
  const sameWeek = raw.week === week
  return {
    total,
    ...levelOf(total),
    day,
    dayMissions: sameDay ? idList(raw.dayMissions) : [],
    dayGames: sameDay && Number.isInteger(raw.dayGames) ? raw.dayGames : 0,
    dayRewards: sameDay ? idList(raw.dayRewards) : [],
    week,
    weekMissions: sameWeek ? idList(raw.weekMissions) : [],
    streak: readStreak(raw.streak),
  }
}

/**
 * What `games` earn on top of the `state` already paid (readXp at `now`): { gained, fragments, sources, seals, rewards, state } with
 * the new state to store, `seals` earned by the weekly bonus and by the multiples of LEVEL_SEAL_EVERY levels crossed,
 * `fragments` earned by the missions, bonuses, levels, dailies and streak newly paid, `rewards` the
 * detail of the last two ([{ kind: 'dailies_all' | 'dailies_won_3' | 'dailies_won_all' | 'streak', fragments,
 * streak?: days }]), `sources` the fragments of the missions (bonuses included) and of the levels ({ missions, levels }),
 * and `levelUp` when the level went up. Missions done but already paid pay nothing. A player with no
 * stored streak (state.streak null) should be given seedStreak() first (the server does), which pays nothing.
 */
export function grantXp(state, games, now) {
  const progress = missionsAt(games, now)
  let gained = 0
  let fragments = 0
  let missionFragments = 0
  const pay = (paid, entries, rewardOf, bonusXp, bonusFragments) => {
    const next = [...paid]
    for (const { mission, done } of entries) {
      if (done && !next.includes(mission.id)) {
        next.push(mission.id)
        const reward = rewardOf(mission)
        gained += reward.xp
        missionFragments += reward.fragments
      }
    }
    if (entries.every((entry) => entry.done) && !next.includes(BONUS_ID)) {
      next.push(BONUS_ID)
      gained += bonusXp
      missionFragments += bonusFragments
    }
    return next
  }
  const dailyReward = { xp: DAILY_MISSION_XP, fragments: DAILY_MISSION_FRAGMENTS }
  const dayMissions = pay(state.dayMissions, progress.daily, () => dailyReward, DAILY_BONUS_XP, DAILY_BONUS_FRAGMENTS)
  const weekMissions = pay(state.weekMissions, progress.weekly, (mission) => WEEKLY_TIERS[mission.tier], WEEKLY_BONUS_XP, WEEKLY_BONUS_FRAGMENTS)
  const dayGames = Math.max(state.dayGames, Math.min(GAMES_PER_DAY, progress.todayGames))
  gained += (dayGames - state.dayGames) * GAME_XP
  const total = state.total + gained
  const { level } = levelOf(total)
  // state.level is levelOf(stored total) (readXp), so each level gained is paid once.
  const levelFragments = (level - state.level) * LEVEL_UP_FRAGMENTS
  fragments += missionFragments + levelFragments
  const seals =
    (!state.weekMissions.includes(BONUS_ID) && weekMissions.includes(BONUS_ID) ? WEEKLY_BONUS_SEALS : 0) +
    Math.floor(level / LEVEL_SEAL_EVERY) -
    Math.floor(state.level / LEVEL_SEAL_EVERY)

  const rewards = []
  const dayRewards = [...state.dayRewards]
  for (const { id, fragments: tierFragments, done } of progress.dailies.tiers) {
    if (!done || dayRewards.includes(id)) continue
    dayRewards.push(id)
    rewards.push({ kind: id, fragments: tierFragments })
  }
  const { streak, rewards: streakRewards } = advanceStreak(state.streak, dailyDays(games), progress.day)
  rewards.push(...streakRewards)
  fragments += rewards.reduce((sum, reward) => sum + reward.fragments, 0)
  return {
    gained,
    fragments,
    sources: { missions: missionFragments, levels: levelFragments },
    seals,
    rewards,
    levelUp: level > state.level,
    state: { total, level, day: progress.day, dayMissions, dayGames, dayRewards, week: progress.week, weekMissions, streak },
  }
}
