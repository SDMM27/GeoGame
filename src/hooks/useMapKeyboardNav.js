import { useCallback, useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import countries from '../data/countriesWithDifficulty_FR.json'
import { countryBorders } from '../data/countryBorders'
import { NON_CLICKABLE_MAP_AREAS } from '../utils/mapInteraction'
import { MAP_COLORS } from '../utils/mapColors'
import { KEY_DIRECTIONS, buildNeighbors, countryAnchors, nearestCountry } from '../utils/mapKeyboardNav'
import { getCountryName } from '../utils/getCountryName'

const CURSOR_STYLE = { fill: false, color: MAP_COLORS.hoverStroke, weight: 3, dashArray: '6 4' }

/**
 * Keyboard play on a placement map (RGAA: every click-only feature needs a keyboard equivalent).
 * The map takes the focus; the arrows move a cursor to the neighbouring country, Enter or Space answers with it,
 * + and - zoom. Leaflet's own keyboard handler must be off (`keyboard={false}`): its arrows would pan the map.
 * The live region describes the country under the cursor without naming it (continent, land borders), unless the
 * player already found or was shown it.
 */
export function useMapKeyboardNav({ map, enabled, continent, onSelect, foundCountriesRef, shownCountriesRef, t, language }) {
  const [announcement, setAnnouncement] = useState('')
  const cursorRef = useRef(null)
  const cursorLayerRef = useRef(null)
  const graphRef = useRef(null)

  // Built on first use: the geometries are loaded on demand (src/data/countryGeometry.js)
  const graph = useCallback(() => {
    if (graphRef.current) return graphRef.current
    const inPlay = countries.features.filter(f =>
      f.geometry && !NON_CLICKABLE_MAP_AREAS.has(f.properties.ADMIN) && (!continent || f.properties.continent === continent))
    if (!inPlay.length) return null
    const anchors = countryAnchors(inPlay)
    const names = Object.keys(anchors)
    graphRef.current = { anchors, names, neighbors: buildNeighbors(anchors, names) }
    return graphRef.current
  }, [continent])

  useEffect(() => { graphRef.current = null }, [continent])

  const describe = useCallback((name) => {
    const props = countries.features.find(f => f.properties.ADMIN === name)?.properties
    if (!props) return ''
    if (foundCountriesRef?.current.has(name) || shownCountriesRef?.current.has(name)) {
      return t('map_keyboard.known', { name: getCountryName(props.ISO_A2, language) || name })
    }
    const borders = countryBorders[props.ISO_A2]?.length ?? 0
    const where = t(`continents.${props.continent}`, props.continent)
    return borders
      ? t('map_keyboard.hint', { continent: where, count: borders })
      : t('map_keyboard.hint_no_border', { continent: where })
  }, [foundCountriesRef, shownCountriesRef, t, language])

  const moveTo = useCallback((name) => {
    const g = graphRef.current
    if (!map || !g || !name) return
    cursorRef.current = name
    cursorLayerRef.current?.remove()
    const feature = countries.features.find(f => f.properties.ADMIN === name)
    cursorLayerRef.current = L.geoJSON(feature, { style: CURSOR_STYLE, interactive: false }).addTo(map)
    const { lat, lng } = g.anchors[name]
    if (!map.getBounds().pad(-0.15).contains([lat, lng])) map.panTo([lat, lng])
    setAnnouncement(describe(name))
  }, [map, describe])

  const clearCursor = useCallback(() => {
    cursorLayerRef.current?.remove()
    cursorLayerRef.current = null
  }, [])

  useEffect(() => {
    if (!map || !enabled) return undefined
    const el = map.getContainer()
    el.tabIndex = 0
    el.setAttribute('role', 'application')
    el.setAttribute('aria-label', t('map_keyboard.label'))

    const onFocus = () => {
      const g = graph()
      if (!g) return
      const c = map.getCenter()
      moveTo(cursorRef.current && g.anchors[cursorRef.current] ? cursorRef.current : nearestCountry(g.anchors, g.names, { lat: c.lat, lng: c.lng }))
    }
    const onKeyDown = (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return
      const dir = KEY_DIRECTIONS[e.key]
      if (dir) {
        e.preventDefault()
        const g = graph()
        if (!g) return
        const from = cursorRef.current
        moveTo(from ? (g.neighbors[from]?.[dir] ?? from) : g.names[0])
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        if (cursorRef.current) onSelect(cursorRef.current)
        // The answer may have marked it found: say so
        setTimeout(() => cursorRef.current && setAnnouncement(describe(cursorRef.current)), 0)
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
    }
  }, [map, enabled, graph, moveTo, clearCursor, onSelect, describe, t])

  return { announcement }
}
