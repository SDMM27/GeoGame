import { getLargestLandmassBounds } from './largestLandmass'

// Keyboard navigation on the game maps (RGAA report, "navigation spatiale"): the arrows move a cursor from country to
// country, Enter or Space answers with it. Each country's neighbour in a direction is precomputed from the centre of its
// largest landmass (so France goes to Spain, not to French Guiana).

export const KEY_DIRECTIONS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

/** { name: { lat, lng } } for every feature with a geometry. */
export function countryAnchors(features) {
  const anchors = {}
  for (const f of features) {
    const b = getLargestLandmassBounds(f.geometry)
    if (b) anchors[f.properties.ADMIN] = { lat: b.lat, lng: b.lng }
  }
  return anchors
}

// Longitude difference in (-180, 180]: going right from Alaska reaches Russia
const wrapLng = (d) => ((((d + 180) % 360) + 360) % 360) - 180

/**
 * { name: { up, down, left, right } }, each the nearest country in that direction (or undefined).
 * `names` limits the graph to the countries in play (a continent game).
 */
export function buildNeighbors(anchors, names = Object.keys(anchors)) {
  const neighbors = {}
  for (const from of names) {
    const a = anchors[from]
    if (!a) continue
    const best = { up: null, down: null, left: null, right: null }
    for (const to of names) {
      const b = anchors[to]
      if (to === from || !b) continue
      // Equirectangular offsets: a degree of longitude shrinks towards the poles
      const dx = wrapLng(b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * Math.PI / 180)
      const dy = b.lat - a.lat
      const candidates = [
        ['right', dx, dy], ['left', -dx, dy], ['up', dy, dx], ['down', -dy, dx],
      ]
      for (const [dir, primary, secondary] of candidates) {
        if (primary <= 0) continue
        // Within a 60° half-angle cone, the straighter the better
        if (Math.abs(secondary) > primary * Math.tan(Math.PI / 3)) continue
        const score = primary + 2 * Math.abs(secondary)
        if (!best[dir] || score < best[dir].score) best[dir] = { name: to, score }
      }
    }
    neighbors[from] = {
      up: best.up?.name, down: best.down?.name, left: best.left?.name, right: best.right?.name,
    }
  }
  return neighbors
}

/** The country to start from: the one nearest the given point (the map's centre). */
export function nearestCountry(anchors, names, { lat, lng }) {
  let best = null
  for (const name of names) {
    const a = anchors[name]
    if (!a) continue
    const dx = wrapLng(a.lng - lng) * Math.cos(lat * Math.PI / 180)
    const d = dx * dx + (a.lat - lat) ** 2
    if (!best || d < best.d) best = { name, d }
  }
  return best?.name ?? null
}
