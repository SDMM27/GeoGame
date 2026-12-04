import { describe, expect, it } from 'vitest'
import { countPlayedDays, readPlayedDays } from './playedDays'

// Noon in Paris on the given day.
const at = (day) => Date.parse(`${day}T11:00:00Z`)

describe('countPlayedDays', () => {
  it('counts the distinct days from scratch', () => {
    expect(countPlayedDays(null, [at('2026-10-01'), at('2026-10-01'), at('2026-10-03')])).toEqual({ days: 2, day: '2026-10-03' })
  })

  it('adds only the days after the last one counted', () => {
    const stored = { days: 23, day: '2026-12-02' }
    expect(countPlayedDays(stored, [at('2026-12-01'), at('2026-12-02'), at('2026-12-03'), at('2026-12-04')])).toEqual({
      days: 25,
      day: '2026-12-04',
    })
  })

  it('keeps the stored count when nothing new was played', () => {
    const stored = { days: 23, day: '2026-12-04' }
    expect(countPlayedDays(stored, [at('2026-12-04')])).toBe(stored)
  })

  it('uses the Paris day and ignores missing times', () => {
    // 23:30 UTC on 1 December is already 2 December in Paris.
    expect(countPlayedDays(null, [Date.parse('2026-12-01T23:30:00Z'), undefined, NaN])).toEqual({ days: 1, day: '2026-12-02' })
  })

  it('starts at zero for an account without games', () => {
    expect(countPlayedDays(null, [])).toEqual({ days: 0, day: null })
  })
})

describe('readPlayedDays', () => {
  it('reads the stored count only when it is valid', () => {
    expect(readPlayedDays({ played: { days: 4, day: '2026-12-04' } })).toEqual({ days: 4, day: '2026-12-04' })
    expect(readPlayedDays({})).toBeNull()
    expect(readPlayedDays(null)).toBeNull()
    expect(readPlayedDays({ played: { days: 'x' } })).toBeNull()
  })
})
