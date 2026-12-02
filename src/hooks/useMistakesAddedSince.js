// How many countries the game in progress added to the mistakes notebook (new ones, or ones missed again), for the
// line shown on the end-of-game screen. The notebook is compared with its state when the game started: the first
// render, and again every time `isOver` goes back to false (a restart that keeps the component mounted).
import { useEffect, useRef } from 'react'
import { countriesAddedSince, getMistakes, mistakeSnapshot } from '../utils/mistakes'
import { useMistakes } from './useMistakes'

export function useMistakesAddedSince(mode, isOver, enabled = true) {
  useMistakes() // re-render when the notebook changes
  const before = useRef(null)
  if (before.current === null) before.current = mistakeSnapshot(mode)
  useEffect(() => {
    if (!isOver) before.current = mistakeSnapshot(mode)
  }, [mode, isOver])
  return enabled && isOver ? countriesAddedSince(before.current, getMistakes(mode)) : 0
}
