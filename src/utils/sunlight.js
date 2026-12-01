// The sun for the day/night globe skins (globeSkins.js `sun`), shared by the website and the app: where it stands
// overhead at a given time, how high it is somewhere, the sky palette of the « sky » skin and the city lights.
// Plain math, accurate to a fraction of a degree, which is plenty for a picture.

const RAD = Math.PI / 180

const wrapLon = (lon) => ((((lon + 180) % 360) + 360) % 360) - 180

// The subsolar point [lon, lat] at `date`: declination from the day of the year, longitude from UTC time and the
// equation of time.
export function subsolarPoint(date) {
  const yearStart = Date.UTC(date.getUTCFullYear(), 0, 0)
  const day = (date.getTime() - yearStart) / 864e5
  const lat = -23.44 * Math.cos(((2 * Math.PI) / 365) * (day + 10))
  const b = ((2 * Math.PI) / 365) * (day - 81)
  const equationOfTime = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b) // minutes
  const utcHours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600
  return [wrapLon(-15 * (utcHours - 12 + equationOfTime / 60)), lat]
}

// The unit vector towards the sun, in the app shader's world frame (x: lon 0, y: lon 90° E, z: north pole).
export function sunVector([lon, lat]) {
  return [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)]
}

// The sun's height above the horizon at `point` [lon, lat], in degrees (negative at night).
export function sunAltitude([lon, lat], [sunLon, sunLat]) {
  const s = Math.sin(lat * RAD) * Math.sin(sunLat * RAD) + Math.cos(lat * RAD) * Math.cos(sunLat * RAD) * Math.cos((lon - sunLon) * RAD)
  return Math.asin(Math.max(-1, Math.min(1, s))) / RAD
}

export const antipode = ([lon, lat]) => [wrapLon(lon + 180), -lat]

// Time zones of the southern hemisphere, enough to flip the seasons of the « sky » skin.
const SOUTH = /^(Australia|Antarctica)\/|Auckland|Chatham|Fiji|Tongatapu|Noumea|Johannesburg|Maputo|Harare|Lusaka|Windhoek|Gaborone|Maseru|Mbabane|Antananarivo|Mauritius|Reunion|Santiago|Argentina|Buenos_Aires|Sao_Paulo|Montevideo|Asuncion|La_Paz|Lima|Rio_Branco|Cuiaba|Campo_Grande|Recife|Bahia|Maceio|Fortaleza|Belem/

// Roughly where the player is, without asking for their location: the longitude from the clock's UTC offset (so the
// local solar time is the clock time) and a mid latitude in their hemisphere.
export function playerPlace(date, timeZone = currentTimeZone()) {
  return [wrapLon(-date.getTimezoneOffset() / 4), SOUTH.test(timeZone) ? -35 : 45]
}

function currentTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? ''
  } catch {
    return ''
  }
}

// The « sky » skin: the globe's palette by the sun's height where the player is. Keyframes from deep night to noon,
// mixed linearly in between. The reticle always contrasts with its halo.
const SKY = [
  { alt: -18, ocean: '#0B1330', oceanDeep: '#040814', land: '#3B4775', edge: '#8FA0D8', grid: '#8D9BD0', reticle: '#EAF0FF', halo: '#040814' },
  { alt: -8, ocean: '#2A2F6E', oceanDeep: '#131540', land: '#8D82C9', edge: '#F2D6FF', grid: '#B8AEEA', reticle: '#FFFFFF', halo: '#131540' },
  { alt: -1, ocean: '#F19A7D', oceanDeep: '#A04D73', land: '#4A2446', edge: '#FFE1C2', grid: '#FFD0B5', reticle: '#FFFFFF', halo: '#4A2446' },
  { alt: 6, ocean: '#F6C27A', oceanDeep: '#E07A5F', land: '#5C3A2E', edge: '#FFF1D6', grid: '#FFF1D6', reticle: '#3A1E16', halo: '#FFF1D6' },
  { alt: 20, ocean: '#8FD0F2', oceanDeep: '#4B98D6', land: '#FBF6E4', edge: '#2A5A86', grid: '#FFFFFF', reticle: '#0D2A4A', halo: '#FFFFFF' },
  { alt: 55, ocean: '#4CB6F0', oceanDeep: '#1A6FC0', land: '#FFF7D1', edge: '#14508A', grid: '#FFFFFF', reticle: '#0B2440', halo: '#FFFFFF' },
]
export const SKY_NOON = SKY[SKY.length - 1]

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t))
const withAlpha = (h, a) => `rgba(${hex(h).join(',')},${a})`

