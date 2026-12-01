import { mulberry32 } from './prng'

/**
 * Trouve le chemin le plus court entre deux pays (BFS).
 * @param {string} startISO - Code ISO A2 du pays de départ
 * @param {string} targetISO - Code ISO A2 du pays d'arrivée
 * @param {Record<string, string[]>} borders - Objet d'adjacence
 * @returns {string[] | null} Tableau de codes ISO du chemin, ou null si aucun chemin
 */
export function findShortestPath(startISO, targetISO, borders) {
  if (startISO === targetISO) return [startISO]
  const queue = [[startISO]]
  const visited = new Set([startISO])
  while (queue.length > 0) {
    const path = queue.shift()
    const current = path[path.length - 1]
    for (const neighbor of (borders[current] ?? [])) {
      if (neighbor === targetISO) return [...path, neighbor]
      if (!visited.has(neighbor)) {
        visited.add(neighbor)
        queue.push([...path, neighbor])
      }
    }
  }
  return null
}

/**
 * Retourne le nombre minimal de frontières à traverser entre deux pays.
 * @returns {number | null}
 */
export function getOptimalLength(startISO, targetISO, borders) {
  const path = findShortestPath(startISO, targetISO, borders)
  return path ? path.length - 1 : null
}

/**
 * Vérifie si deux pays partagent une frontière terrestre.
 */
export function isNeighbor(isoA, isoB, borders) {
  return (borders[isoA] ?? []).includes(isoB)
}

/**
 * BFS depuis un pays — retourne un objet { iso: distance }.
 */
export function bfsDistances(startISO, borders) {
  const dist = { [startISO]: 0 }
  const queue = [startISO]
  while (queue.length) {
    const cur = queue.shift()
    for (const nb of (borders[cur] ?? [])) {
      if (!(nb in dist)) {
        dist[nb] = dist[cur] + 1
        queue.push(nb)
      }
    }
  }
  return dist
}

/**
 * Vérifie si la liste d'ISOs forme un chemin connecté de start à target
 * (chaque pays adjacent au suivant dans la chaîne).
 */
export function isPathComplete(chainISOs, startISO, targetISO, borders) {
  if (!chainISOs.includes(targetISO)) return false
  const chainSet = new Set(chainISOs)
  const visited = new Set([startISO])
  const queue = [startISO]
  while (queue.length) {
    const cur = queue.shift()
    if (cur === targetISO) return true
    for (const nb of (borders[cur] ?? [])) {
      if (chainSet.has(nb) && !visited.has(nb)) {
        visited.add(nb)
        queue.push(nb)
      }
    }
  }
  return false
}

/**
 * Retourne la liste des pays éligibles (au moins une frontière).
 */
export function getEligibleCountries(borders) {
  return Object.entries(borders)
    .filter(([, neighbors]) => neighbors.length > 0)
    .map(([iso]) => iso)
}

/**
 * Calcule le score final.
 * score = max(1, optimalLength × 2 - stepsUsed - wrongGuesses × 0.5 - revealed)
 * (revealed : pays donnés par « Dis-moi le suivant », un point chacun)
 */
export function computeScore(optimalLength, stepsUsed, wrongGuessCount, revealedCount = 0) {
  return Math.max(1, optimalLength * 2 - stepsUsed - wrongGuessCount * 0.5 - revealedCount)
}

/**
 * Sélectionne une paire aléatoire de pays avec un chemin d'au moins minPathLength étapes.
 * @param {Record<string, string[]>} borders
 * @param {number} minPathLength - Nombre minimum d'étapes (défaut : 3)
 * @param {() => number} rng - Générateur de nombres aléatoires (défaut : Math.random)
 * @returns {{ startISO: string, targetISO: string, optimalLength: number }}
 */
export function selectRandomPair(borders, minPathLength = 3, rng = Math.random) {
  const eligible = getEligibleCountries(borders)
  for (let attempt = 0; attempt < 2000; attempt++) {
    const startISO = eligible[Math.floor(rng() * eligible.length)]
    const targetISO = eligible[Math.floor(rng() * eligible.length)]
    if (startISO === targetISO) continue
    const length = getOptimalLength(startISO, targetISO, borders)
    if (length !== null && length >= minPathLength) {
      return { startISO, targetISO, optimalLength: length }
    }
  }
  throw new Error('Impossible de trouver une paire valide après 2000 tentatives.')
}

