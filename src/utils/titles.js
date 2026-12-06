// Player titles: a chip shown next to the username (leaderboards, profile), picked by the player among the titles they
// hold. Shared by the website, the app and the admin script, so it imports nothing (no Firebase client).
//
// Every title says how it is held (`unlock`):
// - grant: granted by the admin (scripts/grantTitle.mjs) into users/{uid}.titles, which only the server writes.
// - level: from that player level (users/{uid}.xp.level, written by the server only).
// - league: from that many weeks won in the league (users/{uid}.league.wins, written by the server only).
// - achievement: from that achievement (achievements.js). Achievements are computed on the player's own device, so
//   the titles they give are kept in users/{uid}.earnedTitles, written by the player (badges.js: syncBadges). Like the
//   badges, a courtesy and not a proof. Once earned, a title stays, even when the game that earned it leaves the
//   capped history.
// users/{uid}.title: the id worn. firestore.rules (validTitle) checks the account holds it; titleLevel, titleWins and
// achievementTitles there list the same titles as this catalog (titles.test.js checks it).
//
// The chip is a gradient pill (`from` to `to`) with a white disc holding `symbol` in `discColor`, colored by rarity.
// `label`: a proper noun, the same in every language; otherwise the name is translated under `titles.<id>`.

export const RARITIES = {
  common: { from: '#9a5a2c', to: '#c98549', discColor: '#8a4f25' },
  rare: { from: '#2f6fd6', to: '#3fa8e8', discColor: '#2a62bd' },
  epic: { from: '#b0378f', to: '#e0569b', discColor: '#9c2f7f' },
  legend: { from: '#c7871a', to: '#f0b532', discColor: '#a86f10' },
  exclusive: { from: '#6d4bff', to: '#2f8cff', discColor: '#4b36d9' },
}
export const RARITY_ORDER = ['exclusive', 'legend', 'epic', 'rare', 'common']

const grant = { kind: 'grant' }
const level = (value) => ({ kind: 'level', level: value })
const league = (wins) => ({ kind: 'league', wins })
const achievement = (id) => ({ kind: 'achievement', achievement: id })

const CATALOG = [
  { id: 'alpha', label: 'Alpha', rarity: 'exclusive', symbol: 'α', unlock: grant },

  // Player level
  { id: 'apprentice', rarity: 'common', symbol: '✦', unlock: level(5) },
  { id: 'traveler', rarity: 'rare', symbol: '➶', unlock: level(10) },
  { id: 'adventurer', rarity: 'epic', symbol: '▲', unlock: level(20) },
  { id: 'veteran', rarity: 'legend', symbol: '✪', unlock: level(30) },
  { id: 'living_atlas', rarity: 'legend', symbol: 'Ω', unlock: level(50) },

  // League
  { id: 'champion', rarity: 'epic', symbol: '♛', unlock: league(1) },
  { id: 'dynasty', rarity: 'legend', symbol: '♛', unlock: league(5) },

  // Achievements
  { id: 'night_owl', rarity: 'common', symbol: '☾', unlock: achievement('night_owl') },
  { id: 'early_bird', rarity: 'common', symbol: '◒', unlock: achievement('early_bird') },
  { id: 'marathoner', rarity: 'rare', symbol: '»', unlock: achievement('marathon') },
  { id: 'explorer', rarity: 'rare', symbol: '◎', unlock: achievement('explorer') },
  { id: 'cartographer', rarity: 'rare', symbol: '⌖', unlock: achievement('cartographer') },
  { id: 'vexillologist', rarity: 'rare', symbol: '⚑', unlock: achievement('vexillologist') },
  { id: 'diplomat', rarity: 'rare', symbol: '◆', unlock: achievement('capital_expert') },
  { id: 'regular', rarity: 'rare', symbol: '◷', unlock: achievement('streak_7') },
  { id: 'addict', rarity: 'epic', symbol: '∞', unlock: achievement('games_250') },
  { id: 'sharpshooter', rarity: 'epic', symbol: '⊕', unlock: achievement('sharp_5') },
  { id: 'statistician', rarity: 'epic', symbol: 'Σ', unlock: achievement('perfect_ranking') },
  { id: 'daily_master', rarity: 'epic', symbol: '☼', unlock: achievement('sweep_7') },
  { id: 'daredevil', rarity: 'epic', symbol: '✠', unlock: achievement('hardcore') },
  { id: 'tightrope', rarity: 'epic', symbol: '1', unlock: achievement('survival_one_life') },
  { id: 'socialite', rarity: 'epic', symbol: '⁂', unlock: achievement('multi_25') },
  { id: 'impossible', rarity: 'epic', symbol: '∅', unlock: achievement('impossible_trio') },
  { id: 'unstoppable', rarity: 'legend', symbol: '✹', unlock: achievement('streak_30') },
  { id: 'centurion', rarity: 'legend', symbol: 'C', unlock: achievement('daily_wins_100') },
  { id: 'faithful', rarity: 'legend', symbol: '❦', unlock: achievement('country_of_day_100') },
  { id: 'globetrotter', rarity: 'legend', symbol: '◍', unlock: achievement('globetrotter') },
  { id: 'master', rarity: 'legend', symbol: 'M', unlock: achievement('master') },
  { id: 'survivor', rarity: 'legend', symbol: '✚', unlock: achievement('survival_50') },
  { id: 'untouchable', rarity: 'legend', symbol: '☗', unlock: achievement('hardcore_trio') },
  { id: 'world_champion', rarity: 'legend', symbol: '★', unlock: achievement('world_champion') },
  { id: 'collector', rarity: 'legend', symbol: '❖', unlock: achievement('mythic') },
  { id: 'living_memory', rarity: 'legend', symbol: 'Ψ', unlock: achievement('legend_master') },
  { id: 'perfectionist', label: 'GOAT', rarity: 'legend', symbol: '◆', unlock: achievement('perfect_records') },
]

