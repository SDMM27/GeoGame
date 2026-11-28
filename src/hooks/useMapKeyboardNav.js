import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import countries from '../data/countriesWithDifficulty_FR.json'
import { countryBorders } from '../data/countryBorders'
import { NON_CLICKABLE_MAP_AREAS } from '../utils/mapInteraction'
import { MAP_COLORS } from '../utils/mapColors'
import { KEY_DIRECTIONS, buildNeighbors, countryAnchors, nearestCountry } from '../utils/mapKeyboardNav'
import { getCountryName } from '../utils/getCountryName'

const CURSOR_STYLE = { fill: false, color: MAP_COLORS.hoverStroke, weight: 3, dashArray: '6 4' }

/** What the live region says for the country under the cursor: its name only once the player knows it. */
export function describeCountry(name, { t, language, isKnown, isTried }) {
  const props = countries.features.find(f => f.properties.ADMIN === name)?.properties
  if (!props) return ''
  if (isKnown?.(name)) return t('map_keyboard.known', { name: getCountryName(props.ISO_A2, language) || name })
  const borders = countryBorders[props.ISO_A2]?.length ?? 0
  const where = t(`continents.${props.continent}`, props.continent)
  const hint = borders
    ? t('map_keyboard.hint', { continent: where, count: borders })
    : t('map_keyboard.hint_no_border', { continent: where })
  return isTried?.(name) ? t('map_keyboard.tried', { hint }) : hint
}

/**
 * Keyboard play on a map where a click answers (RGAA: every mouse-only feature needs a keyboard equivalent).
 * The map takes the focus; the arrows move a cursor to the neighbouring country, Enter or Space answers with it,
 * + and - zoom. Leaflet's own keyboard handler must be off (`keyboard={false}`): its arrows would pan the map.
 * The live region describes the country under the cursor without naming it (continent, land borders), unless
 * `isKnown` says the player already found or was shown it.
 */
export function useMapKeyboardNav({ map, enabled = true, continent = null, onSelect, isKnown, isTried, t, language }) {
  const [announcement, setAnnouncement] = useState('')
  const cursorRef = useRef(null)
  const cursorLayerRef = useRef(null)
  const graphRef = useRef(null)
  // The latest callbacks, so a parent's new functions on each render don't rebind the listeners
  const latest = useRef({})
  latest.current = { onSelect, isKnown, isTried, t, language }

  useEffect(() => {
    graphRef.current = null
    cursorRef.current = null
  }, [continent])

  useEffect(() => {
    if (!map || !enabled) return undefined
    const el = map.getContainer()
    el.tabIndex = 0
    el.setAttribute('role', 'application')
    el.setAttribute('aria-label', latest.current.t('map_keyboard.label'))

    const describe = (name) => describeCountry(name, latest.current)

    // Built on first use: the geometries are loaded on demand (src/data/countryGeometry.js)
    const graph = () => {
      if (graphRef.current) return graphRef.current
      const inPlay = countries.features.filter(f =>
        f.geometry && !NON_CLICKABLE_MAP_AREAS.has(f.properties.ADMIN) && (!continent || f.properties.continent === continent))
      if (!inPlay.length) return null
      const anchors = countryAnchors(inPlay)
      const names = Object.keys(anchors)
      graphRef.current = { anchors, names, neighbors: buildNeighbors(anchors, names) }
      return graphRef.current
    }

    const clearCursor = () => {
      cursorLayerRef.current?.remove()
      cursorLayerRef.current = null
    }

    const moveTo = (name) => {
      const g = graphRef.current
      if (!g || !name || !g.anchors[name]) return
      cursorRef.current = name
      clearCursor()
      const feature = countries.features.find(f => f.properties.ADMIN === name)
      cursorLayerRef.current = L.geoJSON(feature, { style: CURSOR_STYLE, interactive: false }).addTo(map)
      const { lat, lng } = g.anchors[name]
      if (!map.getBounds().pad(-0.15).contains([lat, lng])) map.panTo([lat, lng])
      setAnnouncement(describe(name))
    }

    const onFocus = () => {
      const g = graph()
      if (!g) return
      const c = map.getCenter()
      moveTo(g.anchors[cursorRef.current] ? cursorRef.current : nearestCountry(g.anchors, g.names, { lat: c.lat, lng: c.lng }))
    }
    const onKeyDown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey || e.target !== el) return
      const dir = KEY_DIRECTIONS[e.key]
      if (dir) {
        e.preventDefault()
        const g = graph()
        if (!g) return
        const from = cursorRef.current
        moveTo(from ? (g.neighbors[from]?.[dir] ?? from) : g.names[0])
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        const name = cursorRef.current
        if (!name) return
        latest.current.onSelect?.(name)
        // The answer may have marked it found or tried: say so once React has updated
        setTimeout(() => cursorRef.current === name && setAnnouncement(describe(name)), 50)
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        map.zoomIn()
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        map.zoomOut()
      }
    }
    el.addEventListener('focus', onFocus)
    el.addEventListener('blur', clearCursor)
    el.addEventListener('keydown', onKeyDown)
    return () => {
      el.removeEventListener('focus', onFocus)
      el.removeEventListener('blur', clearCursor)
      el.removeEventListener('keydown', onKeyDown)
      clearCursor()
      el.removeAttribute('tabindex')
      el.removeAttribute('role')
      el.removeAttribute('aria-label')
    }
  }, [map, enabled, continent])

  // The label follows the language
  useEffect(() => {
    if (map && enabled) map.getContainer().setAttribute('aria-label', t('map_keyboard.label'))
  }, [map, enabled, t, language])

  return { announcement }
}
