// src/hooks/useSurvivalState.js
// One survival run, shared by the website and the app (see utils/survival.js).
// One try per round: a wrong answer, giving up or running out of time costs one life, shows the answer and moves on
// to the next round. The run ends when no life is left, or when every round is cleared.
//
// Solo and challenge rooms: each round has its own timer and the next one comes on its own. Live rooms
// (useSurvivalSync): `autoAdvance` false, the shared `deadline` and goTo() come from the room.
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { normalize } from '../utils/normalizeAnswer'
import { GAME_TYPES } from '../utils/gameTypes'
import { saveSnapshot } from '../utils/multiplayerSnapshot'
import { reportEloAnswer, flushElo } from '../utils/eloReport'
import { buildBorderGuess, findBorderGuessCountry } from './useBorderGuessState'
import { recordAnswer } from '../utils/mistakes'
import { buildSurvivalPracticeRounds, buildSurvivalRounds, checkCapitalName, checkCountryName, livesLeft, normalizeSurvivalRamp, survivalModesKey } from '../utils/survival'

// How long the answer stays on screen before the next round (a quiz answer comes with a fact to read).
const NEXT_DELAY_MS = { correct: 900, failed: 2200 }
const QUIZ_DELAY_MS = { correct: 2500, failed: 4500 }
// A map tap this soon after a round starts is ignored: it was meant for the "Next" button the auto-advance just removed
const TAP_GRACE_MS = 400

const freshRound = (at) => ({ guesses: [], wrongPicks: [], outcome: null, timedOut: false, roundStartedAt: at })

// results[i]: 'correct' | 'failed' once round i is answered, null before
const withResult = (state, value) => {
  const results = [...state.results]
  results[state.index] = value
  return results
}

// The run at the start, or resumed from a `snapshot`
function initialState(rounds, lives, snapshot, at) {
  const index = Math.min(snapshot?.index ?? 0, Math.max(0, rounds.length - 1))
  const errors = snapshot?.errors ?? 0
  // A round already answered before the refresh stays answered: its life (or point) is already counted
  const outcome = snapshot?.index === index ? (snapshot.outcome ?? null) : null
  const results = Array.from({ length: rounds.length }, (_, i) => snapshot?.results?.[i] ?? null)
  if (outcome && !results[index]) results[index] = outcome
  return {
    ...freshRound(at),
    outcome,
    lives,
    total: rounds.length,
    index,
    errors,
    score: snapshot?.score ?? 0,
    results,
    over: rounds.length === 0 || errors >= lives,
    won: false,
  }
}

function reducer(state, action) {
  switch (action.type) {
    case 'right':
      if (state.outcome || state.over) return state
      return {
        ...state,
        score: state.score + 1,
        outcome: 'correct',
        results: withResult(state, 'correct'),
        guesses: action.guess ? [...state.guesses, action.guess] : state.guesses,
        wrongPicks: action.pick != null ? [...state.wrongPicks, action.pick] : state.wrongPicks,
      }
    case 'wrong':
    case 'give_up':
    case 'timeout': {
      if (state.outcome || state.over) return state
      const errors = state.errors + 1
      return {
        ...state,
        errors,
        over: errors >= state.lives,
        outcome: 'failed',
        results: withResult(state, 'failed'),
        timedOut: action.type === 'timeout',
        guesses: action.guess ? [...state.guesses, action.guess] : state.guesses,
        wrongPicks: action.pick != null ? [...state.wrongPicks, action.pick] : state.wrongPicks,
      }
    }
    // Live room: everyone else is out, this player wins
    case 'win':
      return state.over ? state : { ...state, over: true, won: true }
    // To round `index`: the next one once this one is over, or the room's round in a live room
    case 'goto': {
      if (state.over || action.index <= state.index) return state
      if (action.index >= state.total) return { ...state, over: true, won: true }
      return { ...state, ...freshRound(action.at), index: action.index }
    }
    // (Re)start the run: see `paused`
    case 'reset':
      return action.state
    default:
      return state
  }
}

/**
 * `modes`: the games of the rounds (GAME_TYPES values). `lives`: lives at the start. `seed`: the rounds.
 * `timer`: seconds per round (0: none). `ramp`: how fast the difficulty rises ({ Facile, Moyen, Difficile }, see
 * SURVIVAL_RAMPS). `snapshot` / `snapshotKey` (multiplayer): resume the run after a refresh,
 * and save it as it goes (with `extraSnapshot`). `autoAdvance` false, `deadline` (local ms) and `deadlineRound` (the
 * round that deadline is for): see useSurvivalSync. `clockStopsOnAnswer`: elapsedMs leaves out the time the answers
 * are shown (the Daily Challenge).
 * `maxRounds` / `distinctCountries`: see buildSurvivalRounds (the Daily Challenge: 12 rounds, all different countries).
 * `paused`: nothing runs (no clock, no timer, no answer) until it turns false, which then starts the run from `snapshot`
 * (a snapshot saved by the caller: { index, errors, score, results, elapsedMs }, outcome of its round null).
 * `practice`: the countries of the mistakes notebook ("Rejouer mes erreurs": ADMIN names or { country, type }): one round each (see
 * buildSurvivalPracticeRounds) instead of the rounds of `modes`. Not rated, but every answer updates the notebook.
 */
