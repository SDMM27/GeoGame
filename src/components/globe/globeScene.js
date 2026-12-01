// The hero globe of the home page, drawn on a canvas by @sdmm/design's mountCanvas: real land (world-atlas 110m),
// stopovers, dashed great-circle routes, a plane flying Paris → Tokyo, and the « Find: <city> » mini-game (spin the
// globe until the city sits in the reticle). Under reduced motion mountCanvas draws one still frame, redrawn when the
// player drags: no spin, no plane, no dash animation, but the game still works by hand.
import { geoCircle, geoDistance, geoGraticule10, geoInterpolate, geoOrthographic, geoPath, geoRotation } from 'd3-geo'
import { alpha, mono } from '@sdmm/design/js'
import { discoFrameTime, discoRgb } from '../../utils/globeSkins'
import { CITY_LIGHTS, antipode, cityLightLevels, skyPaletteAt, subsolarPoint } from '../../utils/sunlight'

export const CITIES = [
  { code: 'TYO', key: 'tokyo', at: [139.7, 35.7] },
  { code: 'RIO', key: 'rio', at: [-43.2, -22.9] },
  { code: 'CAI', key: 'cairo', at: [31.2, 30.0] },
  { code: 'SYD', key: 'sydney', at: [151.2, -33.9] },
  { code: 'NYC', key: 'new_york', at: [-74.0, 40.7] },
  { code: 'NBO', key: 'nairobi', at: [36.8, -1.3] },
  { code: 'PAR', key: 'paris', at: [2.35, 48.86] },
]
const city = (code) => CITIES.find((c) => c.code === code).at
const ROUTES = [
  ['PAR', 'TYO', 'accent'], ['NYC', 'PAR', 'accent'], ['CAI', 'SYD', 'accent'],
  ['NYC', 'RIO', 'accent2'], ['RIO', 'CAI', 'accent2'], ['CAI', 'NBO', 'accent2'],
].map(([a, b, tone]) => ({ tone, line: { type: 'LineString', coordinates: arc(city(a), city(b)) } }))
const FLIGHT = geoInterpolate(city('PAR'), city('TYO'))
const FLIGHT_SECONDS = 9

function arc(a, b) {
  const at = geoInterpolate(a, b)
  return Array.from({ length: 49 }, (_, i) => at(i / 48))
}

const PARTY_SECONDS = 4 // the easter egg's victory lap
const PARTY_DEGREES_PER_SECOND = 180
const CONFETTI = 60
const CONFETTI_HUES = [48, 330, 190, 140, 20, 270]

// Deterministic 0..1 noise from an index, so the confetti needs no state (same trick as a cheap shader hash)
const noise = (i, salt) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453
  return x - Math.floor(x)
}

const FOUND_RADIANS = 0.06 // ~3.4°: the city is « in » the reticle
const wrap = (deg) => ((((deg + 180) % 360) + 360) % 360) - 180

const readVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

// The day/night skins (globeSkins `sun`). Twilight bands of the terminator skin: [radius around the night point, fill]
// — a warm golden hour, then the night darkening by steps (civil, nautical, astronomical twilight).
const TWILIGHT = [[97, 'rgba(255,170,90,0.16)'], [90, 'rgba(3,6,18,0.28)'], [84, 'rgba(3,6,18,0.18)'], [78, 'rgba(3,6,18,0.14)'], [72, 'rgba(3,6,18,0.1)']]
const SUNLIT_BUFFER = 160 // px: the per-pixel light of the sunlit skin is computed at most this wide, then scaled up
const RAD = Math.PI / 180

// The sunlit skin's shadow, glint and terminator rim, pixel by pixel, into an n×n ImageData. `sun` is the unit
// vector towards the sun in view space (x right, y up, z towards the viewer).
function paintSunlight(image, n, sun) {
  const d = image.data
  d.fill(0)
  const half = [sun[0], sun[1], sun[2] + 1]
  const len = Math.hypot(...half)
  for (let y = 0; y < n; y++) {
    const ny = -(y + 0.5 - n / 2) / (n / 2)
    for (let x = 0; x < n; x++) {
      const nx = (x + 0.5 - n / 2) / (n / 2)
      const q = nx * nx + ny * ny
      if (q > 1) continue
      const nz = Math.sqrt(1 - q)
      const dot = nx * sun[0] + ny * sun[1] + nz * sun[2]
      const k = (y * n + x) * 4
      const t = Math.max(0, Math.min(1, (dot + 0.12) / 0.3))
      const lit = t * t * (3 - 2 * t)
      const glint = Math.pow(Math.max(0, (nx * half[0] + ny * half[1] + nz * half[2]) / len), 60) * lit
      if (glint > 0.02) {
        d[k] = 255; d[k + 1] = 245; d[k + 2] = 220; d[k + 3] = Math.min(140, glint * 160)
      } else {
        const rim = Math.max(0, 1 - Math.abs(dot + 0.02) / 0.08) * 0.35
        d[k] = 2 + rim * 200; d[k + 1] = 5 + rim * 90; d[k + 2] = 16 + rim * 30; d[k + 3] = (1 - lit) * 215 + 18 * (1 - nz)
      }
    }
  }
}

