// Framing a set of countries in lat/lng (same logic as the website's src/utils/mapFrame.js).
// Two traps: countries crossing the 180° meridian (Russia's Chukotka, Alaska's Aleutians, Fiji) whose plain min/max
// longitudes span the whole globe, and huge countries (Russia, Canada) that would take over the view of a route that
// only touches one end of them.
import type { Feature, Geometry, Position } from 'geojson'

// A country wider than this (degrees of longitude) only frames its part near the rest of the route
export const HUGE_SPAN = 70
// How far (degrees) from the rest of the route a huge country's points still count. Tighter in latitude: Mercator
// stretches the north, so Russia's Arctic coast would still zoom the view far out.
export const NEAR_LNG = 20
export const NEAR_LAT = 8

// west in [-180, 180), east >= west (east may pass 180 when the box crosses the meridian)
export type Frame = { south: number; north: number; west: number; east: number }
type Arc = { west: number; east: number }

const normalizeLng = (lng: number) => ((((lng + 180) % 360) + 360) % 360) - 180

// Outer rings' points, [lng, lat]
export function outerPoints(geometry: Geometry | null | undefined): Position[] {
  if (geometry?.type === 'Polygon') return geometry.coordinates[0] ?? []
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates.flatMap((polygon) => polygon[0] ?? [])
  return []
}

// Smallest longitude arc holding every given longitude
export function lngArc(lngs: number[]): Arc | null {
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
function lngDistance(lng: number, arc: Arc) {
  const d = (((lng - arc.west) % 360) + 360) % 360
  const width = arc.east - arc.west
  return d <= width ? 0 : Math.min(d - width, 360 - d)
}

function boxOf(points: Position[]): Frame | null {
  const arc = lngArc(points.map((p) => p[0]))
  if (!arc) return null
  let south = 90
  let north = -90
  for (const p of points) {
    if (p[1] < south) south = p[1]
    if (p[1] > north) north = p[1]
  }
  return { ...arc, south, north }
}

// Bounds framing the given countries, or null. With `trimHuge`, a huge country only frames its part near the others.
export function frameCountries(features: Feature<Geometry>[], options?: { trimHuge?: boolean }): Frame | null {
  const shapes = features
    .map((feature) => outerPoints(feature.geometry))
    .filter((points) => points.length > 0)
    .map((points) => ({ points, box: boxOf(points)! }))
  if (shapes.length === 0) return null

  const isHuge = (shape: (typeof shapes)[number]) => shape.box.east - shape.box.west > HUGE_SPAN
  let points: Position[]
  if (!options?.trimHuge || shapes.every(isHuge) || !shapes.some(isHuge)) {
    points = shapes.flatMap((s) => s.points)
  } else {
    points = shapes.filter((s) => !isHuge(s)).flatMap((s) => s.points)
    const core = boxOf(points)!
    for (const shape of shapes.filter(isHuge)) {
      const near = shape.points.filter(
        ([lng, lat]) => lngDistance(lng, core) <= NEAR_LNG && lat >= core.south - NEAR_LAT && lat <= core.north + NEAR_LAT
      )
      // Nothing of it near the route: show it whole rather than drop it
      points.push(...(near.length > 0 ? near : shape.points))
    }
  }
  return boxOf(points)
}
