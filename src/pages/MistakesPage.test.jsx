import React from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import MistakesPage from './MistakesPage'
import { mistakes as labels } from '../i18n/locales/fr.json'
import { GAME_TYPES } from '../utils/gameTypes'
import { STORAGE_KEY, recordAnswer } from '../utils/mistakes'

vi.mock('../components/NavBar', () => ({ default: () => null }))

function seed(data) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

function GameRouteProbe() {
  const { state } = useLocation()
  return <p>map game {state?.gameType}</p>
}

function renderPage() {
  render(
    <MemoryRouter initialEntries={['/mistakes']}>
      <Routes>
        <Route path="/mistakes" element={<MistakesPage />} />
        <Route path="/flag-game" element={<p>flag game</p>} />
        <Route path="/game" element={<GameRouteProbe />} />
      </Routes>
    </MemoryRouter>
  )
}

describe('MistakesPage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(cleanup)

  it('shows an empty state when nothing was missed', () => {
    renderPage()
    expect(screen.getByText(labels.empty_all)).toBeTruthy()
    expect(screen.queryByText(/Rejouer mes erreurs/)).toBeNull()
  })

  it('lists the missed countries and replays flags', () => {
    const now = Date.now()
    seed({ [GAME_TYPES.FLAGS]: { France: { misses: 3, lastMissAt: now, cleared: 1 }, Japon: { misses: 1, lastMissAt: now, cleared: 0 } } })
    renderPage()
    expect(screen.getByText('France')).toBeTruthy()
    expect(screen.getByText('Japon')).toBeTruthy()
    expect(screen.getAllByText(/3 erreurs/).length).toBe(1)
    fireEvent.click(screen.getByRole('button', { name: /Rejouer mes erreurs · 2 pays/ }))
    expect(screen.getByText('flag game')).toBeTruthy()
  })

  it('replays the hardcore mistakes on the map', () => {
    seed({ [GAME_TYPES.HARDCORE]: { Bolivia: { misses: 1, lastMissAt: Date.now(), cleared: 0 } } })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Rejouer mes erreurs · 1 pays/ }))
    expect(screen.getByText(`map game ${GAME_TYPES.HARDCORE}`)).toBeTruthy()
  })

  it('offers no replay for a mode without practice game', () => {
    seed({ [GAME_TYPES.SURVIVAL]: { France: { misses: 1, lastMissAt: Date.now(), cleared: 0 } } })
    renderPage()
    expect(screen.getByText('France')).toBeTruthy()
    expect(screen.getByText(labels.soon)).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Rejouer mes erreurs/ })).toBeNull()
  })

  it('says a mode is cleared and follows new misses', () => {
    seed({ [GAME_TYPES.FLAGS]: { France: { misses: 1, lastMissAt: Date.now(), cleared: 0 } } })
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: /Trouve la Capitale/ }))
    expect(screen.getByText(labels.empty_mode)).toBeTruthy()
    act(() => recordAnswer(GAME_TYPES.CAPITALS, 'Japon', { found: false, errors: 3 }))
    expect(screen.getByText('Japon')).toBeTruthy()
  })
})
