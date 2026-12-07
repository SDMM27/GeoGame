// End-of-game line: the countries this game added to the mistakes notebook, with a way to review them
// (the practice game for the modes of REPLAY_MODES, the notebook for the other modes). `count` comes from useMistakesAddedSince.
import React from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { GAME_TYPES } from '../utils/gameTypes'
import { REPLAY_MODES } from '../utils/mistakes'
import './MistakesNudge.css'

const REPLAY_ROUTES = {
  [GAME_TYPES.PLACEMENT]: '/game',
  [GAME_TYPES.HARDCORE]: '/game',
  [GAME_TYPES.FLAGS]: '/flag-game',
  [GAME_TYPES.MISSING_FLAG]: '/missing-flag',
  [GAME_TYPES.CAPITALS]: '/capitals-game',
  [GAME_TYPES.BORDER_GUESS]: '/border-guess',
  [GAME_TYPES.SURVIVAL]: '/survival',
}

export default function MistakesNudge({ mode, count }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  if (!(count > 0)) return null
  const canReplay = REPLAY_MODES.includes(mode)
  const open = () =>
    canReplay ? navigate(REPLAY_ROUTES[mode], { state: { practice: true, isTraining: true, gameType: mode } }) : navigate('/mistakes')
  return (
    <p className="mistakes-nudge">
      <span>{t('mistakes.added', { count })}</span>
      <button type="button" className="mistakes-nudge-action" onClick={open}>
        {t(canReplay ? 'mistakes.review' : 'mistakes.notebook')}
      </button>
    </p>
  )
}
