import { useCallback, useEffect, useMemo, useState } from 'react'
import { computeAchievements } from '../utils/achievements'
import { fetchChallenges, syncBadges } from '../utils/badges'
import { fetchCollection } from '../utils/flagCollectionData'
import { fetchCachedDailyGames, fetchCachedGames, fetchDailyGames, fetchGameTotals, fetchGames } from '../utils/gameHistory'
import { computeStats, dayKey, withLifetimeTotals, withStoredStreak } from '../utils/profileStats'
import { readPlayedDays } from '../utils/playedDays'
import { cachedPublicData, fetchPublicData, onPublicDataPatched } from '../utils/publicProfile'
import { streakNow } from '../utils/missions'
import { useXp } from './useXp'
import { watchSharedFriendships } from '../utils/friends'

// A player's history with its stats and achievements. `reload` fetches it again (e.g. on focus).
// `own`: the signed-in player's profile, which keeps their public badges (utils/badges.js) up to date.
export function usePlayerProfile(uid, { friendsCount, own = false } = {}) {
  const [state, setState] = useState({ loading: true, error: false, games: [] })
  // Totals over the whole history (the games above stop at HISTORY_LIMIT), null until read.
  const [totals, setTotals] = useState(null)

  const reload = useCallback(() => {
    if (!uid) return
    fetchGameTotals(uid).then((value) => value && setTotals(value))
    fetchGames(uid)
      .then((games) => setState({ loading: false, error: false, games }))
      .catch((error) => {
        console.warn('[profile]', error?.code, error)
        setState((previous) => ({ ...previous, loading: false, error: true }))
      })
  }, [uid])

  useEffect(() => {
    if (!uid) return
    let fresh = false
    let cancelled = false
    setState({ loading: true, error: false, games: [] })
    setTotals(null)
    fetchGameTotals(uid).then((value) => !cancelled && value && setTotals(value))
    // Last known history first (instant), replaced by the server's answer when it arrives.
    fetchCachedGames(uid).then((games) => {
      if (!fresh && games.length > 0) setState({ loading: false, error: false, games })
    })
    fetchGames(uid)
      .then((games) => {
        fresh = true
        setState({ loading: false, error: false, games })
      })
      .catch((error) => {
        fresh = true
        console.warn('[profile]', error?.code, error)
        setState((previous) => ({ ...previous, loading: false, error: previous.games.length === 0 }))
      })
    return () => {
      cancelled = true
    }
  }, [uid])

  // The days played as the server counts them (users/{uid}.played), which go back further than the history.
  const [playedDays, setPlayedDays] = useState(() => (uid ? readPlayedDays(cachedPublicData(uid)) : null))
  useEffect(() => {
    if (!uid) {
      setPlayedDays(null)
      return undefined
    }
    let cancelled = false
    const load = () => fetchPublicData(uid).then((data) => !cancelled && setPlayedDays(readPlayedDays(data)))
    setPlayedDays(readPlayedDays(cachedPublicData(uid)))
    load()
    const stop = onPublicDataPatched((patched) => patched === uid && load())
    return () => {
      cancelled = true
      stop()
    }
  }, [uid])

  // The player's own challenges stay unlocked when their games left the history (users/{uid}.challenges).
  const [remembered, setRemembered] = useState([])
  useEffect(() => {
    setRemembered([])
    if (!own || !uid) return undefined
    let cancelled = false
    fetchChallenges(uid).then((ids) => !cancelled && setRemembered(ids))
    return () => {
      cancelled = true
    }
  }, [own, uid])

  // Flags unlocked and countries mastered (public: also shown on other players' profiles); none until they are read.
  const [collection, setCollection] = useState(undefined)
  useEffect(() => {
    setCollection(undefined)
    if (!uid) return undefined
    let cancelled = false
    fetchCollection(uid)
      .then((result) => !cancelled && setCollection(result.summary))
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [uid])

  // The streak as the server counts it (public, like the rest of users/{uid}), which goes back further than the history.
  const xp = useXp(uid)
  const storedStreak = xp ? streakNow(xp.streak, xp.day) : 0
  const stats = useMemo(() => {
    const computed = withLifetimeTotals(computeStats(state.games), totals, playedDays)
    return { ...computed, streak: withStoredStreak(computed.streak, storedStreak) }
  }, [state.games, storedStreak, totals, playedDays])
  const achievements = useMemo(
    () => computeAchievements({ stats, games: state.games, friendsCount, remembered, collection }),
    [stats, state.games, friendsCount, remembered, collection]
  )

  const loaded = !state.loading && !state.error
  useEffect(() => {
    if (own && loaded && uid) syncBadges(uid, achievements)
  }, [own, loaded, uid, achievements])

  return { ...state, stats, achievements, reload }
}

// Live friendships of `uid` (see splitFriendships), plus the accepted friends and incoming requests.
export function useFriendships(uid) {
  const [list, setList] = useState(null)
  useEffect(() => {
    setList(null)
    if (!uid) return undefined
    return watchSharedFriendships(uid, setList)
  }, [uid])
  return useMemo(
    () => ({
      loading: Boolean(uid) && list == null,
      all: list ?? [],
      friends: (list ?? []).filter((item) => item.status === 'friend'),
      incoming: (list ?? []).filter((item) => item.status === 'incoming'),
      outgoing: (list ?? []).filter((item) => item.status === 'outgoing'),
    }),
    [list, uid]
  )
}

// { [uid]: { [gameType]: game } } with each friend's daily challenges of today.
export function useFriendsToday(friends) {
  const [today, setToday] = useState({})
  const uids = friends.map((friend) => friend.uid).join(',')

  useEffect(() => {
    if (!uids) {
      setToday({})
      return undefined
    }
    let cancelled = false
    const key = dayKey()
    const byType = (games) => Object.fromEntries(games.map((game) => [game.gameType, game]))
    // Each friend shows as soon as their own answer arrives (cache first, then the server), not when all are in.
    uids.split(',').forEach((uid) => {
      let fresh = false
      const apply = (games) => !cancelled && setToday((previous) => ({ ...previous, [uid]: byType(games) }))
      fetchCachedDailyGames(uid, key).then((games) => {
        if (!fresh && games) apply(games)
      })
      fetchDailyGames(uid, key)
        .then((games) => {
          fresh = true
          apply(games)
        })
        .catch(() => {})
    })
    return () => {
      cancelled = true
    }
  }, [uids])

  return today
}
