import { describe, it, expect } from 'vitest'
import { COUNTRY_OF_DAY_SINCE, DAILY_GAME_TYPES, computeStats, computeStreaks, dailyTypesOn, formatPlayTime, previousDayKey, withLifetimeTotals, withStoredStreak } from './profileStats'
import { computeAchievements } from './achievements'
import { splitFriendships } from './friends'

describe('previousDayKey', () => {
  it('crosses months and years', () => {
    expect(previousDayKey('2026-03-01')).toBe('2026-02-28')
    expect(previousDayKey('2026-01-01')).toBe('2025-12-31')
  })
})

describe('dailyTypesOn', () => {
  it('lists the dailies there were on a day: the Daily Challenge from its first day', () => {
    expect(DAILY_GAME_TYPES[0]).toBe('DAILY_CHALLENGE')
    const withQuiz = ['DAILY_CHALLENGE', 'BORDER_GUESS', 'COUNTRY_CLUE', 'VOYAGE_VOYAGE', 'RANKING', 'QUIZ']
    expect(dailyTypesOn('2026-10-15')).toEqual(withQuiz.filter((type) => type !== 'DAILY_CHALLENGE'))
    expect(dailyTypesOn('2026-10-16')).toEqual(withQuiz)
  })

  it('swaps the Geo Quiz for the Country of the Day on its first day', () => {
    expect(DAILY_GAME_TYPES).toContain('COUNTRY_OF_DAY')
    expect(DAILY_GAME_TYPES).not.toContain('QUIZ')
    expect(dailyTypesOn(previousDayKey(COUNTRY_OF_DAY_SINCE))).toContain('QUIZ')
    expect(dailyTypesOn(previousDayKey(COUNTRY_OF_DAY_SINCE))).not.toContain('COUNTRY_OF_DAY')
    expect(dailyTypesOn(COUNTRY_OF_DAY_SINCE)).toEqual(DAILY_GAME_TYPES)
    expect(dailyTypesOn('2027-01-01')).toEqual(DAILY_GAME_TYPES)
  })
})

describe('computeStreaks', () => {
  it('counts the best run and the current one ending today', () => {
    const keys = ['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-05', '2026-10-06', '2026-10-07']
    expect(computeStreaks(keys, '2026-10-07')).toEqual({ current: 3, best: 3 })
  })

  it('keeps the current streak alive until today is played', () => {
    expect(computeStreaks(['2026-10-05', '2026-10-06'], '2026-10-07')).toEqual({ current: 2, best: 2 })
  })

  it('breaks the current streak after a missed day', () => {
    expect(computeStreaks(['2026-10-04', '2026-10-05'], '2026-10-07')).toEqual({ current: 0, best: 2 })
  })

  it('ignores several games on the same day', () => {
    expect(computeStreaks(['2026-10-07', '2026-10-07', '2026-10-06'], '2026-10-07')).toEqual({ current: 2, best: 2 })
  })

  it('handles no games', () => {
    expect(computeStreaks([], '2026-10-07')).toEqual({ current: 0, best: 0 })
  })
})

const at = (iso) => Date.parse(iso)

const games = [
  { gameType: 'FLAGS', mode: 'standard', score: 120, found: 30, total: 40, elapsedTime: 90000, difficulty: 'Moyen', playedAt: at('2026-10-07T10:00:00Z') },
  { gameType: 'FLAGS', mode: 'standard', score: 200, found: 45, total: 50, elapsedTime: 120000, difficulty: 'Hardcore', playedAt: at('2026-10-06T10:00:00Z') },
  { gameType: 'BORDER_GUESS', mode: 'daily', dailyKey: '2026-10-07', solved: true, attempts: 3, elapsedTime: 30000, playedAt: at('2026-10-07T09:00:00Z') },
  { gameType: 'BORDER_GUESS', mode: 'daily', dailyKey: '2026-10-06', solved: true, attempts: 1, elapsedTime: 10000, playedAt: at('2026-10-06T09:00:00Z') },
  { gameType: 'QUIZ', mode: 'daily', dailyKey: '2026-10-07', solved: false, attempts: 5, playedAt: at('2026-10-07T08:00:00Z') },
]

