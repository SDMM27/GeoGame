import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  CLEAR_AFTER,
  MAX_PER_MODE,
  STORAGE_KEY,
  countriesAddedSince,
  getMistakes,
  mistakeSnapshot,
  mistakeCounts,
  practiceCountries,
  recordAnswer,
  subscribeMistakes,
} from './mistakes'
import { GAME_TYPES } from './gameTypes'

const { FLAGS, CAPITALS } = GAME_TYPES

beforeEach(() => {
  localStorage.clear()
})

describe('mistakes notebook', () => {
  it('records a miss and a find after errors', () => {
    recordAnswer(FLAGS, 'Bhutan', { found: false, errors: 3 }, 1000)
    recordAnswer(FLAGS, 'Eswatini', { found: true, errors: 1 }, 2000)
    recordAnswer(FLAGS, 'Bhutan', { found: false, errors: 0 }, 3000)
    expect(getMistakes(FLAGS)).toEqual([
      { country: 'Bhutan', misses: 2, lastMissAt: 3000, cleared: 0 },
      { country: 'Eswatini', misses: 1, lastMissAt: 2000, cleared: 0 },
    ])
  })

  it('keeps the game a country was last missed in', () => {
    const { SURVIVAL, BORDER_GUESS } = GAME_TYPES
    recordAnswer(SURVIVAL, 'Guam', { found: false, errors: 1, type: FLAGS }, 1000)
    expect(getMistakes(SURVIVAL)[0].type).toBe(FLAGS)
    recordAnswer(SURVIVAL, 'Guam', { found: false, errors: 1, type: BORDER_GUESS }, 2000)
    expect(getMistakes(SURVIVAL)[0].type).toBe(BORDER_GUESS)
    recordAnswer(SURVIVAL, 'Guam', { found: false, errors: 1 }, 3000)
    recordAnswer(SURVIVAL, 'Guam', { found: true, errors: 0 }, 4000)
    expect(getMistakes(SURVIVAL)[0]).toMatchObject({ misses: 3, cleared: 1, type: BORDER_GUESS })
  })

  it('ignores first-try finds of countries not in the list', () => {
    recordAnswer(FLAGS, 'France', { found: true, errors: 0 })
    expect(getMistakes(FLAGS)).toEqual([])
  })

  it(`removes a country after ${CLEAR_AFTER} first-try finds, and a new miss resets the progress`, () => {
    recordAnswer(CAPITALS, 'Moldova', { found: false, errors: 3 }, 1)
    recordAnswer(CAPITALS, 'Moldova', { found: true, errors: 0 }, 2)
    expect(getMistakes(CAPITALS)[0].cleared).toBe(1)
    recordAnswer(CAPITALS, 'Moldova', { found: false, errors: 1 }, 3)
    expect(getMistakes(CAPITALS)[0]).toMatchObject({ misses: 2, cleared: 0 })
    recordAnswer(CAPITALS, 'Moldova', { found: true, errors: 0 }, 4)
    recordAnswer(CAPITALS, 'Moldova', { found: true, errors: 0 }, 5)
    expect(getMistakes(CAPITALS)).toEqual([])
  })

  it('keeps the modes apart and counts them', () => {
    recordAnswer(FLAGS, 'Comoros', { found: false, errors: 0 })
    recordAnswer(CAPITALS, 'Comoros', { found: false, errors: 0 })
    recordAnswer(CAPITALS, 'Suriname', { found: false, errors: 0 })
    expect(mistakeCounts()).toMatchObject({ [FLAGS]: 1, [CAPITALS]: 2, [GAME_TYPES.PLACEMENT]: 0 })
  })

  it('ignores unknown modes and bad countries', () => {
    recordAnswer('QUIZ', 'France', { found: false })
    recordAnswer(FLAGS, '', { found: false })
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('drops the oldest misses past the cap', () => {
    for (let i = 0; i <= MAX_PER_MODE; i++) recordAnswer(FLAGS, `C${i}`, { found: false }, i)
    const names = getMistakes(FLAGS).map(({ country }) => country)
    expect(names).toHaveLength(MAX_PER_MODE)
    expect(names).not.toContain('C0')
  })

  it('survives corrupted storage', () => {
    localStorage.setItem(STORAGE_KEY, '{not json')
    expect(getMistakes(FLAGS)).toEqual([])
    recordAnswer(FLAGS, 'Bhutan', { found: false })
    expect(getMistakes(FLAGS)).toHaveLength(1)
  })

  it('notifies subscribers', () => {
    const listener = vi.fn()
    const unsubscribe = subscribeMistakes(listener)
    recordAnswer(FLAGS, 'Bhutan', { found: false })
    unsubscribe()
    recordAnswer(FLAGS, 'Bhutan', { found: false })
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('picks the practice countries from the game list', () => {
    recordAnswer(FLAGS, 'Bhutan', { found: false })
    recordAnswer(FLAGS, 'Chad', { found: false })
    const features = ['Bhutan', 'Chad', 'France'].map((ADMIN) => ({ properties: { ADMIN } }))
    const picked = practiceCountries(FLAGS, features, () => 0)
    expect(picked.map((f) => f.properties.ADMIN).sort()).toEqual(['Bhutan', 'Chad'])
  })

  it('counts the countries added since a snapshot: new ones and ones missed again', () => {
    recordAnswer(FLAGS, 'Bhutan', { found: false })
    recordAnswer(FLAGS, 'Chad', { found: false })
    const before = mistakeSnapshot(FLAGS)
    expect(countriesAddedSince(before, getMistakes(FLAGS))).toBe(0)
    recordAnswer(FLAGS, 'Bhutan', { found: false }) // missed again
    recordAnswer(FLAGS, 'Chad', { found: true, errors: 0 }) // progress only: not added
    recordAnswer(FLAGS, 'Peru', { found: false }) // new
    recordAnswer(CAPITALS, 'Peru', { found: false }) // another mode
    expect(countriesAddedSince(before, getMistakes(FLAGS))).toBe(2)
    expect(countriesAddedSince({}, getMistakes(CAPITALS))).toBe(1)
  })
})
