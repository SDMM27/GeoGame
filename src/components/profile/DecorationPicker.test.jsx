// The decoration picker dialog: options, optimistic selection, and revert when the save fails.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { TITLES } from '../../utils/titles'
import DecorationPicker from './DecorationPicker'
import { saveAvatarFlag, saveDecoration, saveTitle } from '../../utils/decorations'
import { fetchPublicData } from '../../utils/publicProfile'

const account = { uid: 'me', username: 'Alice' }

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key) => key, i18n: { language: 'fr' } }) }))
vi.mock('../../hooks/useDecoration', () => ({ useDecoration: () => ({ frame: 'none', color: 'default', flag: null }) }))
let mockLevel = 1
vi.mock('../../hooks/useXp', () => ({ useXp: () => ({ level: mockLevel }) }))
vi.mock('../../utils/decorations', async (importOriginal) => ({
  ...(await importOriginal()),
  saveDecoration: vi.fn(() => Promise.resolve()),
  saveAvatarFlag: vi.fn(() => Promise.resolve()),
  saveTitle: vi.fn(() => Promise.resolve()),
}))
vi.mock('../../utils/publicProfile', async (importOriginal) => ({
  ...(await importOriginal()),
  fetchPublicData: vi.fn(() => Promise.resolve({ flags: { unlocked: ['FR', 'JP'] } })),
}))

const open = () => {
  render(<DecorationPicker account={account} />)
  fireEvent.click(screen.getByText('decorations.open'))
}
const option = (label) => screen.getByText(label).closest('button')
// The alpha title's button: the one holding a chip (the preview's chip is not in a button)
const alpha = () => screen.getAllByRole('img', { name: 'decorations.title_chip' }).map((chip) => chip.closest('button')).find(Boolean)
const pressed = (label) => option(label).getAttribute('aria-pressed')

beforeEach(() => {
  vi.clearAllMocks()
  mockLevel = 1
})