describe('computeStats', () => {
  const stats = computeStats(games, '2026-10-07')

  it('sums games, time and countries', () => {
    expect(stats.total).toBe(5)
    expect(stats.totalTime).toBe(250000)
    expect(stats.countriesFound).toBe(75)
    expect(stats.daysPlayed).toBe(2)
  })

  it('keeps the best score and the fewest attempts of solved games', () => {
    expect(stats.byGame.FLAGS).toMatchObject({ played: 2, bestScore: 200 })
    expect(stats.byGame.BORDER_GUESS).toMatchObject({ played: 2, wins: 2, dailies: 2, bestAttempts: 1 })
    expect(stats.byGame.QUIZ).toMatchObject({ played: 1, wins: 0, bestAttempts: null })
  })

  it('tracks dailies, today and the streak', () => {
    expect(stats.dailyPlayed).toBe(3)
    expect(stats.dailyWins).toBe(2)
    expect(Object.keys(stats.todayDaily).sort()).toEqual(['BORDER_GUESS', 'QUIZ'])
    expect(stats.streak).toEqual({ current: 2, best: 2 })
    expect(stats.favoriteGame).toBe('FLAGS')
  })
})

describe('computeAchievements', () => {
  it('unlocks from the history and reports progress', () => {
    const stats = computeStats(games, '2026-10-07')
    const list = computeAchievements({ stats, games, friendsCount: 0 })
    const byId = Object.fromEntries(list.map((item) => [item.id, item]))
    expect(byId.first_game.unlocked).toBe(true)
    expect(byId.first_try.unlocked).toBe(true)
    expect(byId.hardcore.unlocked).toBe(true)
    expect(byId.friend.unlocked).toBe(false)
    expect(byId.daily_sweep.progress).toBe(2)
    expect(byId.games_50).toMatchObject({ progress: 5, unlocked: false })
    expect(list[0].unlocked).toBe(true)
  })
})

describe('formatPlayTime', () => {
  it('formats hours, minutes and seconds', () => {
    expect(formatPlayTime(2 * 3600000 + 5 * 60000)).toBe('2 h 05')
    expect(formatPlayTime(12 * 60000)).toBe('12 min')
    expect(formatPlayTime(45000)).toBe('45 s')
  })
})

describe('splitFriendships', () => {
  it('sorts friendships into friends, incoming and outgoing requests', () => {
    const docs = [
      { id: 'a_me', users: ['a', 'me'], usernames: { a: 'Zoé', me: 'Moi' }, requester: 'a', status: 'pending' },
      { id: 'b_me', users: ['b', 'me'], usernames: { b: 'Bob', me: 'Moi' }, requester: 'me', status: 'pending' },
      { id: 'c_me', users: ['c', 'me'], usernames: { c: 'Alice', me: 'Moi' }, requester: 'c', status: 'accepted' },
    ]
    expect(splitFriendships(docs, 'me').map(({ uid, username, status }) => [uid, username, status])).toEqual([
      ['c', 'Alice', 'friend'],
      ['b', 'Bob', 'outgoing'],
      ['a', 'Zoé', 'incoming'],
    ])
  })
})

describe('withStoredStreak', () => {
  it('takes the server streak when the history is too short to see its start', () => {
    expect(withStoredStreak({ current: 31, best: 31 }, 36)).toEqual({ current: 36, best: 36 })
  })

  it('keeps the history when the server has not counted a game just played', () => {
    expect(withStoredStreak({ current: 5, best: 12 }, 4)).toEqual({ current: 5, best: 12 })
  })

  it('keeps the history without a stored streak', () => {
    expect(withStoredStreak({ current: 0, best: 9 }, undefined)).toEqual({ current: 0, best: 9 })
  })
})

describe('withLifetimeTotals', () => {
  const stats = { total: 300, totalTime: 1000, countriesFound: 50, daysPlayed: 10, dailyWins: 3 }

  it('takes the whole history and the stored days over the cut history', () => {
    expect(withLifetimeTotals(stats, { games: 812, time: 5000, found: 420 }, { days: 41 })).toEqual({
      total: 812,
      totalTime: 5000,
      countriesFound: 420,
      daysPlayed: 41,
      dailyWins: 3,
    })
  })

  it('keeps the history values when the totals are missing or behind', () => {
    expect(withLifetimeTotals(stats, null, null)).toEqual(stats)
    expect(withLifetimeTotals(stats, { games: 299, time: 0, found: 0 }, { days: 9 })).toEqual(stats)
  })
})
