// What the reward overlays read from an XP claim (onXpClaimed in utils/xp) and from the cached account.
import { readFlags, RARITY_COLORS } from '../../utils/flagCollection'
import { FLAG_POOL } from '../../utils/flagCollectionData'
import { cachedPublicData } from '../../utils/publicProfile'

const RARITY_OF = new Map(FLAG_POOL.map((flag) => [flag.iso, flag.rarity]))

export const rarityOf = (iso) => RARITY_OF.get(iso) ?? 'common'
export const rarityColor = (rarity) => RARITY_COLORS[rarity]

// Why a claim paid fragments, one line per source: "Tous les défis du jour : +1 fragment". The dailies and the streak
// come from claim.rewards, the missions and the levels from claim.sources (absent from an older server), the perfect
// scores from claim.records.
export function rewardLines(t, claim) {
  const line = (reason, count) => t('missions.reward_line', { reason, reward: t('missions.fragments', { count }) })
  const lines = (claim.rewards ?? [])
    .filter((reward) => reward.fragments > 0)
    .map((reward) => line(t(`missions.reward_${reward.kind}`, { days: reward.streak }), reward.fragments))
  const { missions = 0, levels = 0 } = claim.sources ?? {}
  if (missions > 0) lines.push(line(t('missions.reward_missions'), missions))
  if (levels > 0) lines.push(line(t('missions.reward_level', { level: claim.level }), levels))
  const perfect = (claim.records ?? []).reduce((sum, reward) => sum + (reward.kind === 'perfect' ? reward.fragments ?? 0 : 0), 0)
  if (perfect > 0) lines.push(line(t('missions.reward_perfect'), perfect))
  return lines
}

// The flags of the account after the claim (patched in the cache before the listeners run), or null when unknown.
// claim.demoFlags is dev only (see __emitXpClaimed): it stands in for the cached account.
export function flagsAfter(claim, uid) {
  if (claim.demoFlags) return claim.demoFlags
  const data = uid ? cachedPublicData(uid) : null
  return data ? readFlags(data, FLAG_POOL) : null
}

// Style of one piece (a cell of a cols x rows grid) showing only its part of the flag image.
export function pieceStyle(iso, index, cols, rows, imageUrl = `/flags/${iso.toLowerCase()}.png`) {
  const col = index % cols
  const row = Math.floor(index / cols)
  return {
    backgroundImage: `url(${imageUrl})`,
    backgroundSize: `${cols * 100}% ${rows * 100}%`,
    backgroundPosition: `${cols > 1 ? (col / (cols - 1)) * 100 : 0}% ${rows > 1 ? (row / (rows - 1)) * 100 : 0}%`,
  }
}
