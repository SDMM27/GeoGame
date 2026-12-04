// Game history of signed-in players, shared by the website and the app: users/{uid}/games/{id}.
// A record describes one finished game:
//   gameType      GAME_TYPES value
//   mode          'standard' | 'ascension' | 'daily' | 'infinite' | 'multi'
//   score         points, when the game has some
//   attempts      guesses used (daily Border Guess, Country Clue, Quiz, Ranking; steps in Voyage Voyage)
//   solved        daily games: found / ranked
//   found, total  countries found out of the total (Placement, Flags, Capitals, rounds)
//   elapsedTime   milliseconds
//   difficulty, continent, presetName, dailyKey, roomCode   when they apply
// Daily games use a fixed id so the same daily is only kept once.
import { onAuthStateChanged } from 'firebase/auth'
import {
  addDoc,
  collection,
  count,
  doc,
  getAggregateFromServer,
  getDoc,
  getDocs,
  getDocsFromCache,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  sum,
  where,
} from 'firebase/firestore'
import { firestore } from '../Firebase'
import { GAME_TYPES } from './gameTypes'
import { ownUid, readSnapshot, writeSnapshot } from './localSnapshot'

export const HISTORY_LIMIT = 300

export const gamesCollection = (uid) => collection(firestore, 'users', uid, 'games')

// The signed-in user once Firebase has restored the session (null when signed out).
function currentUser(auth) {
  return new Promise((resolve) => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      unsubscribe()
      resolve(user)
    })
  })
}

// Firestore rejects undefined values.
function withoutEmptyFields(record) {
  return Object.fromEntries(
    Object.entries(record).filter(([, value]) => value !== undefined && value !== null && !Number.isNaN(value))
  )
}

// The saved games kept for the next start (own account only): the new game goes first, so the home is up to date
// without waiting for the next fetchGames.
function rememberNewGame(uid, id, record) {
  if (!id || uid !== ownUid()) return
  const games = readSnapshot(`games:${uid}`)
  if (!games) return
  const rest = games.filter((game) => game.id !== id)
  writeSnapshot(`games:${uid}`, [{ id, ...withoutEmptyFields(record), playedAt: Date.now() }, ...rest].slice(0, HISTORY_LIMIT))
}

// Called with each daily game once it is saved: a failed daily unlocks that day's answers (firestore.rules,
// failedDaily), so a leaderboard listening here can read them again (hooks/useDailyAnswers.js).
const dailyListeners = new Set()

export function onDailyRecorded(listener) {
  dailyListeners.add(listener)
  return () => dailyListeners.delete(listener)
}

// Resolves with the account's uid once the game is saved, null otherwise.
export async function recordGame(auth, record) {
  try {
    const user = await currentUser(auth)
    if (!user) return null
    const data = { ...withoutEmptyFields(record), playedAt: serverTimestamp() }
    let id
    if (record.mode === 'daily' && record.dailyKey) {
      const ref = doc(gamesCollection(user.uid), `daily_${record.gameType}_${record.dailyKey}`)
      if ((await getDoc(ref)).exists()) return null
      await setDoc(ref, data)
      id = ref.id
      dailyListeners.forEach((listener) => listener(record))
    } else {
      id = (await addDoc(gamesCollection(user.uid), data))?.id
    }
    rememberNewGame(user.uid, id, record)
    return user.uid
  } catch (error) {
    // History is a bonus: never break the end of a game for it.
    console.warn('[history]', error?.code, error)
    return null
  }
}

const fromSnapshot = (snapshot) => {
  const data = snapshot.data()
  // playedAt is null until the server confirms a game written a moment ago.
  return { id: snapshot.id, ...data, playedAt: data.playedAt?.toMillis?.() ?? Date.now() }
}

