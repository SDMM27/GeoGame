import { describe, expect, it } from 'vitest'
import countries from '../data/countriesWithDifficulty_FR.json'
import geometries from '../data/countries.geo.json'
import { buildNeighbors, countryAnchors, nearestCountry } from './mapKeyboardNav'

// The app fills the geometries in on demand (src/data/countryGeometry.js)
const features = countries.features.map((f, i) => ({ ...f, geometry: geometries[i] }))
const anchors = countryAnchors(features)
const all = Object.keys(anchors)
const neighbors = buildNeighbors(anchors, all)

describe('mapKeyboardNav', () => {
  it('anchors France on its mainland', () => {
    expect(anchors.France.lat).toBeGreaterThan(40)
    expect(anchors.France.lng).toBeGreaterThan(-5)
  })

  it('moves between nearby countries in the expected direction', () => {
    expect(['Espagne', 'Andorre']).toContain(neighbors.France.down)
    expect(neighbors.Espagne.left).toBe('Portugal')
    expect(neighbors.Portugal.right).toBe('Espagne')
  })

  it('wraps around the antimeridian', () => {
    // Nothing lies east of New Zealand before the date line: the cursor goes on to the Americas' side
    expect(neighbors['Nouvelle-Zélande'].right).toBeDefined()
  })

  it('limits the graph to the countries in play', () => {
    const europe = features.filter(f => f.properties.continent === 'Europe').map(f => f.properties.ADMIN)
    const graph = buildNeighbors(anchors, europe)
    for (const dirs of Object.values(graph)) {
      for (const n of Object.values(dirs)) if (n) expect(europe).toContain(n)
    }
  })

  it('every country can be reached from France', () => {
    const seen = new Set(['France'])
    const queue = ['France']
    while (queue.length) {
      for (const n of Object.values(neighbors[queue.shift()])) {
        if (n && !seen.has(n)) { seen.add(n); queue.push(n) }
      }
    }
    expect(all.filter(n => !seen.has(n))).toEqual([])
  })

  it('picks the country nearest a point', () => {
    expect(nearestCountry(anchors, all, { lat: 46.5, lng: 2.5 })).toBe('France')
  })
})
