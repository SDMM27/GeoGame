import { rankScores } from './dailyScores'

// Country Ranking: the best score first, then the smallest total error; equal ones share their rank.
function compareRankingScores(a, b) {
  if (b.score !== a.score) return b.score - a.score
  return (a.totalError ?? Infinity) - (b.totalError ?? Infinity)
}

export const sortRankingScores = (scores) => rankScores(scores, compareRankingScores)
