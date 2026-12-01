import type { Feature, FeatureCollection, Geometry } from 'geojson'

import countriesData from '@/assets/data/countries.json'

import { frameCountries, lngArc } from './frame'

const features = (countriesData as unknown as FeatureCollection<Geometry, { ISO_A2?: string }>).features
const byIso = (iso: string) => features.find((f) => f.properties.ISO_A2 === iso) as Feature<Geometry>

describe('lngArc', () => {
  it('takes the short way across the 180° meridian', () => {
    expect(lngArc([170, -175, 178])).toEqual({ west: 170, east: 185 })
  })
})

describe('frameCountries', () => {
  it('frames Russia without spanning the whole globe', () => {
    const frame = frameCountries([byIso('RU')])!
    expect(frame.east - frame.west).toBeLessThan(200)
  })

  it('frames the whole of Russia with a neighbor when not trimming', () => {
    const frame = frameCountries([byIso('RU'), byIso('UA')])!
    expect(frame.east).toBeGreaterThan(150)
  })

  it('only keeps the part of Russia near the route when trimming', () => {
    const frame = frameCountries([byIso('RU'), byIso('UA'), byIso('PL')], { trimHuge: true })!
    expect(frame.west).toBeGreaterThan(10)
    expect(frame.east).toBeLessThan(65)
  })

  it('frames two huge countries whole', () => {
    const frame = frameCountries([byIso('RU'), byIso('CA')], { trimHuge: true })!
    expect(frame.east - frame.west).toBeGreaterThan(200)
  })
})
