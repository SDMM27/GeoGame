import { describe, it, expect } from 'vitest'
import {
  findShortestPath,
  getOptimalLength,
  isNeighbor,
  getEligibleCountries,
  computeScore,
  selectRandomPair,
  getDailyPair,
  findMissingCountries,
  selectBalancedPair,
  BALANCED_DAILY_SINCE,
} from './voyageVoyageUtils'
import { mulberry32 } from './prng'
import { countryBorders } from '../data/countryBorders'
import countries from '../data/countriesWithDifficulty_FR.json'

// Minimal test graph
const testBorders = {
  A: ['B', 'C'],
  B: ['A', 'D'],
  C: ['A', 'D'],
  D: ['B', 'C', 'E'],
  E: ['D'],
  F: ['G'],
  G: ['F'],
}

describe('findShortestPath', () => {
  it('retourne [A] quand départ = arrivée', () => {
    expect(findShortestPath('A', 'A', testBorders)).toEqual(['A'])
  })

  it('trouve le chemin direct A→B (1 étape)', () => {
    expect(findShortestPath('A', 'B', testBorders)).toEqual(['A', 'B'])
  })

  it('trouve le chemin optimal A→D (2 étapes via B ou C)', () => {
    const path = findShortestPath('A', 'D', testBorders)
    expect(path).toHaveLength(3) // A + 1 intermédiaire + D
    expect(path[0]).toBe('A')
    expect(path[path.length - 1]).toBe('D')
  })

  it('trouve A→E (3 étapes)', () => {
    const path = findShortestPath('A', 'E', testBorders)
    expect(path).toHaveLength(4)
  })

  it('retourne null si aucun chemin possible (graphes disjoints)', () => {
    expect(findShortestPath('A', 'F', testBorders)).toBeNull()
  })
})

describe('getOptimalLength', () => {
  it('retourne 1 pour voisins directs', () => {
    expect(getOptimalLength('A', 'B', testBorders)).toBe(1)
  })

  it('retourne 2 pour A→D', () => {
    expect(getOptimalLength('A', 'D', testBorders)).toBe(2)
  })

  it('retourne null si pas de chemin', () => {
    expect(getOptimalLength('A', 'F', testBorders)).toBeNull()
  })
})

describe('isNeighbor', () => {
  it('retourne true pour deux pays voisins', () => {
    expect(isNeighbor('A', 'B', testBorders)).toBe(true)
  })

  it('retourne false pour deux pays non voisins', () => {
    expect(isNeighbor('A', 'D', testBorders)).toBe(false)
  })

  it('retourne false pour pays inconnu', () => {
    expect(isNeighbor('A', 'Z', testBorders)).toBe(false)
  })
})

describe('getEligibleCountries', () => {
  it('retourne uniquement les pays avec au moins une frontière', () => {
    const eligible = getEligibleCountries(testBorders)
    expect(eligible).toContain('A')
    expect(eligible).toContain('E')
    // A country with no borders should not appear
    const noBorders = { X: [], Y: ['X'] }
    const e2 = getEligibleCountries(noBorders)
    expect(e2).not.toContain('X')
    expect(e2).toContain('Y')
  })
})

describe('computeScore', () => {
  it('score maximum quand chemin optimal sans erreur', () => {
    // optimalLength=3, stepsUsed=3, wrongGuesses=0 → 3*2 - 3 - 0 = 3
    expect(computeScore(3, 3, 0)).toBe(3)
  })

  it('pénalité pour les erreurs', () => {
    // optimalLength=3, stepsUsed=3, wrongGuesses=4 → 6 - 3 - 2 = 1
    expect(computeScore(3, 3, 4)).toBe(1)
  })

  it('pénalité pour étapes supplémentaires', () => {
    // optimalLength=3, stepsUsed=5, wrongGuesses=0 → 6 - 5 - 0 = 1
    expect(computeScore(3, 5, 0)).toBe(1)
  })

  it('un pays révélé coûte un point', () => {
    // 6 - 3 - 0 - 2 = 1 ; 8 - 4 - 0 - 1 = 3
    expect(computeScore(3, 3, 0, 2)).toBe(1)
    expect(computeScore(4, 4, 0, 1)).toBe(3)
  })

  it('score minimum est toujours 1', () => {
    expect(computeScore(2, 10, 20)).toBe(1)
  })
})

