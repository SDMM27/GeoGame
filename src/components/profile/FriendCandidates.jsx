// Players to add as friends (search results, players met in rooms): one row each with the right button for
// where the two accounts stand.
import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { friendErrorKey, sendFriendRequestTo } from '../../utils/friends'
import { useDecoration } from '../../hooks/useDecoration'
import { decorationStyle } from '../../utils/decorations'
import TitleChip from '../TitleChip'
import { UserAvatar } from './ProfileBody'
import './FriendsPanel.css'
import RankBadge from '../RankBadge'

// `compact` (a ranked list, the league): a symbol instead of a word, so that the row leaves its room to the name.
function CandidateButton({ account, friendships, uid, onMessage, compact }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const status = friendships.all.find((item) => item.uid === uid)?.status
  if (uid === account.uid) return null
  if (status === 'friend' || status === 'outgoing') {
    const label = t(status === 'friend' ? 'friends.is_friend' : 'friends.request_sent')
    if (compact) return <span className="friends-state friends-state--compact" title={label} role="img" aria-label={label}>{status === 'friend' ? '✓' : '…'}</span>
    return <span className="friends-state">✓ {label}</span>
  }

  const add = async () => {
    setBusy(true)
    try {
      const player = await sendFriendRequestTo({ uid: account.uid, username: account.username }, uid, friendships.all)
      onMessage?.({ kind: 'notice', text: t(status === 'incoming' ? 'friends.now_friends' : 'friends.sent', { username: player.username }) })
    } catch (error) {
      onMessage?.({ kind: 'error', text: t(`friends.errors.${friendErrorKey(error)}`) })
    }
    setBusy(false)
  }

  const label = t(status === 'incoming' ? 'friends.accept' : 'friends.add')
  return (
    <button
      type="button"
      className={`friends-btn friends-btn--primary${compact ? ' friends-btn--compact' : ''}`}
      disabled={busy}
      onClick={add}
      aria-label={compact ? label : undefined}
      title={compact ? label : undefined}
    >
      {compact ? '+' : label}
    </button>
  )
}

// The player's title chip (nothing when they have none).
function PlayerTitle({ uid }) {
  const { title } = decorationStyle(useDecoration(uid))
  return <TitleChip title={title} />
}

// `players`: [{ uid, name, rank?, detail?, reward? }] (a rank and a detail such as "12 pts" for a leaderboard; `reward`:
// the flag fragments the rank pays, league). Nothing is shown for an empty list. Without an `account` (a visitor) there
// are no buttons, only the list.
export default function FriendCandidates({ players, account, friendships, onMessage }) {
  const { t } = useTranslation()
  if (players.length === 0) return null
  return (
    <ul className="profile-list">
      {players.map((player) => (
        <li key={player.uid} className="friends-row">
          {player.rank != null && <span className="friends-rank"><RankBadge rank={player.rank} plain /></span>}
          <Link to={`/player/${player.uid}`} className="friends-who">
            <UserAvatar uid={player.uid} username={player.name} size={36} />
            {/* The name alone on its line, the title under it: side by side they left the name a letter or two */}
            <span className="friends-who__lines">
              <span className="friends-who__name">{player.name}</span>
              <PlayerTitle uid={player.uid} />
            </span>
          </Link>
          {(player.detail || player.reward > 0) && (
            <span className="friends-values">
              {player.detail && <span className="friends-detail">{player.detail}</span>}
              {player.reward > 0 && (
                <span
                  className={`friends-reward${player.rank <= 3 ? ' friends-reward--podium' : ''}`}
                  title={t('league.win_reward', { count: player.reward })}
                  role="img"
                  aria-label={t('league.win_reward', { count: player.reward })}
                >
                  <span aria-hidden="true">🚩 +{player.reward}</span>
                </span>
              )}
            </span>
          )}
          {account?.username && friendships && (
            <CandidateButton account={account} friendships={friendships} uid={player.uid} onMessage={onMessage} compact={player.rank != null} />
          )}
        </li>
      ))}
    </ul>
  )
}