// Continents de départ, tirés à poids égaux. L'Océanie n'a qu'une frontière terrestre (Papouasie–Indonésie).
export const START_CONTINENTS = ['Afrique', 'Europe', 'Asie', 'Amériques']

/**
 * Tire une paire en équilibrant les continents : un continent de départ à poids égaux, un pays de départ
 * dans ce continent, puis une arrivée parmi tous les pays atteignables par la terre (au moins minPathLength
 * frontières). Sans cela, l'Afrique-Eurasie (136 pays reliés) écrasait les Amériques (26 pays).
 * @param {Record<string, string>} continentOf - ISO A2 → continent
 */
export function selectBalancedPair(borders, continentOf, minPathLength = 3, rng = Math.random) {
  const eligible = getEligibleCountries(borders)
  const groups = START_CONTINENTS
    .map(c => eligible.filter(iso => continentOf[iso] === c))
    .filter(g => g.length > 0)
  for (let attempt = 0; attempt < 200; attempt++) {
    const group = groups[Math.floor(rng() * groups.length)]
    const startISO = group[Math.floor(rng() * group.length)]
    const dist = bfsDistances(startISO, borders)
    const targets = Object.keys(dist).filter(iso => dist[iso] >= minPathLength).sort()
    if (targets.length === 0) continue
    const targetISO = targets[Math.floor(rng() * targets.length)]
    return { startISO, targetISO, optimalLength: dist[targetISO] }
  }
  throw new Error('Impossible de trouver une paire valide après 200 tentatives.')
}

// Premier jour tiré avec selectBalancedPair : les jours d'avant gardent leur route.
export const BALANCED_DAILY_SINCE = '2026-12-02'

/**
 * Converts a date string (YYYY-MM-DD) to a numeric seed.
 */
function dateToSeed(dateString) {
  return dateString.split('').reduce((acc, c) => (acc * 31 + c.charCodeAt(0)) | 0, 0) >>> 0
}

/**
 * Retourne la paire du jour (identique pour tous les joueurs).
 * @param {Record<string, string[]>} borders
 * @param {string} dateString - Format YYYY-MM-DD
 * @param {Record<string, string> | null} continentOf - ISO A2 → continent ; tirage équilibré à partir de BALANCED_DAILY_SINCE
 */
export function getDailyPair(borders, dateString, continentOf = null) {
  const rng = mulberry32(dateToSeed(dateString))
  if (continentOf && dateString >= BALANCED_DAILY_SINCE) return selectBalancedPair(borders, continentOf, 3, rng)
  return selectRandomPair(borders, 3, rng)
}

/**
 * Pays qui manquent pour relier le départ à l'arrivée, compte tenu de ceux déjà trouvés.
 * Plus court chemin où traverser un pays déjà trouvé (ou l'arrivée) ne coûte rien : il part des pays
 * reliés au départ et va vers l'arrivée, en réutilisant les pays trouvés plus loin sur la route.
 * Les indices suivent donc la route du joueur, pas le chemin optimal tiré en début de partie.
 * @param {string[]} chainISOs - Pays trouvés (hors erreurs), départ compris
 * @returns {string[]} Pays manquants, du côté du départ vers l'arrivée ([] si la route est complète)
 */
export function findMissingCountries(chainISOs, startISO, targetISO, borders) {
  const known = new Set([...chainISOs, startISO, targetISO])
  const cost = { [startISO]: 0 }
  const prev = {}
  const deque = [startISO]
  while (deque.length) {
    const cur = deque.shift()
    if (cur === targetISO) break
    for (const nb of (borders[cur] ?? [])) {
      const step = known.has(nb) ? 0 : 1
      const next = cost[cur] + step
      if (nb in cost && cost[nb] <= next) continue
      cost[nb] = next
      prev[nb] = cur
      if (step === 0) deque.unshift(nb)
      else deque.push(nb)
    }
  }
  if (!(targetISO in cost)) return []
  const missing = []
  for (let iso = prev[targetISO]; iso && iso !== startISO; iso = prev[iso]) {
    if (!known.has(iso)) missing.unshift(iso)
  }
  return missing
}