export const TITLES = CATALOG.map((title) => ({ ...RARITIES[title.rarity], ...title }))

export const TITLES_BY_ID = Object.fromEntries(TITLES.map((title) => [title.id, title]))

// The titles given by achievements, and the achievement each comes from.
export const ACHIEVEMENT_TITLES = TITLES.filter((title) => title.unlock.kind === 'achievement')

export const MAX_EARNED_TITLES = 40

const knownIds = (raw, accept) => (Array.isArray(raw) ? raw.filter((id) => typeof id === 'string' && accept(TITLES_BY_ID[id])) : [])

// The granted title ids of a users/{uid} document that the catalog knows (an unknown one comes from a newer version).
export function readTitles(data) {
  return knownIds(data?.titles, Boolean)
}

// The achievement titles a users/{uid} document earned (users/{uid}.earnedTitles).
export function readEarnedTitles(data) {
  return knownIds(data?.earnedTitles, (title) => title?.unlock.kind === 'achievement').slice(0, MAX_EARNED_TITLES)
}

// What a users/{uid} document holds for the titles: { titles, earned, level, wins }.
export function titleProgress(data) {
  const level = data?.xp?.level
  const wins = data?.league?.wins
  return {
    titles: readTitles(data),
    earned: readEarnedTitles(data),
    level: Number.isInteger(level) && level > 0 ? level : 1,
    wins: Number.isInteger(wins) && wins > 0 ? wins : 0,
  }
}

// Whether `progress` (titleProgress) holds `title`.
export function holdsTitle(title, progress) {
  switch (title?.unlock.kind) {
    case 'grant':
      return progress.titles.includes(title.id)
    case 'level':
      return progress.level >= title.unlock.level
    case 'league':
      return progress.wins >= title.unlock.wins
    case 'achievement':
      return progress.earned.includes(title.id)
    default:
      return false
  }
}

// The ids of the titles a users/{uid} document holds, in catalog order.
export const heldTitles = (data) => {
  const progress = titleProgress(data)
  return TITLES.filter((title) => holdsTitle(title, progress)).map((title) => title.id)
}

// The achievement title ids that a computeAchievements() list unlocks.
export function earnedTitleIds(achievements) {
  const unlocked = new Set(achievements.filter((item) => item.unlocked).map((item) => item.id))
  return ACHIEVEMENT_TITLES.filter((title) => unlocked.has(title.unlock.achievement)).map((title) => title.id)
}

// The name of a title in the reader's language.
export const titleLabel = (t, title) => title.label ?? t(`titles.${title.id}`)

// How a title is unlocked, for a locked one in the picker.
export function titleUnlockLabel(t, title) {
  switch (title.unlock.kind) {
    case 'level':
      return t('decorations.title_level', { level: title.unlock.level })
    case 'league':
      return t('decorations.title_league', { count: title.unlock.wins })
    case 'achievement':
      return t('decorations.title_achievement', { name: t(`achievements.${title.unlock.achievement}.title`) })
    default:
      return t('decorations.alpha_only')
  }
}
