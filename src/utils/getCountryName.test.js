import { describe, it, expect } from 'vitest'
import countries from '../data/countriesWithDifficulty_FR.json'
import { getAllCountryNames, getCountryName } from './getCountryName'
import { normalize } from './normalizeAnswer'
import { LANGUAGE_CODES } from '../i18n/languages'

describe('getAllCountryNames', () => {
  // The app's suggestions show getCountryName(): a tapped suggestion must be accepted as an answer.
  it('accepts the name shown for every country in every language', () => {
    const rejected = []
    for (const { properties: p } of countries.features) {
      if (!p.ISO_A2) continue
      const accepted = new Set(getAllCountryNames(p.ISO_A2, p.ADMIN, p.aliases ?? []).filter(Boolean).map(normalize))
      for (const lang of LANGUAGE_CODES) {
        const shown = getCountryName(p.ISO_A2, lang) || p.ADMIN
        if (!accepted.has(normalize(shown))) rejected.push(`${p.ISO_A2} ${lang}: ${shown}`)
      }
    }
    expect(rejected).toEqual([])
  })

  it('accepts Myanmar under its French display name and as Birmanie', () => {
    const names = getAllCountryNames('MM', 'Myanmar', []).map(normalize)
    expect(names).toContain(normalize(getCountryName('MM', 'fr')))
    expect(names).toContain(normalize('Birmanie'))
  })
})

describe('getCountryName', () => {
  it('shows Hong Kong and Macao by their short French names', () => {
    expect(getCountryName('HK', 'fr')).toBe('Hong Kong')
    expect(getCountryName('MO', 'fr')).toBe('Macao')
  })
})
