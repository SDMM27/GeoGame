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
  it('draws the title chip right after the name', () => {
    mockDecoration = { frame: 'none', color: 'default', flag: null, title: 'alpha' }
    const { container } = show()
    expect(screen.getByRole('img', { name: 'decorations.title_chip' }).textContent).toBe('αAlpha')
    expect(container.querySelector('a').textContent).toBe('AliceαAlpha')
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

  it('draws nothing more for a plain decoration', () => {
    mockDecoration = { frame: 'gold', color: 'default', flag: null, title: null }
    const { container } = show()
    expect(container.querySelector('.player-name__ring--duo')).toBeNull()
    expect(screen.queryByRole('img')).toBeNull()
  })
})
