import { describe, expect, it } from 'vitest'
import { CITY_LIGHTS, antipode, cityLightLevels, playerPlace, skyPalette, subsolarPoint, sunAltitude, sunVector } from './sunlight'

describe('sunlight', () => {
  it('puts the sun over the tropic of Cancer at the June solstice and the equator at the equinox', () => {
    const [, june] = subsolarPoint(new Date(Date.UTC(2026, 5, 21, 12)))
    expect(june).toBeCloseTo(23.44, 0)
    const [, march] = subsolarPoint(new Date(Date.UTC(2026, 2, 20, 12)))
    expect(Math.abs(march)).toBeLessThan(1)
  })

  it('puts the sun overhead near Greenwich at noon UTC and over the Pacific at midnight UTC', () => {
    const [noon] = subsolarPoint(new Date(Date.UTC(2026, 11, 1, 12)))
    expect(Math.abs(noon)).toBeLessThan(5) // the equation of time: a few degrees at most
    const [midnight] = subsolarPoint(new Date(Date.UTC(2026, 11, 1, 0)))
    expect(Math.abs(midnight)).toBeGreaterThan(175)
  })

  it('gives the sun high in the sky at the subsolar point and below the horizon at its antipode', () => {
    const sun = subsolarPoint(new Date(Date.UTC(2026, 6, 1, 9, 30)))
    expect(sunAltitude(sun, sun)).toBeCloseTo(90, 5)
    expect(sunAltitude(antipode(sun), sun)).toBeCloseTo(-90, 5)
    const [x, y, z] = sunVector(sun)
    expect(Math.hypot(x, y, z)).toBeCloseTo(1, 9)
  })

  it('places the player from their clock and hemisphere', () => {
    const date = new Date(Date.UTC(2026, 11, 1, 12))
    const [lon, lat] = playerPlace(date, 'Europe/Paris')
    expect(lon).toBeCloseTo(-date.getTimezoneOffset() / 4, 5)
    expect(lat).toBeGreaterThan(0)
    expect(playerPlace(date, 'Australia/Sydney')[1]).toBeLessThan(0)
    expect(playerPlace(date, 'America/Argentina/Buenos_Aires')[1]).toBeLessThan(0)
  })

  it('mixes a full sky palette, night to noon', () => {
    const night = skyPalette(-40)
    const noon = skyPalette(80)
    expect(Object.keys(noon).sort()).toEqual(['graticule', 'land', 'landEdge', 'ocean', 'oceanDeep', 'reticle', 'reticleHalo'])
    expect(night.ocean).toBe('#0B1330')
    expect(noon.ocean).toBe('#4CB6F0')
    expect(skyPalette(2.5).ocean).toMatch(/^#[0-9A-F]{6}$/)
    for (const alt of [-30, -8, -3, 0, 4, 12, 40]) expect(skyPalette(alt).reticle).not.toBe(skyPalette(alt).reticleHalo)
  })

  it('lights the cities only on the night side', () => {
    const sun = subsolarPoint(new Date(Date.UTC(2026, 11, 1, 12)))
    const levels = cityLightLevels(sun)
    expect(levels).toHaveLength(CITY_LIGHTS.length)
    const paris = CITY_LIGHTS.findIndex(([lon]) => lon === 2.35)
    const tokyo = CITY_LIGHTS.findIndex(([lon]) => lon === 139.7)
    const losAngeles = CITY_LIGHTS.findIndex(([lon]) => lon === -118.2)
    expect(levels[paris]).toBe(0) // noon in Paris
    expect(levels[tokyo]).toBe(1) // 21:00 in Tokyo, deep in the night
    expect(levels[losAngeles]).toBe(1) // 04:00 in Los Angeles
  })
})
