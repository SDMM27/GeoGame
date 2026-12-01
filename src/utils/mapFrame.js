// Framing a set of countries on a lat/lng map.
// Two traps: countries crossing the 180° meridian (Russia's Chukotka, Alaska's Aleutians, Fiji) whose plain min/max
// longitudes span the whole globe, and huge countries (Russia, Canada) that would take over the view of a route that
// only touches one end of them.

// A country wider than this (degrees of longitude) only frames its part near the rest of the route
export const HUGE_SPAN = 70
// How far (degrees) from the rest of the route a huge country's points still count. Tighter in latitude: Mercator
// stretches the north, so Russia's Arctic coast would still zoom the view far out.
export const NEAR_LNG = 20
export const NEAR_LAT = 8
// Hints only frame their center, ± this (degrees)
const HINT_RADIUS = 8

const normalizeLng = (lng) => ((((lng + 180) % 360) + 360) % 360) - 180

// Outer rings' points, [lng, lat]
export function outerPoints(feature) {
  const geom = feature?.geometry
  if (geom?.type === 'Polygon') return geom.coordinates[0] ?? []
  if (geom?.type === 'MultiPolygon') return geom.coordinates.flatMap((poly) => poly[0] ?? [])
  return []
}

// Smallest longitude arc holding every given longitude: { west, east }, west in [-180, 180), east >= west
// (east may pass 180 when the arc crosses the meridian).
export function lngArc(lngs) {
  const sorted = [...new Set(lngs.map(normalizeLng))].sort((a, b) => a - b)
  if (sorted.length === 0) return null
  let gap = -1
  let at = 0
  sorted.forEach((lng, i) => {
    const next = i + 1 < sorted.length ? sorted[i + 1] : sorted[0] + 360
    if (next - lng > gap) {
      gap = next - lng
      at = i
    }
  })
  const west = sorted[(at + 1) % sorted.length]
  let east = sorted[at]
  if (east < west) east += 360
  return { west, east }
}

// Degrees of longitude from lng to the arc (0 inside it)
function lngDistance(lng, arc) {
  const d = (((lng - arc.west) % 360) + 360) % 360
  const width = arc.east - arc.west
  return d <= width ? 0 : Math.min(d - width, 360 - d)
}

function boxOf(points) {
  const arc = lngArc(points.map((p) => p[0]))
  if (!arc) return null
  const lats = points.map((p) => p[1])
  return { ...arc, south: Math.min(...lats), north: Math.max(...lats) }
}

// Bounds framing the given countries: { south, north, west, east } (east may pass 180), or null.
// `hints` only frame their center (± HINT_RADIUS) so a huge hinted country does not take over the view.
export function frameCountries(features, hints = []) {
  const shapes = features
    .map(outerPoints)
    .filter((points) => points.length > 0)
    .map((points) => ({ points, box: boxOf(points) }))
  if (shapes.length === 0) return null

  const hintPoints = hints.flatMap((feature) => {
    const box = boxOf(outerPoints(feature))
    if (!box) return []
    const lat = (box.south + box.north) / 2
    const lng = (box.west + box.east) / 2
    return [
      [lng - HINT_RADIUS, lat - HINT_RADIUS],
      [lng + HINT_RADIUS, lat + HINT_RADIUS],
    ]
  })

  const isHuge = (shape) => shape.box.east - shape.box.west > HUGE_SPAN
  const core = [...shapes.filter((s) => !isHuge(s)).flatMap((s) => s.points), ...hintPoints]
  let points
  if (core.length === 0 || shapes.every(isHuge)) {
    points = [...shapes.flatMap((s) => s.points), ...hintPoints]
  } else {
    const coreBox = boxOf(core)
    points = [...core]
    for (const shape of shapes.filter(isHuge)) {
      const near = shape.points.filter(
        ([lng, lat]) =>
          lngDistance(lng, coreBox) <= NEAR_LNG && lat >= coreBox.south - NEAR_LAT && lat <= coreBox.north + NEAR_LAT
      )
      // Nothing of it near the route: show it whole rather than drop it
      points.push(...(near.length > 0 ? near : shape.points))
    }
  }
  const box = boxOf(points)
  return { south: box.south, north: box.north, west: box.west, east: box.east }
}
