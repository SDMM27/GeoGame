// Leaderboard of one Daily Challenge (right answers out of 12, then fastest). A row opens on the player's 12 rounds.
import { router } from 'expo-router'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, View } from 'react-native'

import { CHALLENGE_ROUNDS } from '@shared/utils/dailyChallenge'
import { challengeRounds } from '@shared/utils/dailyChallengeRounds'
import { formatTime } from '@shared/utils/formatTime'
import { GAME_TYPES } from '@shared/utils/gameTypes'
import { fetchChallengeScores } from '@shared/utils/saveScore'
import { useDailyAnswers } from '@shared/hooks/useDailyAnswers'

import { useAccount } from '@/account/auth'
import { useLeaderboard } from '@/hooks/useLeaderboard'
import { loadErrorKey } from '@/leaderboards'
import { type SurvivalRound } from '@/components/survival/SurvivalRounds'
import { makeStyles, radius, space, useColors } from '@/theme'
import { Text } from '../ui'
import { ChallengeRoundList } from './ChallengeRoundList'
import { DecoratedName } from '../leaderboards/DecoratedName'
import { ReportFlag } from '../leaderboards/ReportFlag'
import { ExpandableRow } from './ExpandableRow'
import { rankOf, visibleRows } from './leaderboardRows'

type ChallengeScore = { id?: string; name: string; rank?: number; uid?: string; score: number; elapsedTime?: number | null; results?: boolean[] }

const MEDALS = ['🥇', '🥈', '🥉']
const DEFAULT_MAX_ROWS = 20

export function ChallengeLeaderboard({
  dailyKey,
  todayKey = dailyKey,
  refreshKey,
  maxRows = DEFAULT_MAX_ROWS,
  onSettled,
}: {
  dailyKey: string
  // The current daily key when `dailyKey` is a past day shown (its rounds are open); by default the day is today
  todayKey?: string
  refreshKey?: unknown
  maxRows?: number
  onSettled?: () => void
}) {
  const { t } = useTranslation()
  const colors = useColors()
  const styles = useStyles()
  const { account } = useAccount()
  const { scores, error } = useLeaderboard<ChallengeScore>(
    `${GAME_TYPES.DAILY_CHALLENGE}|${dailyKey}`,
    () => fetchChallengeScores(dailyKey),
    refreshKey,
    onSettled
  )
  // The round list gives the day's 12 answers away: locked like the answers of the other dailies
  const answers = useDailyAnswers({ gameType: GAME_TYPES.DAILY_CHALLENGE, day: dailyKey, todayKey, uid: account?.uid, refreshKey }) as { locked: boolean; signedIn: boolean }
  // The kinds of round of the day, for the grids
  const rounds = useMemo(() => (dailyKey ? challengeRounds(dailyKey) : []), [dailyKey])

  const details = (score: ChallengeScore) => {
    if (!Array.isArray(score.results) || score.results.length !== rounds.length) return undefined
    if (answers.locked) return <Text variant="caption">{t(answers.signedIn ? 'leaderboard.answers_locked' : 'leaderboard.answers_locked_signed_out')}</Text>
    const mine = Boolean(score.uid) && score.uid === account?.uid
    return (
      <>
        <Text variant="label">{t(mine ? 'daily_challenge.rounds_title' : 'daily_challenge.player_rounds_title')}</Text>
        <ChallengeRoundList rounds={rounds as SurvivalRound[]} rights={score.results} />
      </>
    )
  }

  return (
    <View style={styles.card}>
      <Text variant="bodyStrong">{t('leaderboard.title')}</Text>
      {error ? (
        <Text variant="caption" color={colors.danger}>
          {t(loadErrorKey(error))}
        </Text>
      ) : !scores ? (
        <ActivityIndicator color={colors.textMuted} style={{ paddingVertical: space.lg }} />
      ) : scores.length === 0 ? (
        <Text variant="caption">{t('leaderboard.no_scores_today')}</Text>
      ) : (
        visibleRows(scores, account?.uid, maxRows).map(({ score, index }) => (
          <ExpandableRow
            key={score.id ?? `${score.name}-${index}`}
            style={[styles.row, rankOf(score, index) <= 3 && styles.rowTop, Boolean(score.uid) && score.uid === account?.uid && styles.rowMine]}
            details={details(score)}
            report={
              score.id && !(score.uid && score.uid === account?.uid) ? (
                <ReportFlag withLabel target={{ collection: 'daily_scores', id: score.id, name: score.name }} />
              ) : undefined
            }>
            <Text variant="bodyStrong" style={styles.rank}>
              {MEDALS[rankOf(score, index) - 1] ?? `${rankOf(score, index)}`}
            </Text>
            <DecoratedName uid={score.uid} fill onPress={score.uid ? () => router.push({ pathname: '/player/[uid]', params: { uid: score.uid! } }) : undefined}>
              {score.name}
              {score.uid === account?.uid && score.uid && (
                <Text variant="caption" color={colors.accent}>
                  {'  '}
                  {t('score_save.you')}
                </Text>
              )}
            </DecoratedName>
            {/* The value over its detail (time, positions): side by side they left the name a few letters */}
            <View style={styles.score}>
              <Text variant="bodyStrong" style={styles.value}>
                {score.score}/{CHALLENGE_ROUNDS}
              </Text>
              <Text variant="caption" style={styles.time}>
                {score.elapsedTime != null ? formatTime(score.elapsedTime) : '—'}
              </Text>
            </View>
          </ExpandableRow>
        ))
      )}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  card: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  row: { paddingVertical: 6, paddingHorizontal: space.sm, borderRadius: radius.sm },
  rowTop: { backgroundColor: colors.surfaceHigh },
  rowMine: { borderWidth: 1, borderColor: colors.accent },
  rank: { width: 28, textAlign: 'center' },
  score: { alignItems: 'flex-end', minWidth: 44 },
  value: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  time: { textAlign: 'right', fontVariant: ['tabular-nums'] },
}))