// Most recent first.
export async function fetchGames(uid, max = HISTORY_LIMIT) {
  const snapshot = await getDocs(query(gamesCollection(uid), orderBy('playedAt', 'desc'), limit(max)))
  const games = snapshot.docs.map(fromSnapshot)
  // Only a full history is worth keeping for the next start (a short read would hide older games).
  if (max >= HISTORY_LIMIT && uid === ownUid()) writeSnapshot(`games:${uid}`, games)
  return games
}

// Totals over the whole history, which fetchGames cuts at HISTORY_LIMIT: { games, time, found } (one aggregation,
// about one read per thousand games), null when it can't be read.
export async function fetchGameTotals(uid) {
  try {
    const snapshot = await getAggregateFromServer(gamesCollection(uid), {
      games: count(),
      time: sum('elapsedTime'),
      found: sum('found'),
    })
    const { games, time, found } = snapshot.data()
    return { games: games ?? 0, time: time ?? 0, found: found ?? 0 }
  } catch (error) {
    console.warn('[history totals]', error?.code, error)
    return null
  }
}

// The games kept from the last run (own account only, maybe stale): null when there are none.
export function cachedGamesSync(uid) {
  return uid && uid === ownUid() ? readSnapshot(`games:${uid}`) : null
}

// The player's game of one daily challenge (null if not played), whatever the device it was played on.
export async function fetchDailyGame(uid, gameType, dailyKey) {
  const snapshot = await getDoc(doc(gamesCollection(uid), `daily_${gameType}_${dailyKey}`))
  return snapshot.exists() ? fromSnapshot(snapshot) : null
}

// One player's games of a given daily challenge day.
export async function fetchDailyGames(uid, dailyKey) {
  const snapshot = await getDocs(query(gamesCollection(uid), where('dailyKey', '==', dailyKey)))
  return snapshot.docs.map(fromSnapshot).filter((game) => game.mode === 'daily')
}

// Placement, Flags and Capitals: classic, Ascension or multiplayer game (nothing for training).
export function setupGameRecord({ gameType, isTraining, roomCode, isAscension, presetName, difficulty, continent, score, stats, timer }) {
  if (isTraining) return null
  return {
    gameType,
    mode: roomCode ? 'multi' : isAscension ? 'ascension' : 'standard',
    score,
    found: stats.found,
    total: stats.total,
    elapsedTime: timer,
    difficulty,
    continent,
    presetName,
    roomCode,
  }
}

// A game of a multiplayer room on the website, from the result sent to the room (same records as the app).
export function roomGameRecord(game, roomCode, { weightedScore, countriesSolved, attempts, elapsedTime, total }) {
  const base = { gameType: game.type, mode: 'multi', roomCode, elapsedTime }
  switch (game.type) {
    case GAME_TYPES.SURVIVAL:
      return { ...base, score: weightedScore, total }
    case GAME_TYPES.QUIZ:
      return { ...base, score: weightedScore, correct: countriesSolved, answered: countriesSolved + attempts, difficulty: game.quizDifficulty }
    case GAME_TYPES.BORDER_GUESS:
    case GAME_TYPES.COUNTRY_CLUE:
      return { ...base, found: countriesSolved, total }
    default:
      return { ...base, score: weightedScore, found: countriesSolved, total, difficulty: game.difficulty }
  }
}

// Same from the local cache only (instant, may be stale or empty): resolves with [] when nothing is cached.
export async function fetchCachedGames(uid, max = HISTORY_LIMIT) {
  try {
    const snapshot = await getDocsFromCache(query(gamesCollection(uid), orderBy('playedAt', 'desc'), limit(max)))
    return snapshot.docs.map(fromSnapshot)
  } catch {
    return []
  }
}

// Same as fetchDailyGames from the local cache only: null when nothing is cached for this player and day.
export async function fetchCachedDailyGames(uid, dailyKey) {
  try {
    const snapshot = await getDocsFromCache(query(gamesCollection(uid), where('dailyKey', '==', dailyKey)))
    return snapshot.empty ? null : snapshot.docs.map(fromSnapshot).filter((game) => game.mode === 'daily')
  } catch {
    return null
  }
}
