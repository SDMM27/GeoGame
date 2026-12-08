function effectiveAttempts(score) {
  return score.attempts + (score.hints ?? 0)
}

// Sorts the scores and gives each one its `rank`, from 1: scores the order can't tell apart share it and the next one
// skips (1, 1, 3), as the weekly league counts them (api/_lib/weeklyTop.mjs). Two missing times compare as NaN: a tie.
export function rankScores(scores, compare) {
  const sorted = [...scores].sort(compare)
  let rank = 1
  return sorted.map((score, index) => {
    if (index > 0 && compare(sorted[index - 1], score) < 0) rank = index + 1
    return { ...score, rank }
  })
}

function compareDailyScores(a, b) {
  // Map assist (Country Clue, Border Guess): every player without the map ranks ahead of every player with it.
  const tierDiff = (a.mapAssist === true) - (b.mapAssist === true)
  if (tierDiff !== 0) return tierDiff
  const effDiff = effectiveAttempts(a) - effectiveAttempts(b)
  if (effDiff !== 0) return effDiff
  return (a.elapsedTime ?? Infinity) - (b.elapsedTime ?? Infinity)
}

// Daily Challenge: the most right answers first, then the shortest total time (a missing time is the worst one).
function compareChallengeScores(a, b) {
  if (b.score !== a.score) return b.score - a.score
  return (a.elapsedTime ?? Infinity) - (b.elapsedTime ?? Infinity)
}

export const sortDailyScores = (scores) => rankScores(scores, compareDailyScores)
export const sortChallengeScores = (scores) => rankScores(scores, compareChallengeScores)
