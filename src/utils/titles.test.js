import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ACHIEVEMENTS } from './achievements'
import { readTitle } from './decorations'
import {
  ACHIEVEMENT_TITLES,
  RARITIES,
  TITLES,
  TITLES_BY_ID,
  earnedTitleIds,
  heldTitles,
  holdsTitle,
  readEarnedTitles,
  titleLabel,
  titleProgress,
} from './titles'

const rules = readFileSync('firestore.rules', 'utf8')
const ruleMap = (name) =>
  Object.fromEntries([...rules.match(new RegExp(`function ${name}\\(id\\) \\{\\s*return \\{([^}]*)\\}`))[1].matchAll(/'([^']+)':\s*(\d+)/g)].map(([, id, n]) => [id, Number(n)]))
const catalogOf = (kind, key) => Object.fromEntries(TITLES.filter((title) => title.unlock.kind === kind).map((title) => [title.id, title.unlock[key]]))

describe('titles catalog', () => {
  it('has unique ids, a known rarity and a symbol for every title', () => {
    expect(new Set(TITLES.map((title) => title.id)).size).toBe(TITLES.length)
    for (const title of TITLES) {
      expect(RARITIES[title.rarity]).toBeTruthy()
      expect(title.from && title.to && title.discColor && title.symbol).toBeTruthy()
    }
  })

  it('gives each achievement title a real achievement, once', () => {
    const ids = new Set(ACHIEVEMENTS.map((item) => item.id))
    for (const title of ACHIEVEMENT_TITLES) expect(ids.has(title.unlock.achievement)).toBe(true)
    expect(new Set(ACHIEVEMENT_TITLES.map((title) => title.unlock.achievement)).size).toBe(ACHIEVEMENT_TITLES.length)
  })

  it('has every translated title in every language', () => {
    for (const language of ['fr', 'en', 'de', 'es', 'it', 'nl', 'pt', 'ru', 'uk']) {
      const locale = JSON.parse(readFileSync(`src/i18n/locales/${language}.json`, 'utf8'))
      for (const title of TITLES.filter((item) => !item.label)) expect(locale.titles?.[title.id], `${language} ${title.id}`).toBeTruthy()
    }
  })

  it('has the same titles as firestore.rules', () => {
    expect(ruleMap('titleLevel')).toEqual(catalogOf('level', 'level'))
    expect(ruleMap('titleWins')).toEqual(catalogOf('league', 'wins'))
    const inRules = [...rules.match(/function achievementTitles\(\) \{\s*return \[([^\]]*)\]/)[1].matchAll(/'([^']+)'/g)].map(([, id]) => id)
    expect(inRules).toEqual(ACHIEVEMENT_TITLES.map((title) => title.id))
  })
})

describe('holding a title', () => {
  it('reads what a document holds, dropping what is unknown or malformed', () => {
    expect(titleProgress(null)).toEqual({ titles: [], earned: [], level: 1, wins: 0 })
    expect(titleProgress({ titles: ['alpha', 'x'], earnedTitles: ['master', 'alpha', 'x', 3], xp: { level: 12 }, league: { wins: 2 } })).toEqual({
      titles: ['alpha'],
      earned: ['master'],
      level: 12,
      wins: 2,
    })
    expect(readEarnedTitles({ earnedTitles: 'master' })).toEqual([])
  })

  it('holds a title by grant, level, league wins or achievement', () => {
    const progress = titleProgress({ titles: ['alpha'], earnedTitles: ['master'], xp: { level: 10 }, league: { wins: 1 } })
    expect(holdsTitle(TITLES_BY_ID.alpha, progress)).toBe(true)
    expect(holdsTitle(TITLES_BY_ID.traveler, progress)).toBe(true)
    expect(holdsTitle(TITLES_BY_ID.adventurer, progress)).toBe(false)
    expect(holdsTitle(TITLES_BY_ID.champion, progress)).toBe(true)
    expect(holdsTitle(TITLES_BY_ID.dynasty, progress)).toBe(false)
    expect(holdsTitle(TITLES_BY_ID.master, progress)).toBe(true)
    expect(holdsTitle(TITLES_BY_ID.survivor, progress)).toBe(false)
    expect(holdsTitle(undefined, progress)).toBe(false)
    expect(heldTitles({ xp: { level: 5 } })).toEqual(['apprentice'])
  })

  it('wears a title only while the account holds it', () => {
    expect(readTitle({ title: 'veteran', xp: { level: 30 } })).toBe('veteran')
    expect(readTitle({ title: 'veteran', xp: { level: 29 } })).toBe(null)
    expect(readTitle({ title: 'champion', league: { wins: 1 } })).toBe('champion')
    expect(readTitle({ title: 'master', earnedTitles: ['master'] })).toBe('master')
    expect(readTitle({ title: 'master' })).toBe(null)
  })

  it('lists the titles that unlocked achievements give', () => {
    const achievements = [
      { id: 'master', unlocked: true },
      { id: 'night_owl', unlocked: true },
      { id: 'survival_50', unlocked: false },
      { id: 'first_game', unlocked: true },
    ]
    expect(earnedTitleIds(achievements)).toEqual(['night_owl', 'master'])
  })

  it('names a title by its label or its translation', () => {
    const t = (key) => `t:${key}`
    expect(titleLabel(t, TITLES_BY_ID.alpha)).toBe('Alpha')
    expect(titleLabel(t, TITLES_BY_ID.master)).toBe('t:titles.master')
  })
})
