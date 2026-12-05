// Players to add as friends (search results, players met in rooms, the community): one row each with the right
// button for where the two accounts stand.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'

import { useDecoration } from '@shared/hooks/useDecoration'
import { decorationStyle } from '@shared/utils/decorations'
import { friendErrorKey, sendFriendRequestTo } from '@shared/utils/friends'

import { type Account } from '@/account/auth'
import { Kicker } from '@/components/flight'
import { UserAvatar } from '@/components/profile/ProfileSections'
import { TitleChip } from '@/components/TitleChip'
import { Button, Text, Touchable } from '@/components/ui'
import { fonts, makeStyles, radius, space, useColors } from '@/theme'

// `rank` and `detail` (e.g. "12 pts") are for leaderboards; `reward` is the flag fragments the rank pays (league).
// The player's title chip (nothing when they have none).
function PlayerTitle({ uid }: { uid: string }) {
  const { title } = decorationStyle(useDecoration(uid))
  return <TitleChip title={title} />
}

export type Candidate = { uid: string; name: string; rank?: number; detail?: string; reward?: number }
// A band of ranks `fromRank`..`toRank` of a ranked list (league: podium, fragments): its header is drawn above its first player.
export type Zone = { fromRank: number; toRank?: number; label: string; note: string; color: string }
type Friendship = { id: string; uid: string; username: string; status: 'friend' | 'incoming' | 'outgoing' }
export type FriendshipsState = { all: Friendship[] }
export type CandidateMessage = { kind: 'error' | 'notice'; text: string }

function CandidateButton({
  account,
  friendships,
  uid,
  onMessage,
  compact,
}: {
  account: Account
  friendships: FriendshipsState
  uid: string
  onMessage?: (message: CandidateMessage) => void
  // In a ranked list (league): an icon instead of a word, so that the row leaves its room to the name
  compact?: boolean
}) {
  const { t } = useTranslation()
  const styles = useStyles()
  const colors = useColors()
  const [busy, setBusy] = useState(false)
  const status = friendships.all.find((item) => item.uid === uid)?.status
  if (uid === account.uid || !account.username) return null
  if ((status === 'friend' || status === 'outgoing') && compact) {
    const label = t(status === 'friend' ? 'friends.is_friend' : 'friends.request_sent')
    return (
      <View accessible accessibilityLabel={label} style={styles.compactState}>
        <MaterialCommunityIcons name={status === 'friend' ? 'account-check-outline' : 'account-clock-outline'} size={18} color={colors.textMuted} />
      </View>
    )
  }
  if (status === 'friend' || status === 'outgoing') {
    return (
      <View style={styles.state}>
        <MaterialCommunityIcons name="check" size={16} color={colors.textMuted} />
        <Text variant="caption">{t(status === 'friend' ? 'friends.is_friend' : 'friends.request_sent')}</Text>
      </View>
    )
  }

  const add = async () => {
    setBusy(true)
    try {
      const player = await sendFriendRequestTo({ uid: account.uid, username: account.username as string }, uid, friendships.all)
      onMessage?.({ kind: 'notice', text: t(status === 'incoming' ? 'friends.now_friends' : 'friends.sent', { username: player.username }) })
    } catch (error) {
      onMessage?.({ kind: 'error', text: t(`friends.errors.${friendErrorKey(error)}`) })
    }
    setBusy(false)
  }

  const label = t(status === 'incoming' ? 'friends.accept' : 'friends.add')
  if (compact) {
    return (
      <Touchable accessibilityRole="button" accessibilityLabel={label} disabled={busy} hitSlop={8} onPress={add} style={styles.compactAdd}>
        <MaterialCommunityIcons name={status === 'incoming' ? 'account-check' : 'account-plus-outline'} size={18} color={colors.accent} />
      </Touchable>
    )
  }
  return <Button label={label} onPress={add} loading={busy} style={styles.smallButton} />
}

