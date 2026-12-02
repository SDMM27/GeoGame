// What the reward overlays read from an XP claim (onXpClaimed in @shared/utils/xp) and from the cached account.
import type { TFunction } from 'i18next'

import { readFlags, RARITY_COLORS } from '@shared/utils/flagCollection'
import { FLAG_POOL } from '@shared/utils/flagCollectionData'
import { cachedPublicData } from '@shared/utils/publicProfile'

export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary'
export type FlagsState = { unlocked: string[]; current: string | null; pieces: number }
// What the dailies and the streak paid (grantXp in @shared/utils/missions): { kind, fragments, streak? }.
export type Reward = { kind: 'dailies_all' | 'dailies_won_3' | 'dailies_won_all' | 'streak'; fragments: number; streak?: number }
export type Claim = {
  uid?: string
  gained: number
  levelUp: boolean
  level: number
  fragments?: number
  rewards?: Reward[]
  // Fragments of the missions (bonuses included) and of the levels; an older server sends none
  sources?: { missions?: number; levels?: number } | null
  // Record rewards: a perfect score pays fragments
  records?: { kind: string; fragments?: number }[]
  unlockedFlags?: string[]
  unlockedHistoricalFlags?: string[]
  // Scroll seals paid, the account's scrolls after the claim, and the scrolls opened (starter gift included)
  seals?: number
  scrolls?: { unlocked: string[]; seals: number } | null
  unlockedScrolls?: string[]
  // Dev only (see __emitXpClaimed): stands in for the cached account, to preview the overlays without a server.
  demoFlags?: FlagsState
}

const RARITY_OF = new Map((FLAG_POOL as { iso: string; rarity: Rarity }[]).map((flag) => [flag.iso, flag.rarity]))

export const rarityOf = (iso: string): Rarity => RARITY_OF.get(iso) ?? 'common'
export const rarityColor = (rarity: Rarity): string => (RARITY_COLORS as Record<Rarity, string>)[rarity]

/** Why a claim paid fragments, one line per source: "Tous les défis du jour : +1 fragment". The dailies and the streak
 *  come from claim.rewards, the missions and the levels from claim.sources (absent from an older server), the perfect
 *  scores from claim.records. */
export function rewardLines(t: TFunction, claim: Claim): string[] {
  const line = (reason: string, count: number) => t('missions.reward_line', { reason, reward: t('missions.fragments', { count }) })
  const lines = (claim.rewards ?? [])
    .filter((reward) => reward.fragments > 0)
    .map((reward) => line(t(`missions.reward_${reward.kind}`, { days: reward.streak }), reward.fragments))
  const { missions = 0, levels = 0 } = claim.sources ?? {}
  if (missions > 0) lines.push(line(t('missions.reward_missions'), missions))
  if (levels > 0) lines.push(line(t('missions.reward_level', { level: claim.level }), levels))
  const perfect = (claim.records ?? []).reduce((sum, reward) => sum + (reward.kind === 'perfect' ? (reward.fragments ?? 0) : 0), 0)
  if (perfect > 0) lines.push(line(t('missions.reward_perfect'), perfect))
  return lines
}

/** The flags of the account after the claim (patched in the cache before the listeners run), or null when unknown. */
export function flagsAfter(claim: Claim, uid: string | undefined): FlagsState | null {
  if (claim.demoFlags) return claim.demoFlags
  const data = uid ? cachedPublicData(uid) : null
  return data ? (readFlags(data, FLAG_POOL) as FlagsState) : null
}

/** Runs a haptic call; nothing happens on the platforms without haptics. */
export function haptic(run: () => Promise<void>) {
  try {
    run().catch(() => {})
  } catch {
    // no haptics here
  }
}
