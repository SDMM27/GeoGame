// One-off data change (Dec 2026): Western Sahara (EH) is shown as part of Morocco (MA).
// Merges the EH outline into Morocco's in the full-resolution source, removes the EH feature, and adds EH's
// official area to Morocco's in countryAreas.json. The source is edited as text (only the two features change), so
// the rest of the 90 MB file keeps its formatting and the diff stays small.
//
// Then regenerate the derived files:
//   node scripts/build-geo-data.mjs
//   cd mobile && node scripts/build-countries.mjs && node scripts/build-silhouettes.mjs
//
// Usage: node scripts/merge-western-sahara.mjs (fails if EH is already gone)
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = join(root, 'src', 'data', 'countriesWithDifficulty_FR.json')
const areasPath = join(root, 'src', 'data', 'countryAreas.json')

const text = readFileSync(sourcePath, 'utf8')
const data = JSON.parse(text)
const morocco = data.features.find((feature) => feature.properties.ISO_A2 === 'MA')
const sahara = data.features.find((feature) => feature.properties.ISO_A2 === 'EH')
if (!morocco || !sahara) throw new Error('Morocco or Western Sahara not found (already merged?)')

// 1. Union of the two outlines (mapshaper dissolve2 removes the shared border)
const tmp = mkdtempSync(join(tmpdir(), 'geogame-eh-'))
const input = join(tmp, 'in.json')
const output = join(tmp, 'out.json')
writeFileSync(
  input,
  JSON.stringify({
    type: 'FeatureCollection',
    features: [morocco, sahara].map(({ geometry }) => ({ type: 'Feature', properties: { k: 1 }, geometry })),
  })
)
execFileSync(
  process.execPath,
  [join(root, 'node_modules', 'mapshaper', 'bin', 'mapshaper'), input, '-dissolve2', 'k', '-o', output, 'format=geojson'],
  { stdio: 'inherit' }
)
const merged = JSON.parse(readFileSync(output, 'utf8'))
rmSync(tmp, { recursive: true, force: true })
const geometry = merged.features?.[0]?.geometry ?? merged.geometries?.[0]
if (merged.features?.length !== 1 || !geometry) throw new Error('mapshaper did not return a single merged geometry')
if (geometry.type === 'MultiPolygon' && geometry.coordinates.length === 1) {
  geometry.type = 'Polygon'
  geometry.coordinates = geometry.coordinates[0]
}
// The two source outlines don't meet exactly: the union leaves sliver holes along the old border. Both had no hole,
// so only the outer ring is kept.
if (geometry.type !== 'Polygon') throw new Error(`Expected a single polygon, got ${geometry.type}`)
geometry.coordinates = [geometry.coordinates[0]]
// mapshaper writes the RFC 7946 winding; keep the source's own (d3-geo reads the other one as the rest of the globe)
const signedArea = (ring) => ring.reduce((sum, [x1, y1], i) => {
  const [x2, y2] = ring[(i + 1) % ring.length]
  return sum + (x2 - x1) * (y2 + y1)
}, 0)
const sourceRing = morocco.geometry.type === 'Polygon' ? morocco.geometry.coordinates[0] : morocco.geometry.coordinates[0][0]
if (Math.sign(signedArea(geometry.coordinates[0])) !== Math.sign(signedArea(sourceRing))) geometry.coordinates[0].reverse()

// 2. Text edits: the features sit at 8 spaces, their members at 12
const lines = text.split('\n')
const lineOf = (needle, from = 0) => {
  const index = lines.indexOf(needle, from)
  if (index < 0) throw new Error(`Line not found: ${needle.trim()}`)
  return index
}
const featureBounds = (admin) => {
  const adminLine = lineOf(`                "ADMIN": ${JSON.stringify(admin)},`)
  let start = adminLine
  while (lines[start] !== '        {') start -= 1
  let end = adminLine
  while (lines[end] !== '        },' && lines[end] !== '        }') end += 1
  return { start, end }
}

const ma = featureBounds(morocco.properties.ADMIN)
const geometryStart = lineOf('            "geometry": {', ma.start)
let geometryEnd = geometryStart
while (lines[geometryEnd] !== '            }') geometryEnd += 1
if (geometryEnd > ma.end) throw new Error('Morocco geometry not found inside its feature')
const geometryLines = JSON.stringify(geometry, null, 4)
  .split('\n')
  .map((line, index) => (index === 0 ? `            "geometry": ${line}` : `            ${line}`))
lines.splice(geometryStart, geometryEnd - geometryStart + 1, ...geometryLines)

// Remove EH (found again: the lines moved). A last feature has no comma: give it to the one before.
const eh = featureBounds(sahara.properties.ADMIN)
const wasLast = lines[eh.end] === '        }'
lines.splice(eh.start, eh.end - eh.start + 1)
if (wasLast) lines[eh.start - 1] = '        }'

const result = lines.join('\n')
const check = JSON.parse(result)
if (check.features.length !== data.features.length - 1 || check.features.some((f) => f.properties.ISO_A2 === 'EH')) {
  throw new Error('Unexpected result')
}
writeFileSync(sourcePath, result)

// 3. Official area: Morocco + Western Sahara
const areasText = readFileSync(areasPath, 'utf8')
const areas = JSON.parse(areasText)
if (areas.EH) {
  const updated = areasText
    .replace(/\n\s*"EH": \d+,?/, '')
    .replace(/("MA": )\d+/, `$1${areas.MA + areas.EH}`)
  JSON.parse(updated)
  writeFileSync(areasPath, updated)
}

console.log(`Merged Western Sahara into Morocco (${geometry.type}, ${data.features.length - 1} countries left)`)
