import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_DECORATION,
  FRAMES,
  NAME_COLORS,
  decorationStyle,
  avatarFlagName,
  flagImagePath,
  isDefaultDecoration,
  isUnlocked,
  readAvatarFlag,
  readDecoration,
  readTitle,
} from './decorations'
import { TITLES, readTitles } from './titles'

describe('decorations', () => {
  it('has unique ids and a default in each slot', () => {
    for (const items of [FRAMES, NAME_COLORS]) {
      expect(new Set(items.map((item) => item.id)).size).toBe(items.length)
    }
    expect(FRAMES.some((item) => item.id === DEFAULT_DECORATION.frame)).toBe(true)
    expect(NAME_COLORS.some((item) => item.id === DEFAULT_DECORATION.color)).toBe(true)
  })

  it('reads known ids and falls back to the default for anything else', () => {
    expect(readDecoration({ decoration: { frame: 'gold', color: 'sky' } })).toEqual({ frame: 'gold', color: 'sky', flag: null, title: null })
    expect(readDecoration({ decoration: { frame: 'unknown', color: 3 } })).toEqual(DEFAULT_DECORATION)
    expect(readDecoration({ decoration: 'gold' })).toEqual(DEFAULT_DECORATION)
    expect(readDecoration(undefined)).toEqual(DEFAULT_DECORATION)
  })

  it('reads the avatar flag only when it is in the collection', () => {
    expect(readAvatarFlag({ avatarFlag: 'FR', flags: { unlocked: ['FR', 'JP'] } })).toBe('FR')
    expect(readAvatarFlag({ avatarFlag: 'BR', flags: { unlocked: ['FR'] } })).toBe(null)
    expect(readAvatarFlag({ avatarFlag: 'FR' })).toBe(null)
    expect(readAvatarFlag({ avatarFlag: 3, flags: { unlocked: [3] } })).toBe(null)
    expect(readDecoration({ avatarFlag: 'JP', flags: { unlocked: ['JP'] } })).toEqual({ ...DEFAULT_DECORATION, flag: 'JP' })
  })

  it('resolves an owned historical avatar to its image and localized name', () => {
    expect(readAvatarFlag({ avatarFlag: 'ussr', historicalFlags: { unlocked: ['ussr'] } })).toBe('ussr')
    expect(readAvatarFlag({ avatarFlag: 'ussr', historicalFlags: { unlocked: ['qing'] } })).toBeNull()
    expect(flagImagePath('ussr')).toBe('/flags/historical/ussr.png')
    expect(avatarFlagName('ussr', 'fr')).toBe('Union soviétique')
  })

  it('gives what to draw', () => {
    expect(decorationStyle({ frame: 'gold', color: 'sky' })).toEqual({
      frame: { color: '#F5B83D', style: 'double' },
      nameColor: '#7AA2FF',
      flag: null,
      title: null,
    })
    expect(decorationStyle({ frame: 'none', color: 'default', flag: 'JP' }).flag).toBe('JP')
    expect(decorationStyle(DEFAULT_DECORATION)).toEqual({ frame: null, nameColor: null, flag: null, title: null })
    expect(decorationStyle(null)).toEqual({ frame: null, nameColor: null, flag: null, title: null })
    expect(isDefaultDecoration({ ...DEFAULT_DECORATION, flag: 'FR' })).toBe(false)
    expect(isDefaultDecoration(DEFAULT_DECORATION)).toBe(true)
    expect(isDefaultDecoration({ ...DEFAULT_DECORATION, title: 'alpha' })).toBe(false)
    expect(isDefaultDecoration({ frame: 'gold', color: 'default' })).toBe(false)
  })

  it('unlocks starter items for everyone, and level items from that level', () => {
    expect(FRAMES.filter((item) => item.unlock.kind === 'starter').every((item) => isUnlocked(item))).toBe(true)
    const levelItem = { id: 'x', unlock: { kind: 'level', level: 5 } }
    expect(isUnlocked(levelItem)).toBe(false)
    expect(isUnlocked(levelItem, { level: 4 })).toBe(false)
    expect(isUnlocked(levelItem, { level: 5 })).toBe(true)
    expect(isUnlocked({ id: 'y', unlock: { kind: 'mystery' } })).toBe(false)
  })

  it('has the same unlock levels as firestore.rules', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    const map = rules.match(/function decorationLevel\(id\) \{\s*return \{([^}]*)\}/)[1]
    const inRules = Object.fromEntries([...map.matchAll(/'([^']+)':\s*(\d+)/g)].map(([, id, level]) => [id, Number(level)]))
    const inCatalog = Object.fromEntries(
      [...FRAMES, ...NAME_COLORS].filter((item) => item.unlock.kind === 'level').map((item) => [item.id, item.unlock.level])
    )
    expect(inRules).toEqual(inCatalog)
  })

  it('has the same title lists as firestore.rules for the items unlocked by several titles', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    const map = rules.match(/function decorationTitles\(id\) \{\s*return \{([\s\S]*?)\}\.get/)[1]
    const inRules = Object.fromEntries(
      [...map.matchAll(/'([^']+)':\s*\[([^\]]*)\]/g)].map(([, id, list]) => [id, [...list.matchAll(/'([^']+)'/g)].map(([, title]) => title)])
    )
    const inCatalog = Object.fromEntries(
      [...FRAMES, ...NAME_COLORS].filter((item) => item.unlock.kind === 'titles').map((item) => [item.id, item.unlock.titles])
    )
    expect(inRules).toEqual(inCatalog)
  })

  it('unlocks the pantheon frame only with all four legend titles earned', () => {
    const pantheon = FRAMES.find((item) => item.id === 'pantheon')
    const all = ['perfectionist', 'world_champion', 'untouchable', 'living_memory']
    expect(isUnlocked(pantheon)).toBe(false)
    expect(isUnlocked(pantheon, { level: 99, titles: all, earned: all.slice(1) })).toBe(false)
    expect(isUnlocked(pantheon, { earned: [...all, 'explorer'] })).toBe(true)
    expect(readDecoration({ decoration: { frame: 'pantheon', color: 'default' }, earnedTitles: all.slice(0, 3) }).frame).toBe('none')
    expect(readDecoration({ decoration: { frame: 'pantheon', color: 'default' }, earnedTitles: all }).frame).toBe('pantheon')
  })

  it('unlocks level items from their level', () => {
    const sunrise = FRAMES.find((item) => item.id === 'sunrise')
    expect(isUnlocked(sunrise, { level: 2 })).toBe(false)
    expect(isUnlocked(sunrise, { level: 3 })).toBe(true)
    expect(isUnlocked(sunrise)).toBe(false)
  })

  it('unlocks title items only for the accounts holding that title', () => {
    const alpha = FRAMES.find((item) => item.id === 'alpha')
    expect(isUnlocked(alpha)).toBe(false)
    expect(isUnlocked(alpha, { level: 99 })).toBe(false)
    expect(isUnlocked(alpha, { titles: [] })).toBe(false)
    expect(isUnlocked(alpha, { titles: ['alpha'] })).toBe(true)
  })

  it('reads the worn title only when it is granted and known', () => {
    expect(readTitles({ titles: ['alpha', 'unknown', 3] })).toEqual(['alpha'])
    expect(readTitles({ titles: 'alpha' })).toEqual([])
    expect(readTitle({ title: 'alpha', titles: ['alpha'] })).toBe('alpha')
    expect(readTitle({ title: 'alpha', titles: [] })).toBe(null)
    expect(readTitle({ title: 'alpha' })).toBe(null)
    expect(readTitle({ title: 'unknown', titles: ['unknown'] })).toBe(null)
    expect(readDecoration({ title: 'alpha', titles: ['alpha'] })).toEqual({ ...DEFAULT_DECORATION, title: 'alpha' })
    expect(decorationStyle({ ...DEFAULT_DECORATION, title: 'alpha' }).title).toBe(TITLES[0])
  })

  it('falls back to the default frame when the title that unlocks it is gone', () => {
    const decoration = { frame: 'alpha', color: 'sky' }
    expect(readDecoration({ decoration, titles: ['alpha'] }).frame).toBe('alpha')
    expect(readDecoration({ decoration, titles: [] }).frame).toBe('none')
    expect(readDecoration({ decoration }).frame).toBe('none')
    expect(readDecoration({ decoration, titles: [] }).color).toBe('sky')
  })

  it('draws the duo frame with both of its colors', () => {
    expect(decorationStyle({ frame: 'alpha', color: 'default' }).frame).toEqual({ color: '#6d4bff', color2: '#2f8cff', style: 'duo' })
  })

  it('has the same title-locked items as firestore.rules', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    const map = rules.match(/function decorationTitle\(id\) \{\s*return \{([^}]*)\}/)[1]
    const inRules = Object.fromEntries([...map.matchAll(/'([^']+)':\s*'([^']+)'/g)].map(([, id, title]) => [id, title]))
    const inCatalog = Object.fromEntries(
      [...FRAMES, ...NAME_COLORS].filter((item) => item.unlock.kind === 'title').map((item) => [item.id, item.unlock.title])
    )
    expect(inRules).toEqual(inCatalog)
    for (const title of Object.values(inCatalog)) expect(TITLES.some((item) => item.id === title)).toBe(true)
  })
})
