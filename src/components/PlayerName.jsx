import React from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import ReportButton from './ReportButton'
import { useDecoration } from '../hooks/useDecoration'
import { decorationStyle } from '../utils/decorations'
import FlagTile from './FlagTile'
import TitleChip from './TitleChip'
import './PlayerName.css'

// Whether a leaderboard entry belongs to the signed-in account.
export const isMine = (entry, account) => Boolean(account?.uid && entry.uid === account.uid)

// Row class for the signed-in player's own entries.
export const mineClass = (entry, account) => (isMine(entry, account) ? ' leaderboard-row--mine' : '')

// "+" next to another player's name: sends them a friend request (or accepts theirs). Gone once you are friends.
function QuickAdd({ account, entry }) {
  const { t } = useTranslation()
  const friendships = useFriendships(account.uid)
  const [failed, setFailed] = useState(false)
  if (friendships.loading) return null
  const status = friendships.all.find((item) => item.uid === entry.uid)?.status
  if (status === 'friend') return null
  if (status === 'outgoing') return <span className="player-name__sent" title={t('friends.request_sent')}>✓</span>

  const add = async (event) => {
    event.stopPropagation()
    try {
      await sendFriendRequestTo({ uid: account.uid, username: account.username }, entry.uid, friendships.all)
      setFailed(false)
    } catch (error) {
      console.warn('[friends]', error?.code, error)
      setFailed(true)
    }
  }
  return (
    <button
      type="button"
      className={`player-name__add${failed ? ' player-name__add--failed' : ''}`}
      aria-label={t('friends.quick_add', { username: entry.name })}
      title={t('friends.quick_add', { username: entry.name })}
      onClick={add}
    >
      {failed ? '!' : '+'}
    </button>
  )
}

// Name of a leaderboard entry, laid out like the app's: the flag the player wears as a small avatar (in their frame), then
// two lines, the name (a link to the profile when it belongs to an account, with a "you" badge on the signed-in
// player's entries) and under it the title chip. With `reportIn` (the leaderboard's collection, for entries that came
// with their id), the other players' entries get a discreet report button on that second line. Nothing sits next to
// the name, so that it keeps the row's room.
export default function PlayerName({ entry, account, reportIn }) {
  const { t } = useTranslation()
  const { frame, nameColor, flag, title } = decorationStyle(useDecoration(entry.uid))
  const report = reportIn && entry.id && !isMine(entry, account)
  if (!entry.uid) {
    return (
      <span className="player-name">
        <span className="player-name__lines">
          <span className="player-name__line">{entry.name}</span>
          {report && <span className="player-name__below"><ReportButton collection={reportIn} entry={entry} /></span>}
        </span>
      </span>
    )
  }
  const frameStyle = frame ? { borderColor: frame.color, borderStyle: frame.style === 'dashed' ? 'dashed' : 'solid', '--ring-outer': frame.color2 } : undefined
  const duo = frame?.style === 'duo' ? ' player-name__ring--duo' : ''
  return (
    <span className="player-name">
      {flag && (
        <span className={`player-name__avatar${frame ? '' : ' player-name__avatar--plain'}${duo}`} style={frameStyle} aria-hidden="true">
          <FlagTile iso={flag} blur={2} className="player-name__flag" onError={(event) => { event.currentTarget.parentElement.style.display = 'none' }} />
        </span>
      )}
      <span className="player-name__lines">
        <span className="player-name__line">
          {frame && !flag && <span className={`player-name__ring${duo}`} style={frameStyle} aria-hidden="true" />}
          <Link
            to={`/player/${entry.uid}`}
            className={`player-name__link${nameColor ? ' player-name__link--colored' : ''}`}
            style={nameColor ? { '--name-color': nameColor } : undefined}
            onClick={(event) => event.stopPropagation()}
          >
            {entry.name}
          </Link>
          {isMine(entry, account) && <span className="player-name__you">{t('score_save.you')}</span>}
        </span>
        {(title || report) && (
          <span className="player-name__below">
            <TitleChip title={title} />
            {report && <ReportButton collection={reportIn} entry={entry} />}
          </span>
        )}
      </span>
    </span>
  )
}