// `account` is the signed-in one, or null for a visitor (the list is then read-only).
export function FriendCandidates({
  players,
  account,
  friendships,
  onMessage,
  zones,
}: {
  players: Candidate[]
  account: Account | null
  friendships: FriendshipsState
  onMessage?: (message: CandidateMessage) => void
  zones?: Zone[]
}) {
  const { t } = useTranslation()
  const styles = useStyles()
  const colors = useColors()
  if (players.length === 0) return null
  // The zone each player opens: the last one whose first rank is reached, shown once
  const zoneOf = (player: Candidate) => (player.rank == null ? undefined : [...(zones ?? [])].reverse().find((zone) => player.rank! >= zone.fromRank && player.rank! <= (zone.toRank ?? Infinity)))
  return (
    <View style={styles.list}>
      {players.map((player, index) => {
        const zone = zoneOf(player)
        const header = zone && zone !== (index > 0 ? zoneOf(players[index - 1]) : undefined) ? zone : null
        const mine = account?.uid === player.uid
        return (
        <View key={player.uid}>
        {header && (
          <View style={[styles.zone, { backgroundColor: `${header.color}14` }]}>
            <Kicker color={header.color} size={9}>
              {header.label}
            </Kicker>
            <Kicker color={header.color} size={9}>
              {header.note}
            </Kicker>
          </View>
        )}
        <View style={[styles.row, index > 0 && !header && styles.divider, mine && { backgroundColor: `${colors.accent}14`, borderLeftWidth: 3, borderLeftColor: colors.accent }]}>
          {player.rank != null ? (
            <Text style={[styles.rank, { color: zone?.color ?? colors.textMuted }]}>
              {player.rank}
            </Text>
          ) : null}
          <Touchable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/player/[uid]', params: { uid: player.uid } })}
            style={styles.who}>
            <UserAvatar uid={player.uid} username={player.name} size={40} />
            {/* The name alone on its line, the title under it: side by side they left the name a letter or two */}
            <View style={styles.lines}>
              <View style={styles.nameLine}>
                <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }} color={mine ? colors.accent : colors.text}>
                  {player.name}
                </Text>
                {mine && <Kicker size={8}>{t('mobile.flight.you')}</Kicker>}
              </View>
              <PlayerTitle uid={player.uid} />
            </View>
          </Touchable>
          {player.detail || player.reward ? (
            <View style={styles.values}>
              {player.detail ? <Text style={[styles.detail, { color: colors.gold }]}>{player.detail}</Text> : null}
              {player.reward ? (
                <View style={styles.reward} accessible accessibilityLabel={`+${player.reward}`}>
                  <MaterialCommunityIcons name="flag-variant" size={12} color={zone?.color ?? colors.accent} />
                  <Text style={[styles.detail, { color: zone?.color ?? colors.accent }]}>+{player.reward}</Text>
                </View>
              ) : null}
            </View>
          ) : null}
          {account?.username ? (
            <CandidateButton account={account} friendships={friendships} uid={player.uid} onMessage={onMessage} compact={player.rank != null} />
          ) : null}
        </View>
        </View>
        )
      })}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  list: { borderRadius: radius.lg, backgroundColor: colors.board, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.md },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  who: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 },
  lines: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 4 },
  nameLine: { maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: space.sm },
  values: { alignItems: 'flex-end', gap: 2 },
  compactState: { width: 28, alignItems: 'center' },
  compactAdd: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderRadius: 14, borderWidth: 1, borderColor: colors.accent },
  rank: { width: 24, textAlign: 'center', fontFamily: fonts.monoBold, fontSize: 14 },
  zone: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space.sm, paddingHorizontal: space.md, paddingVertical: 7 },
  reward: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  detail: { fontFamily: fonts.monoBold, fontSize: 12, fontVariant: ['tabular-nums'] },
  smallButton: { minHeight: 38, paddingHorizontal: space.md },
  state: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
}))
