// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { FRAMES } from '../src/utils/decorations.js'
import { FRAMES_OF_TITLE, parseArgs, planChange, updateFor } from './grantTitle.mjs'

const sentinels = { arrayUnion: (id) => ['union', id], arrayRemove: (id) => ['remove', id], delete: () => 'delete' }

describe('grantTitle', () => {
  it('splits the title, the usernames and the options', () => {
    expect(parseArgs(['alpha', 'Léa', 'Théo B', '--apply', '--key', 'k.json'])).toEqual({
      titleId: 'alpha', names: ['Léa', 'Théo B'], revoke: false, apply: true, yes: false, key: 'k.json',
    })
    expect(parseArgs(['--revoke', 'alpha', 'a', '--yes'])).toMatchObject({ titleId: 'alpha', names: ['a'], revoke: true, yes: true, apply: false })
    expect(parseArgs([])).toMatchObject({ titleId: undefined, names: [] })
  })

  it('grants only to an account that does not have the title yet', () => {
    expect(planChange('alpha', { titles: [] }, { revoke: false })).toMatchObject({ has: false, change: true })
    expect(planChange('alpha', undefined, { revoke: false })).toMatchObject({ has: false, change: true })
    expect(planChange('alpha', { titles: ['alpha'] }, { revoke: false })).toMatchObject({ has: true, change: false })
    expect(updateFor('alpha', {}, { revoke: false }, sentinels)).toEqual({ titles: ['union', 'alpha'] })
  })

  it('revokes the title, and stops wearing it and its frame', () => {
    const data = { titles: ['alpha'], title: 'alpha', decoration: { frame: 'alpha', color: 'sky' } }
    const plan = planChange('alpha', data, { revoke: true })
    expect(plan).toEqual({ has: true, change: true, unwear: true, resetFrame: true })
    expect(updateFor('alpha', plan, { revoke: true }, sentinels)).toEqual({ titles: ['remove', 'alpha'], title: 'delete', 'decoration.frame': 'none' })
  })

  it('leaves the rest alone on a revoke', () => {
    const data = { titles: ['alpha'], title: 'other', decoration: { frame: 'gold', color: 'sky' } }
    const plan = planChange('alpha', data, { revoke: true })
    expect(updateFor('alpha', plan, { revoke: true }, sentinels)).toEqual({ titles: ['remove', 'alpha'] })
    expect(planChange('alpha', { titles: [] }, { revoke: true }).change).toBe(false)
  })

  it('knows the frames each title unlocks, like the catalog', () => {
    const inCatalog = {}
    for (const frame of FRAMES) {
      if (frame.unlock.kind === 'title') inCatalog[frame.unlock.title] = [...(inCatalog[frame.unlock.title] ?? []), frame.id]
    }
    expect(FRAMES_OF_TITLE).toEqual(inCatalog)
  })
})