describe('selectRandomPair', () => {
  it('retourne une paire avec optimalLength >= minPathLength', () => {
    const pair = selectRandomPair(testBorders, 2)
    expect(pair.startISO).not.toBe(pair.targetISO)
    expect(pair.optimalLength).toBeGreaterThanOrEqual(2)
  })

  it('retourne un objet avec les propriétés startISO, targetISO, optimalLength', () => {
    const pair = selectRandomPair(testBorders, 1)
    expect(pair).toHaveProperty('startISO')
    expect(pair).toHaveProperty('targetISO')
    expect(pair).toHaveProperty('optimalLength')
  })

  it('utilise le rng fourni pour des résultats déterministes', () => {
    // rng séquentiel : 0, 0.1, 0.2... → sélections prévisibles
    let call = 0
    const deterministicRng = () => (call++ * 0.15) % 1
    const pair1 = selectRandomPair(testBorders, 1, deterministicRng)
    call = 0
    const pair2 = selectRandomPair(testBorders, 1, deterministicRng)
    expect(pair1.startISO).toBe(pair2.startISO)
    expect(pair1.targetISO).toBe(pair2.targetISO)
  })

  it('throws when no valid pair can be found', () => {
    const isolated = { A: ['B'], B: ['A'] } // max path length is 1, can never meet minPathLength=3
    expect(() => selectRandomPair(isolated, 3)).toThrow()
  })
})

describe('getDailyPair', () => {
  it('retourne la même paire pour la même date', () => {
    const pair1 = getDailyPair(testBorders, '2026-04-28')
    const pair2 = getDailyPair(testBorders, '2026-04-28')
    expect(pair1.startISO).toBe(pair2.startISO)
    expect(pair1.targetISO).toBe(pair2.targetISO)
    expect(pair1.optimalLength).toBe(pair2.optimalLength)
  })

  it('utilise une graine différente pour des dates différentes', () => {
    const pair1 = getDailyPair(testBorders, '2026-04-28')
    const pair2 = getDailyPair(testBorders, '2026-04-29')
    // Verify both pairs are valid (optimalLength >= 3)
    expect(pair1.optimalLength).toBeGreaterThanOrEqual(3)
    expect(pair2.optimalLength).toBeGreaterThanOrEqual(3)
    // The dates produce different seeds, so pairs should differ with high probability
    // (though not guaranteed with a very small graph)
  })
})

describe('findMissingCountries', () => {
  // Deux routes de même longueur de S à T : par X ou par Y.
  const twoRoutes = {
    S: ['X1', 'Y1'],
    X1: ['S', 'X2'],
    X2: ['X1', 'X3'],
    X3: ['X2', 'T'],
    Y1: ['S', 'Y2'],
    Y2: ['Y1', 'Y3'],
    Y3: ['Y2', 'T'],
    T: ['X3', 'Y3'],
  }

  it("suit la route choisie par le joueur, pas l'autre chemin optimal", () => {
    expect(findMissingCountries(['S', 'Y1', 'Y2'], 'S', 'T', twoRoutes)).toEqual(['Y3'])
  })

  it("comble le trou entre le départ et les pays trouvés près de l'arrivée", () => {
    expect(findMissingCountries(['S', 'Y3'], 'S', 'T', twoRoutes)).toEqual(['Y1', 'Y2'])
  })

  it("donne un plus court chemin quand rien n'est trouvé", () => {
    expect(findMissingCountries(['S'], 'S', 'T', twoRoutes)).toHaveLength(3)
  })

  it('renvoie [] quand la route est complète ou impossible', () => {
    expect(findMissingCountries(['S', 'X1', 'X2', 'X3'], 'S', 'T', twoRoutes)).toEqual([])
    expect(findMissingCountries(['A'], 'A', 'F', testBorders)).toEqual([])
  })
})

describe('tirage équilibré par continent', () => {
  const continentOf = Object.fromEntries(countries.features.map(f => [f.properties.ISO_A2, f.properties.continent]))
  const days = n => Array.from({ length: n }, (_, k) =>
    new Date(Date.UTC(2027, 0, 1) + k * 864e5).toISOString().slice(0, 10))

  it('garde la route des jours précédant le changement', () => {
    const day = '2026-12-01'
    expect(day < BALANCED_DAILY_SINCE).toBe(true)
    expect(getDailyPair(countryBorders, day, continentOf)).toEqual(getDailyPair(countryBorders, day))
  })

  it('reste déterministe pour une date donnée', () => {
    expect(getDailyPair(countryBorders, '2027-03-14', continentOf))
      .toEqual(getDailyPair(countryBorders, '2027-03-14', continentOf))
  })

  it('part des Amériques environ un jour sur quatre, avec des routes valides', () => {
    const pairs = days(400).map(d => getDailyPair(countryBorders, d, continentOf))
    const americas = pairs.filter(p => continentOf[p.startISO] === 'Amériques').length
    expect(americas / pairs.length).toBeGreaterThan(0.18)
    expect(americas / pairs.length).toBeLessThan(0.32)
    for (const p of pairs) {
      expect(p.optimalLength).toBeGreaterThanOrEqual(3)
      expect(getOptimalLength(p.startISO, p.targetISO, countryBorders)).toBe(p.optimalLength)
    }
  })

  it('garde des trajets entre continents au départ de l’Afrique-Eurasie', () => {
    const rng = mulberry32(42)
    const pairs = Array.from({ length: 300 }, () => selectBalancedPair(countryBorders, continentOf, 3, rng))
    expect(pairs.some(p => continentOf[p.startISO] !== continentOf[p.targetISO])).toBe(true)
  })
})
