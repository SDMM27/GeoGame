import React from 'react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { useMistakesAddedSince } from './useMistakesAddedSince'
import { recordAnswer } from '../utils/mistakes'
import { GAME_TYPES } from '../utils/gameTypes'

const { FLAGS } = GAME_TYPES

beforeEach(() => localStorage.clear())
afterEach(cleanup)

describe('useMistakesAddedSince', () => {
  it('counts what the game added, and starts again after a restart', () => {
    recordAnswer(FLAGS, 'Bhutan', { found: false })
    const { result, rerender } = renderHook(({ over }) => useMistakesAddedSince(FLAGS, over), { initialProps: { over: false } })
    act(() => recordAnswer(FLAGS, 'Chad', { found: false }))
    act(() => recordAnswer(FLAGS, 'Bhutan', { found: false }))
    expect(result.current).toBe(0) // only reported once the game is over
    rerender({ over: true })
    expect(result.current).toBe(2)
    rerender({ over: false }) // restart
    rerender({ over: true })
    expect(result.current).toBe(0)
  })

  it('stays at 0 when disabled', () => {
    const { result, rerender } = renderHook(({ over }) => useMistakesAddedSince(FLAGS, over, false), { initialProps: { over: false } })
    act(() => recordAnswer(FLAGS, 'Chad', { found: false }))
    rerender({ over: true })
    expect(result.current).toBe(0)
  })
})