export default function useSurvivalState({
  modes,
  lives,
  seed,
  timer = 0,
  ramp = null,
  maxRounds = undefined,
  distinctCountries = false,
  paused = false,
  snapshot = null,
  snapshotKey = null,
  extraSnapshot = null,
  autoAdvance = true,
  clockStopsOnAnswer = false,
  deadline: sharedDeadline = null,
  deadlineRound = null,
  practice = null,
}) {
  const modesKey = survivalModesKey(modes)
  const rampKey = JSON.stringify(normalizeSurvivalRamp(ramp))
  const practiceKey = practice ? JSON.stringify(practice) : null
  const rounds = useMemo(
    () => practiceKey
      ? buildSurvivalPracticeRounds(JSON.parse(practiceKey), seed)
      : buildSurvivalRounds(modesKey.split('+'), seed, maxRounds, JSON.parse(rampKey), { distinctCountries }),
    [practiceKey, modesKey, seed, rampKey, maxRounds, distinctCountries]
  )
  const [state, dispatch] = useReducer(reducer, null, () => initialState(rounds, lives, snapshot, Date.now()))

  // Clock: from the first render, frozen at the end of the run (it also refreshes the round's countdown).
  // `clockStopsOnAnswer`: also frozen while a round's answer is shown, and goes on from there at the next round.
  const startRef = useRef(Date.now() - (snapshot?.elapsedMs ?? 0))
  const [elapsedMs, setElapsedMs] = useState(snapshot?.elapsedMs ?? 0)
  const elapsedRef = useRef(elapsedMs)
  const frozenRef = useRef(false)
  const clockStopped = state.over || (clockStopsOnAnswer && Boolean(state.outcome))
  useEffect(() => {
    const tick = () => {
      elapsedRef.current = Date.now() - startRef.current
      setElapsedMs(elapsedRef.current)
    }
    if (paused) return undefined
    if (clockStopped) {
      if (!frozenRef.current) tick()
      frozenRef.current = true
      return undefined
    }
    if (frozenRef.current) startRef.current = Date.now() - elapsedRef.current
    frozenRef.current = false
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [clockStopped, paused])

  const round = rounds[state.index] ?? null
  const playing = Boolean(round) && !state.outcome && !state.over && !paused

  // One answer per round, even when two come before the next render (a double tap): the second one is ignored
  // and returns null, so no second "life lost" is shown
  const answeredRef = useRef(-1)
  // Paused, then started: the run begins now, from the snapshot (the rounds may be those of a seed set since the first
  // render). Done while rendering, so that no render shows the old state.
  const [wasPaused, setWasPaused] = useState(paused)
  if (wasPaused !== paused) {
    setWasPaused(paused)
    if (!paused) {
      const now = Date.now()
      answeredRef.current = -1
      startRef.current = now - (snapshot?.elapsedMs ?? 0)
      elapsedRef.current = snapshot?.elapsedMs ?? 0
      setElapsedMs(elapsedRef.current)
      dispatch({ type: 'reset', state: initialState(rounds, lives, snapshot, now) })
    }
  }
  const answer = useCallback((action) => {
    if (answeredRef.current === state.index) return false
    answeredRef.current = state.index
    dispatch(action)
    return true
  }, [state.index])

  // Time limit of the round: the room's (only for the round it belongs to: a run resumed after a refresh doesn't
  // time out on the deadline of a round already gone), or the timer from the round's start
  const roomDeadline = sharedDeadline != null && (deadlineRound == null || deadlineRound === state.index) ? sharedDeadline : null
  const deadline = paused ? null : sharedDeadline != null ? roomDeadline : (timer > 0 ? state.roundStartedAt + timer * 1000 : null)
  useEffect(() => {
    if (!playing || deadline == null) return undefined
    const id = setTimeout(() => answer({ type: 'timeout' }), Math.max(0, deadline - Date.now()))
    return () => clearTimeout(id)
  }, [playing, deadline, answer])

  // Show the answer, then move on
  const isQuiz = round?.type === GAME_TYPES.QUIZ
  useEffect(() => {
    if (!autoAdvance || !state.outcome || state.over || paused) return undefined
    const delay = (isQuiz ? QUIZ_DELAY_MS : NEXT_DELAY_MS)[state.outcome]
    const id = setTimeout(() => dispatch({ type: 'goto', index: state.index + 1, at: Date.now() }), delay)
    return () => clearTimeout(id)
  }, [autoAdvance, state.outcome, state.over, state.index, isQuiz, paused])

  // Elo: only the free solo run is rated (rooms are rated as duels, the Daily Challenge has its own rules).
  // One try per round: right is a win, anything else (wrong, give up, timeout) is found false with one error.
  const rated = !practice && !snapshotKey && autoAdvance && !distinctCountries && maxRounds === undefined
  const ratedRoundRef = useRef(-1)
  useEffect(() => {
    if (!state.outcome) ratedRoundRef.current = -1
    if (!(rated || practice) || !state.outcome || ratedRoundRef.current === state.index) return
    ratedRoundRef.current = state.index
    const admin = round?.country?.properties?.ADMIN
    if (admin) {
      const found = state.outcome === 'correct'
      ;(rated ? reportEloAnswer : recordAnswer)(GAME_TYPES.SURVIVAL, admin, { found, errors: found ? 0 : 1, type: round.type })
    }
  }, [rated, practice, state.outcome, state.index, round])
  useEffect(() => {
    if (rated && state.over) flushElo()
  }, [rated, state.over])

  // Multiplayer: keep the run in localStorage, so a refresh resumes it
  const extraRef = useRef(extraSnapshot)
  extraRef.current = extraSnapshot
  useEffect(() => {
    if (!snapshotKey || state.over || paused) return undefined
    const save = () => saveSnapshot(snapshotKey, {
      ...extraRef.current,
      savedAt: Date.now(),
      index: state.outcome && autoAdvance ? state.index + 1 : state.index,
      // Live room: the round stays on screen until the room moves on, keep its answer
      outcome: autoAdvance ? null : state.outcome,
      errors: state.errors,
      score: state.score,
      results: state.results,
      elapsedMs: elapsedRef.current,
    })
    save()
    const id = setInterval(save, 5000)
    return () => clearInterval(id)
  }, [snapshotKey, autoAdvance, paused, state.index, state.errors, state.score, state.results, state.outcome, state.over])

  // Placement: the country clicked on the map
  const clickCountry = useCallback((name) => {
    if (!playing || round.type !== GAME_TYPES.PLACEMENT) return null
    if (Date.now() - state.roundStartedAt < TAP_GRACE_MS) return null
    if (state.wrongPicks.includes(name)) return 'repeat'
    const right = name === round.country.properties.ADMIN
    if (!answer(right ? { type: 'right' } : { type: 'wrong', pick: name })) return null
    return right ? 'correct' : 'wrong'
  }, [playing, round, state.wrongPicks, state.roundStartedAt, answer])

  /**
   * A typed answer. Returns 'correct', 'wrong', 'unknown' (not a country: no life lost)
   * or null (nothing to answer).
   */
  const submitText = useCallback((input) => {
    if (!playing || !input.trim()) return null
    const target = round.country
    switch (round.type) {
      case GAME_TYPES.FLAGS:
      case GAME_TYPES.CAPITALS: {
        const right = round.type === GAME_TYPES.FLAGS ? checkCountryName(target, input) : checkCapitalName(target, input)
        if (!answer({ type: right ? 'right' : 'wrong' })) return null
        return right ? 'correct' : 'wrong'
      }
      case GAME_TYPES.BORDER_GUESS: {
        const guessed = findBorderGuessCountry(input)
        if (!guessed) return 'unknown'
        const answerName = target.properties.ADMIN
        const right = guessed.properties.ADMIN === answerName
        const guess = buildBorderGuess(guessed, normalize(input.trim()), right, answerName)
        if (!answer({ type: right ? 'right' : 'wrong', guess })) return null
        return right ? 'correct' : 'wrong'
      }
      default:
        return null
    }
  }, [playing, round, answer])

  // Quiz: the choice picked
  const chooseAnswer = useCallback((choiceId) => {
    if (!playing || round.type !== GAME_TYPES.QUIZ) return null
    const right = choiceId === round.question.correctId
    if (!answer({ type: right ? 'right' : 'wrong', pick: choiceId })) return null
    return right ? 'correct' : 'wrong'
  }, [playing, round, answer])

  const giveUp = useCallback(() => {
    if (playing) answer({ type: 'give_up' })
  }, [playing, answer])

  const next = useCallback(() => dispatch({ type: 'goto', index: state.index + 1, at: Date.now() }), [state.index])
  const goTo = useCallback((index) => dispatch({ type: 'goto', index, at: Date.now() }), [])
  const win = useCallback(() => dispatch({ type: 'win' }), [])

  return {
    round,
    roundIndex: state.index,
    totalRounds: state.total,
    maxLives: lives,
    lives: livesLeft(lives, state.errors),
    errors: state.errors,
    score: state.score,
    results: state.results,
    guesses: state.guesses,
    wrongPicks: state.wrongPicks,
    outcome: state.outcome,
    timedOut: state.timedOut,
    isPlaying: playing,
    isOver: state.over,
    isWon: state.won,
    elapsedMs,
    // Time left in the round (ms), or null without a time limit
    timeLeftMs: deadline == null ? null : Math.max(0, deadline - Date.now()),
    clickCountry,
    submitText,
    chooseAnswer,
    giveUp,
    next,
    goTo,
    win,
    // Every round of the run (a player out of lives keeps following the others' rounds in a live room)
    rounds,
    // A practice run ("Rejouer mes erreurs"): no lives, so giving up a round is just skipping it
    practice: Boolean(practice),
  }
}