describe('DecorationPicker', () => {
  it('equips an unlocked historical flag through the existing picker', async () => {
    fetchPublicData.mockResolvedValueOnce({ historicalFlags: { unlocked: ['ussr'] } })
    open()
    fireEvent.click(await screen.findByText('Union soviétique'))
    await waitFor(() => expect(saveAvatarFlag).toHaveBeenCalledWith('me', 'ussr', ['ussr']))
    expect(screen.queryByText('Chine des Qing')).toBeNull()
  })
  it('opens a dialog with the current frame and color pressed', () => {
    open()
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(pressed('decorations.frame.none')).toBe('true')
    expect(pressed('decorations.frame.gold')).toBe('false')
    expect(pressed('decorations.color.default')).toBe('true')
    expect(pressed('decorations.color.mint')).toBe('false')
  })

  it('saves a clicked frame and moves the pressed state', async () => {
    open()
    fireEvent.click(option('decorations.frame.gold'))
    expect(pressed('decorations.frame.gold')).toBe('true')
    expect(pressed('decorations.frame.none')).toBe('false')
    await waitFor(() => expect(saveDecoration).toHaveBeenCalledWith('me', { frame: 'gold', color: 'default', flag: null }, { level: 1, titles: [], earned: [] }))
  })

  it('keeps the other half of the choice when a color is picked', async () => {
    open()
    fireEvent.click(option('decorations.frame.ocean'))
    fireEvent.click(option('decorations.color.mint'))
    await waitFor(() => expect(saveDecoration).toHaveBeenLastCalledWith('me', { frame: 'ocean', color: 'mint', flag: null }, { level: 1, titles: [], earned: [] }))
  })

  it('reverts and shows an error when the save fails', async () => {
    saveDecoration.mockRejectedValueOnce(new Error('denied'))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    open()
    fireEvent.click(option('decorations.frame.gold'))
    await waitFor(() => expect(screen.getByText('decorations.error')).toBeTruthy())
    expect(pressed('decorations.frame.none')).toBe('true')
    expect(pressed('decorations.frame.gold')).toBe('false')
  })

  it('disables the items above the level and unlocks them as it grows', () => {
    open()
    expect(option('decorations.frame.sunrise').disabled).toBe(true)
    expect(option('decorations.color.lime').disabled).toBe(true)
    expect(option('decorations.frame.gold').disabled).toBe(false)
    cleanup()
    mockLevel = 3
    open()
    expect(option('decorations.frame.sunrise').disabled).toBe(false)
    expect(option('decorations.color.lime').disabled).toBe(false)
    expect(option('decorations.frame.glacier').disabled).toBe(true)
  })

  it('closes on Escape', () => {
    open()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('lists the unlocked flags only and saves a picked one, keeping the frame and the color', async () => {
    open()
    const flag = await screen.findByTitle('France')
    expect(screen.getByTitle('Japon')).toBeTruthy()
    expect(screen.queryByTitle('Italie')).toBeNull()
    expect(pressed('decorations.flag_none')).toBe('true')
    fireEvent.click(flag)
    expect(flag.getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(saveAvatarFlag).toHaveBeenCalledWith('me', 'FR', ['FR', 'JP']))
    fireEvent.click(option('decorations.frame.gold'))
    await waitFor(() => expect(saveDecoration).toHaveBeenCalledWith('me', { frame: 'gold', color: 'default', flag: 'FR' }, { level: 1, titles: [], earned: [] }))
  })

  it('reverts the flag when the save fails', async () => {
    saveAvatarFlag.mockRejectedValueOnce(new Error('denied'))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    open()
    const flag = await screen.findByTitle('France')
    fireEvent.click(flag)
    await waitFor(() => expect(screen.getByText('decorations.error')).toBeTruthy())
    expect(flag.getAttribute('aria-pressed')).toBe('false')
    expect(pressed('decorations.flag_none')).toBe('true')
  })

  it('says so when no flag is unlocked', async () => {
    const { fetchPublicData } = await import('../../utils/publicProfile')
    fetchPublicData.mockResolvedValueOnce({})
    open()
    expect(await screen.findByText('decorations.flag_empty')).toBeTruthy()
  })

  it('shows the alpha frame and title as reserved when the account was not granted the title', async () => {
    open()
    await screen.findByTitle('France')
    expect(option('decorations.frame.alpha').disabled).toBe(true)
    expect(screen.getAllByText('decorations.alpha_only')).toHaveLength(2)
    expect(alpha().disabled).toBe(true)
    expect(pressed('decorations.title_none')).toBe('true')
  })

  it('lets an account with the alpha title wear the frame and the title, and take the title off', async () => {
    fetchPublicData.mockResolvedValue({ titles: ['alpha'] })
    open()
    await waitFor(() => expect(alpha().disabled).toBe(false))
    expect(option('decorations.frame.alpha').disabled).toBe(false)
    fireEvent.click(alpha())
    expect(alpha().getAttribute('aria-pressed')).toBe('true')
    await waitFor(() => expect(saveTitle).toHaveBeenCalledWith('me', 'alpha', ['alpha']))
    // One chip per title of the catalog, plus the one worn in the preview
    expect(screen.getAllByRole('img', { name: 'decorations.title_chip' })).toHaveLength(TITLES.length + 1)
    fireEvent.click(option('decorations.frame.alpha'))
    await waitFor(() => expect(saveDecoration).toHaveBeenCalledWith('me', { frame: 'alpha', color: 'default', flag: null, title: 'alpha' }, { level: 1, titles: ['alpha'], earned: [] }))
    fireEvent.click(option('decorations.title_none'))
    await waitFor(() => expect(saveTitle).toHaveBeenLastCalledWith('me', null, ['alpha']))
    fetchPublicData.mockResolvedValue({ flags: { unlocked: ['FR', 'JP'] } })
  })

  it('unlocks the level and achievement titles the account holds, and says how to get the others', async () => {
    fetchPublicData.mockResolvedValue({ xp: { level: 5 }, earnedTitles: ['master'] })
    open()
    const titleButtons = () => screen.getAllByRole('img', { name: 'decorations.title_chip' }).map((chip) => chip.closest('button')).filter(Boolean)
    const byId = (id) => titleButtons()[TITLES.findIndex((title) => title.id === id)]
    await waitFor(() => expect(byId('apprentice').disabled).toBe(false))
    expect(byId('master').disabled).toBe(false)
    expect(byId('traveler').disabled).toBe(true)
    expect(byId('survivor').disabled).toBe(true)
    expect(screen.getAllByText('decorations.title_level').length).toBeGreaterThan(0)
    expect(screen.getAllByText('decorations.title_achievement').length).toBeGreaterThan(0)
    fireEvent.click(byId('master'))
    await waitFor(() => expect(saveTitle).toHaveBeenCalledWith('me', 'master', ['apprentice', 'master']))
    fetchPublicData.mockResolvedValue({ flags: { unlocked: ['FR', 'JP'] } })
  })

  it('reverts the title when the save fails', async () => {
    fetchPublicData.mockResolvedValue({ titles: ['alpha'] })
    saveTitle.mockRejectedValueOnce(new Error('denied'))
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    open()
    await waitFor(() => expect(alpha().disabled).toBe(false))
    fireEvent.click(alpha())
    await waitFor(() => expect(screen.getByText('decorations.error')).toBeTruthy())
    expect(alpha().getAttribute('aria-pressed')).toBe('false')
    fetchPublicData.mockResolvedValue({ flags: { unlocked: ['FR', 'JP'] } })
  })
})