/**
 * @param land GeoJSON of the land
 * @param events { onTarget(index), onFound(index, score) }: the DOM overlay (chip, score) follows them
 */
export function createGlobeScene(land, events) {
  // Adaptive resampling within 1 px: projecting the land is most of a frame's work, and finer steps don't show
  const projection = geoOrthographic().clipAngle(90).precision(1)
  const graticule = geoGraticule10()
  const sphere = { type: 'Sphere' }
  let view = { lon: -10, lat: 25 } // the point at the center of the globe
  let velocity = 0 // °/s of spin left by a fling
  let drag = null
  let idle = 0 // seconds since the last drag
  let phase = 'search' // search: spin · seek: turn towards the target · manual: the player drives · found
  let phaseTime = 0
  let target = 0
  let score = 0
  let burst = 0
  let colors = {}
  let manualFind = false
  let skin = null // a globeSkins entry with a palette, or null for the theme's own colors
  let party = 0 // seconds left of the easter egg's celebration
  let latest = null // the mountCanvas state, to recolor when the skin changes
  let skyMinute = -1 // the minute the sky skin's palette was last mixed for
  let sunlitBuffer = null // { canvas, image, n } for the sunlit skin

  const readColors = (s) => {
    latest = s
    colors = {
      ...s.colors,
      ocean: readVar('--gg-globe-ocean', '#1b2a4d'),
      oceanDeep: readVar('--gg-globe-ocean-deep', '#0e1630'),
      land: readVar('--gg-globe-land', '#9aa9cc'),
      landEdge: readVar('--gg-globe-land-edge', 'rgba(11,16,32,.4)'),
      graticule: readVar('--gg-graticule', 'rgba(138,147,176,.25)'),
      plane: readVar('--gg-board-accent', '#f5c84b'),
      // The site's accent follows the worn skin; a found city stays the success green
      accent: readVar('--sd-accent', s.colors.accent),
      accentStrong: readVar('--sd-accent-strong', s.colors.accentStrong),
      success: readVar('--gg-success', '#3ddc97'),
      successStrong: readVar('--gg-success-strong', '#5fe6ab'),
      dark: document.documentElement.dataset.theme !== 'light',
    }
    // The reticle is stroked over a wider halo in the ocean's color so it stays readable over the land too
    colors.reticle = colors.ink
    colors.reticleHalo = colors.oceanDeep
    if (skin?.fixedPalette) {
      Object.assign(colors, skin.palette)
      skyMinute = -1 // the sky skin mixes its own palette again on the next frame
    } else if (skin?.palette) {
      // Skinned land keeps a coastline that contrasts with the site's ocean.
      const { land, reticle, reticleHalo } = skin.palette
      Object.assign(colors, { land, reticle, reticleHalo, landEdge: alpha(colors.ink, 0.55) })
    }
  }

  const goal = () => CITIES[target].at
  const centered = () => geoDistance([view.lon, view.lat], goal()) < FOUND_RADIANS

  // Only the player's own finds score; the globe finding the city by itself just shows the way
  let scored = false
  const found = () => {
    scored = manualFind
    if (scored) score += 100
    burst = 1
    phase = 'found'
    phaseTime = 0
    events.onFound?.(target, score, manualFind)
  }

  const nextTarget = () => {
    target = (target + 1) % CITIES.length
    manualFind = false
    phase = 'search'
    phaseTime = 0
    events.onTarget?.(target)
  }

  const step = (s, dt) => {
    phaseTime += dt
    burst = Math.max(0, burst - dt * 1.3)
    if (party > 0) {
      party = Math.max(0, party - dt)
      if (!drag) view.lon = wrap(view.lon + PARTY_DEGREES_PER_SECOND * dt)
      return // the target cycling waits for the lap to end
    }
    if (drag) return
    idle += dt
    if (Math.abs(velocity) > 1) {
      view.lon = wrap(view.lon + velocity * dt)
      velocity *= Math.pow(0.04, dt) // a fling slows down over ~1 s
    } else {
      velocity = 0
    }
    if (phase === 'manual') {
      if (centered()) found()
      else if (idle > 3 && !velocity) { phase = 'search'; phaseTime = 0 }
    } else if (phase === 'search') {
      view.lon = wrap(view.lon + dt * 22)
      view.lat += (20 - view.lat) * Math.min(1, dt * 1.2)
      if (phaseTime > 2) { phase = 'seek'; phaseTime = 0 }
    } else if (phase === 'seek') {
      const k = Math.min(1, dt * 2.2)
      view.lon = wrap(view.lon + wrap(goal()[0] - view.lon) * k)
      view.lat += (goal()[1] - view.lat) * k
      if (centered() && geoDistance([view.lon, view.lat], goal()) < 0.01) found()
    } else if (phase === 'found' && phaseTime > 1.5) {
      nextTarget()
    }
  }

  let twilight = { key: '', bands: [] } // the twilight circles, rebuilt only when the sun has moved
  const drawTerminator = (ctx, path, sun) => {
    const night = antipode(sun)
    const key = night.map((v) => v.toFixed(1)).join()
    if (twilight.key !== key) twilight = { key, bands: TWILIGHT.map(([radius, fill]) => [geoCircle().center(night).radius(radius)(), fill]) }
    ctx.save(); ctx.beginPath(); path(sphere); ctx.clip()
    for (const [band, fill] of twilight.bands) {
      ctx.beginPath(); path(band); ctx.fillStyle = fill; ctx.fill()
    }
    ctx.restore()
    // The sun's glow where it stands overhead, when on this side
    if (geoDistance(sun, [view.lon, view.lat]) < Math.PI / 2) {
      const [x, y] = projection(sun)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 22)
      glow.addColorStop(0, 'rgba(255,210,122,0.85)'); glow.addColorStop(0.3, 'rgba(255,210,122,0.35)'); glow.addColorStop(1, 'rgba(255,210,122,0)')
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 22, 0, Math.PI * 2); ctx.fill()
    }
  }

  const drawSunlit = (ctx, cx, cy, r, sun) => {
    const n = Math.min(SUNLIT_BUFFER, Math.ceil(r * 2))
    if (sunlitBuffer?.n !== n) {
      const canvas = document.createElement('canvas')
      canvas.width = n; canvas.height = n
      sunlitBuffer = { canvas, n, image: canvas.getContext('2d').createImageData(n, n) }
    }
    const [l, p] = geoRotation(projection.rotate())(sun)
    paintSunlight(sunlitBuffer.image, n, [Math.cos(p * RAD) * Math.sin(l * RAD), Math.sin(p * RAD), Math.cos(p * RAD) * Math.cos(l * RAD)])
    sunlitBuffer.canvas.getContext('2d').putImageData(sunlitBuffer.image, 0, 0)
    ctx.drawImage(sunlitBuffer.canvas, cx - r, cy - r, r * 2, r * 2)
  }

  const drawCityLights = (ctx, sun, threshold) => {
    const levels = cityLightLevels(sun, threshold)
    CITY_LIGHTS.forEach((at, i) => {
      const k = levels[i]
      if (!k || geoDistance(at, [view.lon, view.lat]) > Math.PI / 2 - 0.05) return
      const [x, y] = projection(at)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, 7)
      glow.addColorStop(0, `rgba(255,200,97,${0.9 * k})`); glow.addColorStop(1, 'rgba(255,200,97,0)')
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 7, 0, Math.PI * 2); ctx.fill()
      ctx.fillStyle = `rgba(255,246,216,${k})`; ctx.beginPath(); ctx.arc(x, y, 1.2, 0, Math.PI * 2); ctx.fill()
    })
  }

  const draw = (s) => {
    const { ctx, w, h } = s
    const size = Math.min(w, h)
    const r = size * 0.4
    const cx = w / 2
    const cy = h / 2
    projection.scale(r).translate([cx, cy]).rotate([-view.lon, -view.lat])
    const path = geoPath(projection, ctx)
    ctx.clearRect(0, 0, w, h)
    const now = new Date()
    const sun = skin?.sun ? subsolarPoint(now) : null
    if (skin?.sun === 'sky' && Math.floor(now.getTime() / 6e4) !== skyMinute) {
      skyMinute = Math.floor(now.getTime() / 6e4)
      Object.assign(colors, skyPaletteAt(now))
    }

    // Halo, then the shaded ocean
    const halo = ctx.createRadialGradient(cx, cy, r * 0.95, cx, cy, r * 1.22)
    halo.addColorStop(0, alpha(colors.accent, colors.dark ? 0.22 : 0.16))
    halo.addColorStop(1, alpha(colors.accent, 0))
    ctx.fillStyle = halo
    ctx.fillRect(0, 0, w, h)
    const shade = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r * 1.05)
    shade.addColorStop(0, colors.ocean)
    shade.addColorStop(1, colors.oceanDeep)
    ctx.beginPath(); path(sphere); ctx.fillStyle = shade; ctx.fill()
    ctx.lineWidth = 1.2; ctx.strokeStyle = colors.line; ctx.stroke()

    ctx.beginPath(); path(graticule); ctx.lineWidth = 0.6; ctx.strokeStyle = colors.graticule; ctx.stroke()
    const disco = skin?.disco && !s.reduced
    const [dr, dg, db] = disco ? discoRgb(discoFrameTime()) : []
    ctx.beginPath(); path(land)
    ctx.fillStyle = disco ? `rgb(${Math.round(dr * 255)}, ${Math.round(dg * 255)}, ${Math.round(db * 255)})` : colors.land
    ctx.fill()
    ctx.lineWidth = 0.7; ctx.strokeStyle = colors.landEdge; ctx.stroke()
    if (skin?.sun === 'terminator') drawTerminator(ctx, path, sun)
    if (skin?.sun === 'sunlit') drawSunlit(ctx, cx, cy, r, sun)
    if (skin?.sun === 'terminator' || skin?.sun === 'sunlit') drawCityLights(ctx, sun, skin.sun === 'sunlit' ? -3 : -4)

    // Routes: dashes that run along the arcs
    ctx.save()
    ctx.setLineDash([5, 5])
    ctx.lineDashOffset = -s.time * 20
    ctx.lineWidth = 1.8
    ctx.lineCap = 'round'
    for (const route of ROUTES) {
      ctx.beginPath(); path(route.line)
      ctx.strokeStyle = route.tone === 'accent' ? colors.accent : colors.accent2
      ctx.stroke()
    }
    ctx.restore()

    // Stopovers, the target pinging
    const center = [view.lon, view.lat]
    ctx.font = mono(Math.max(9, size * 0.026), 700)
    CITIES.forEach((c, i) => {
      if (geoDistance(center, c.at) > Math.PI / 2 - 0.02) return
      const [x, y] = projection(c.at)
      const isTarget = i === target
      if (isTarget && !s.reduced) {
        const t = (s.time % 1.6) / 1.6
        ctx.beginPath(); ctx.arc(x, y, 5 + t * 15, 0, Math.PI * 2)
        ctx.strokeStyle = alpha(colors.accent, 0.9 * (1 - t)); ctx.lineWidth = 2; ctx.stroke()
      }
      ctx.beginPath(); ctx.arc(x, y, isTarget ? 6 : 3.5, 0, Math.PI * 2)
      ctx.fillStyle = isTarget ? colors.accent : colors.muted; ctx.fill()
      ctx.lineWidth = 1.5; ctx.strokeStyle = colors.oceanDeep; ctx.stroke()
      // A halo in the ocean's color keeps the code readable over the land as over the sea
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = colors.oceanDeep
      ctx.strokeText(c.code, x + 8, y - 8)
      ctx.fillStyle = colors.ink
      ctx.fillText(c.code, x + 8, y - 8)
    })

    // The plane, nose along its route
    if (!s.reduced) {
      const u = (s.time / FLIGHT_SECONDS) % 1
      const a = FLIGHT(u)
      if (geoDistance(center, a) < Math.PI / 2 - 0.05) {
        const [x1, y1] = projection(a)
        const [x2, y2] = projection(FLIGHT(Math.min(1, u + 0.01)))
        ctx.save()
        ctx.translate(x1, y1)
        ctx.rotate(Math.atan2(y2 - y1, x2 - x1))
        ctx.scale(size / 400, size / 400)
        ctx.beginPath()
        ctx.moveTo(-8, -2); ctx.lineTo(7, 0); ctx.lineTo(-8, 2); ctx.lineTo(-5, 0); ctx.closePath()
        ctx.moveTo(-2, -7); ctx.lineTo(2, 0); ctx.lineTo(-2, 7); ctx.closePath()
        ctx.fillStyle = colors.dark ? colors.plane : colors.ink
        ctx.fill()
        ctx.restore()
      }
    }

    // Reticle, and the +100 burst
    const ret = r * 0.09
    ctx.beginPath()
    ctx.arc(cx, cy, ret, 0, Math.PI * 2)
    for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
      ctx.moveTo(cx + dx * (ret + 6), cy + dy * (ret + 6))
      ctx.lineTo(cx + dx * (ret + 14), cy + dy * (ret + 14))
    }
    ctx.lineJoin = 'round'
    ctx.lineWidth = 4
    ctx.strokeStyle = colors.reticleHalo
    ctx.stroke()
    ctx.lineWidth = 1.6
    ctx.strokeStyle = phase === 'found' ? colors.success : colors.reticle
    ctx.stroke()
    if (burst > 0) {
      const b = 1 - burst
      ctx.globalAlpha = burst
      ctx.beginPath(); ctx.arc(cx, cy, ret + b * r * 0.55, 0, Math.PI * 2)
      ctx.lineWidth = 3; ctx.strokeStyle = colors.success; ctx.stroke()
      if (scored) {
        ctx.font = mono(Math.max(13, size * 0.042), 700)
        ctx.textAlign = 'center'
        ctx.fillStyle = colors.successStrong
        ctx.fillText('+100', cx, cy - ret - 12 - b * 20)
        ctx.textAlign = 'start'
      }
      ctx.globalAlpha = 1
    }

    // Confetti bursting from the center, then falling, for the easter egg
    if (party > 0 && !s.reduced) {
      const t = PARTY_SECONDS - party
      const fade = Math.min(1, party / 1)
      for (let i = 0; i < CONFETTI; i++) {
        const angle = noise(i, 1) * Math.PI * 2
        const speed = (0.25 + noise(i, 2) * 0.6) * r
        const x = cx + Math.cos(angle) * speed * Math.min(t, 1.2)
        const y = cy + Math.sin(angle) * speed * Math.min(t, 1.2) + 0.12 * r * t * t * 2
        ctx.save()
        ctx.translate(x, y)
        ctx.rotate(t * (2 + noise(i, 3) * 6) + i)
        ctx.globalAlpha = fade
        ctx.fillStyle = `hsl(${CONFETTI_HUES[i % CONFETTI_HUES.length]} 95% 60%)`
        if (i % 3 === 0) {
          ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill()
        } else {
          ctx.fillRect(-4, -2, 8, 4)
        }
        ctx.restore()
      }
    }
  }

  return (s) => {
    readColors(s)
    const degreesPerPixel = () => 180 / (Math.PI * Math.min(s.w, s.h) * 0.4)
    return {
      frame(state, dt) {
        if (!state.reduced) step(state, dt)
        draw(state)
      },
      theme: readColors,
      setSkin(next) {
        skin = next?.palette ? next : null
        if (latest) readColors(latest)
      },
      // The easter egg's victory lap (no spin or confetti under reduced motion)
      celebrate() {
        if (!latest?.reduced) party = PARTY_SECONDS
      },
      pointerdown(state, e) {
        drag = { x: e.clientX, y: e.clientY, lon: view.lon, lat: view.lat, t: performance.now(), lastX: e.clientX }
        velocity = 0
        idle = 0
        state.canvas.setPointerCapture?.(e.pointerId)
      },
      pointermove(state, e) {
        if (!drag) return
        const k = degreesPerPixel()
        const now = performance.now()
        const dtMove = Math.max(1, now - drag.t) / 1000
        velocity = (-(e.clientX - drag.lastX) * k) / dtMove
        drag.t = now
        drag.lastX = e.clientX
        view.lon = wrap(drag.lon - (e.clientX - drag.x) * k)
        // Mouse and finger tilt alike (same feel as the app). On touch screens a drag that starts vertically scrolls the
        // page instead (touch-action: pan-y, the browser cancels the pointer); one that starts sideways keeps the globe.
        view.lat = Math.max(-70, Math.min(70, drag.lat + (e.clientY - drag.y) * k))
        idle = 0
        if (phase !== 'found') {
          phase = 'manual'
          manualFind = true
          if (state.reduced && centered()) found()
        }
      },
      pointerup() {
        if (!drag) return
        // A fling keeps the globe turning; a drag that stopped before the release does not
        velocity = performance.now() - drag.t > 120 ? 0 : Math.max(-400, Math.min(400, velocity))
        drag = null
        idle = 0
      },
      // Keyboard: arrows turn the globe by 10°
      nudge(state, dLon, dLat) {
        view.lon = wrap(view.lon + dLon)
        view.lat = Math.max(-70, Math.min(70, view.lat + dLat))
        idle = 0
        if (phase !== 'found') { phase = 'manual'; manualFind = true }
        // 10° steps can't hit the reticle's 3.4°: close enough snaps onto the city
        if (phase !== 'found' && geoDistance([view.lon, view.lat], goal()) < 0.15) {
          view = { lon: goal()[0], lat: goal()[1] }
          found()
        }
      },
      get target() { return target },
    }
  }
}
