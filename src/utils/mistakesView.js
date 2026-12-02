// What the "Mes erreurs" screens (website and app) share: the game name of each mode, the ISO code of a country
// (the notebook stores ADMIN names), the colour tone of a card and the date of the last miss.
import { GAME_TYPES } from './gameTypes'
import countries from '../data/countriesWithDifficulty_FR.json'

const GAME_KEYS = {
  [GAME_TYPES.PLACEMENT]: 'placement',
  [GAME_TYPES.HARDCORE]: 'hardcore',
  [GAME_TYPES.FLAGS]: 'flags',
  [GAME_TYPES.MISSING_FLAG]: 'missing_flag',
  [GAME_TYPES.CAPITALS]: 'capitals',
  [GAME_TYPES.BORDER_GUESS]: 'border_guess',
  [GAME_TYPES.SURVIVAL]: 'survival',
}

/** Translation key of a mode's game name. */
export const modeTitleKey = (mode) => `games.${GAME_KEYS[mode]}.title`

const isoByAdmin = new Map(countries.features.map(({ properties }) => [properties.ADMIN, properties.ISO_A2]))

/** ISO_A2 of a country stored by its ADMIN name, or null. */
export const isoOf = (admin) => isoByAdmin.get(admin) || null

/** How alarming a card looks: 'danger' from 4 misses, 'warning' from 2, else 'accent'. */
export const toneOf = (misses) => (misses >= 4 ? 'danger' : misses >= 2 ? 'warning' : 'accent')

const DAY = 24 * 60 * 60 * 1000

/** "today", "yesterday", "3 days ago", then a short date from a month on. */
export function lastMissLabel(timestamp, language, now = Date.now()) {
  if (!timestamp) return ''
  const days = Math.max(0, Math.floor((now - timestamp) / DAY))
  if (days >= 30) return new Date(timestamp).toLocaleDateString(language, { day: 'numeric', month: 'short' })
  return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(-days, 'day')
}

/** The home card "À revoir" appears from this many countries to review. */
export const REVIEW_CARD_MIN = 5

/** The mode with the most countries to review, in display order on a tie: { mode, count } (count 0 when empty). */
export function topMistakeMode(counts, modes) {
  let top = { mode: modes[0], count: 0 }
  for (const mode of modes) if ((counts[mode] ?? 0) > top.count) top = { mode, count: counts[mode] }
  return top
}
