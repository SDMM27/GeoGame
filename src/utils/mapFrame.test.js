import { describe, expect, it } from 'vitest'
import countries from '../data/countriesWithDifficulty_FR.json'
import geometries from '../data/countries.geo.json'
import { frameCountries, lngArc } from './mapFrame'

// Same shape as after loadCountryGeometries(): the simplified geometry the game frames
const byIso = (iso) => {
  const index = countries.features.findIndex((f) => f.properties.ISO_A2 === iso)
  return { ...countries.features[index], geometry: geometries[index] }
}

describe('lngArc', () => {
  it('takes the short way across the 180° meridian', () => {
    expect(lngArc([170, -175, 178])).toEqual({ west: 170, east: 185 })
  })

  it('keeps a plain range as is', () => {
    expect(lngArc([-10, 30, 5])).toEqual({ west: -10, east: 30 })
  })
})

describe('frameCountries', () => {
  it('frames Russia alone without spanning the whole globe', () => {
    const frame = frameCountries([byIso('RU')])
    expect(frame.east - frame.west).toBeLessThan(200)
    expect(frame.west).toBeGreaterThan(0)
  })

  it('frames the United States without spanning the whole globe', () => {
    const frame = frameCountries([byIso('US')])
    expect(frame.east - frame.west).toBeLessThan(200)
  })

  it('only keeps the part of Russia near the route', () => {
    const frame = frameCountries([byIso('RU'), byIso('UA'), byIso('PL')])
    expect(frame.west).toBeGreaterThan(10)
    expect(frame.east).toBeLessThan(65)
  })

  it('frames two huge countries whole', () => {
    const frame = frameCountries([byIso('RU'), byIso('CA')])
    expect(frame.east - frame.west).toBeGreaterThan(200)
  })

  it('only frames the center of a huge hinted country', () => {
    const frame = frameCountries([byIso('DE')], [byIso('RU')])
    expect(frame.east - frame.west).toBeLessThan(150)
  })

  it('returns null with nothing to frame', () => {
    expect(frameCountries([])).toBeNull()
  })
})