export function skyPalette(altitude) {
  const a = Math.max(SKY[0].alt, Math.min(SKY_NOON.alt, altitude))
  let i = 0
  while (i < SKY.length - 2 && a > SKY[i + 1].alt) i++
  const from = SKY[i]
  const to = SKY[i + 1]
  const t = (a - from.alt) / (to.alt - from.alt)
  const at = (key) => mix(from[key], to[key], t)
  // The reticle switches at once (mixing white and navy would go grey half-way)
  const near = t < 0.5 ? from : to
  return {
    ocean: at('ocean'),
    oceanDeep: at('oceanDeep'),
    land: at('land'),
    landEdge: withAlpha(at('edge'), 0.6),
    graticule: withAlpha(at('grid'), 0.22),
    reticle: near.reticle,
    reticleHalo: near.halo,
  }
}

// The « sky » palette for the player at `date`.
export const skyPaletteAt = (date, timeZone) => skyPalette(sunAltitude(playerPlace(date, timeZone), subsolarPoint(date)))

// Big cities that light up at night on the « terminator » and « sunlit » skins.
export const CITY_LIGHTS = [
  [139.7, 35.7], [-43.2, -22.9], [31.2, 30], [151.2, -33.9], [-74, 40.7], [36.8, -1.3], [2.35, 48.86], [-0.1, 51.5],
  [37.6, 55.8], [77.2, 28.6], [72.9, 19.1], [121.5, 31.2], [116.4, 39.9], [126.98, 37.57], [103.8, 1.35], [106.8, -6.2],
  [100.5, 13.75], [-99.1, 19.4], [-118.2, 34], [-87.6, 41.9], [-79.4, 43.7], [-46.6, -23.5], [-58.4, -34.6], [-77, -12],
  [-74.1, 4.7], [3.4, 6.5], [28, -26.2], [18.4, -33.9], [46.7, 24.7], [55.3, 25.2], [51.4, 35.7], [28.97, 41],
  [13.4, 52.5], [12.5, 41.9], [-3.7, 40.4], [4.9, 52.4], [18.1, 59.3], [21, 52.2], [30.5, 50.45], [-122.4, 37.8],
  [-122.3, 47.6], [-95.4, 29.8], [-80.2, 25.8], [-123.1, 49.3], [144.96, -37.8], [174.8, -36.85], [90.4, 23.8],
  [67, 24.9], [120.98, 14.6], [113.3, 23.1], [135.5, 34.7], [-70.65, -33.45], [-66.9, 10.5], [32.5, 15.5], [38.7, 9],
  [-17.4, 14.7], [10.2, 36.8], [-7.6, 33.6], [44.4, 33.3], [69.2, 41.3], [104.9, 11.6], [-90.5, 14.6], [-82.4, 23.1],
  [-9.1, 38.7], [16.4, 48.2], [23.7, 37.98], [-6.26, 53.35], [60.6, 56.8], [82.9, 55], [131.9, 43.1],
]

// How lit each city is, 0..1: off by day, fading in as the sun goes below `threshold` degrees.
export const cityLightLevels = (sun, threshold = -4) =>
  CITY_LIGHTS.map((at) => Math.max(0, Math.min(1, (threshold - sunAltitude(at, sun)) / 8)))
