// PlayerName: the title chip and the duo ring that come with a decoration.
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PlayerName from './PlayerName'

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key }) }))
let mockDecoration
vi.mock('../hooks/useDecoration', () => ({ useDecoration: () => mockDecoration }))

const show = () => render(<MemoryRouter><PlayerName entry={{ uid: 'a', name: 'Alice' }} account={null} /></MemoryRouter>)

describe('PlayerName', () => {
  it('draws the title chip on a line under the name, not next to it', () => {
    mockDecoration = { frame: 'none', color: 'default', flag: null, title: 'alpha' }
    const { container } = show()
    expect(screen.getByRole('img', { name: 'decorations.title_chip' }).textContent).toBe('αAlpha')
    expect(container.querySelector('a').textContent).toBe('Alice')
    expect(container.querySelector('.player-name__below').textContent).toBe('αAlpha')
    expect(container.querySelector('.player-name__ring')).toBeNull()
  })

  it('draws the alpha frame as a violet ring with a blue outer ring', () => {
    mockDecoration = { frame: 'alpha', color: 'default', flag: null, title: null }
    const { container } = show()
    const ring = container.querySelector('.player-name__ring--duo')
    expect(ring.style.borderColor).toBe('rgb(109, 75, 255)')
    expect(ring.style.getPropertyValue('--ring-outer')).toBe('#2f8cff')
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('draws the worn flag as a small avatar beside the two lines, in the frame', () => {
    mockDecoration = { frame: 'gold', color: 'default', flag: 'FR', title: null }
    const { container } = show()
    const avatar = container.querySelector('.player-name > .player-name__avatar')
    expect(avatar).not.toBeNull()
    expect(avatar.querySelector('img')).not.toBeNull()
    expect(container.querySelector('.player-name__ring')).toBeNull()
  })

  it('puts the report button under the name of another player', () => {
    mockDecoration = null
    const { container } = render(<MemoryRouter><PlayerName entry={{ uid: 'a', id: 'x', name: 'Alice' }} account={null} reportIn="scores" /></MemoryRouter>)
    expect(container.querySelector('.player-name__below .report')).not.toBeNull()
    expect(container.querySelector('.player-name__line .report')).toBeNull()
  })

  it('draws nothing more for a plain decoration', () => {
    mockDecoration = { frame: 'gold', color: 'default', flag: null, title: null }
    const { container } = show()
    expect(container.querySelector('.player-name__ring--duo')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })
})
