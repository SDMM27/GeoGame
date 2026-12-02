// The "À revoir" home card: hidden under 5 countries to review, otherwise the total, the busiest mode and the button.
import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import ReviewCard from './ReviewCard'
import { recordAnswer } from '../../utils/mistakes'
import { GAME_TYPES } from '../../utils/gameTypes'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key, opts) => (opts ? `${key} ${JSON.stringify(opts)}` : key) }),
}))

const miss = (mode, names) => names.forEach((name) => recordAnswer(mode, name, { found: false }))
const renderCard = () => render(<MemoryRouter><ReviewCard /></MemoryRouter>)

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('ReviewCard', () => {
  it('stays hidden under 5 countries to review', () => {
    miss(GAME_TYPES.FLAGS, ['Bhutan', 'Chad', 'Peru', 'Cuba'])
    const { container } = renderCard()
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the total, the busiest mode and a link to the notebook from 5 countries', () => {
    miss(GAME_TYPES.FLAGS, ['Bhutan', 'Chad', 'Peru'])
    miss(GAME_TYPES.CAPITALS, ['Bhutan', 'Chad'])
    renderCard()
    expect(screen.getByText('mistakes.total {"count":5}')).toBeTruthy()
    expect(screen.getByText('mistakes.top_mode {"count":3,"mode":"games.flags.title"}')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'mistakes.revise' }).getAttribute('href')).toBe('/mistakes')
  })
})
