// "Mes erreurs": the countries missed in solo games, per mode, kept on this device (utils/mistakes.js), and the
// practice game that replays them, in every mode.
import React, { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import NavBar from '../components/NavBar'
import { useMistakes } from '../hooks/useMistakes'
import { CLEAR_AFTER, MISTAKE_MODES, REPLAY_MODES } from '../utils/mistakes'
import { isoOf, lastMissLabel, modeTitleKey, toneOf } from '../utils/mistakesView'
import { getCountryName } from '../utils/getCountryName'
import { GAME_TYPES } from '../utils/gameTypes'
import './AccountPage.css'
import './MistakesPage.css'

const REPLAY_ROUTES = {
  [GAME_TYPES.PLACEMENT]: '/game',
  [GAME_TYPES.HARDCORE]: '/game',
  [GAME_TYPES.FLAGS]: '/flag-game',
  [GAME_TYPES.MISSING_FLAG]: '/missing-flag',
  [GAME_TYPES.CAPITALS]: '/capitals-game',
  [GAME_TYPES.BORDER_GUESS]: '/border-guess',
  [GAME_TYPES.SURVIVAL]: '/survival',
}

function CountryCard({ entry, language }) {
  const { t } = useTranslation()
  const iso = isoOf(entry.country)
  const name = (iso && getCountryName(iso, language)) || entry.country
  return (
    <li className={`mistakes-card mistakes-card--${toneOf(entry.misses)}`}>
      {iso && <img className="mistakes-flag" src={`/flags/${iso.toLowerCase()}.png`} alt="" loading="lazy" />}
      <strong className="mistakes-name">{name}</strong>
      <span className="mistakes-meta">
        {t('mistakes.misses', { count: entry.misses })} · {lastMissLabel(entry.lastMissAt, language)}
      </span>
      <span
        className="mistakes-mastery"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={CLEAR_AFTER}
        aria-valuenow={entry.cleared}
        aria-label={t('mistakes.mastery', { cleared: entry.cleared, total: CLEAR_AFTER })}
      >
        <span style={{ width: `${(entry.cleared / CLEAR_AFTER) * 100}%` }} />
      </span>
    </li>
  )
}

export default function MistakesPage() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { counts, total, mistakes } = useMistakes()
  const [chosen, setChosen] = useState(null)
  const mode = chosen ?? MISTAKE_MODES.find((candidate) => counts[candidate] > 0) ?? MISTAKE_MODES[0]
  const list = mistakes(mode)
  const canReplay = REPLAY_MODES.includes(mode) && list.length > 0

  return (
    <div className="account-page">
      <NavBar />
      <main className="account-main account-main--wide mistakes-main">
        <header className="mistakes-header">
          <h1 className="account-title gg-title">{t('mistakes.title')}</h1>
          <span className="mistakes-device">{t('mistakes.device')}</span>
        </header>

        <section className="mistakes-hero">
          <span className="mistakes-ring" aria-hidden="true">{total}</span>
          <div>
            <strong>{t('mistakes.total', { count: total })}</strong>
            <p className="profile-muted">{t('mistakes.hint')}</p>
          </div>
        </section>

        <div className="mistakes-modes" role="group" aria-label={t('mistakes.modes')}>
          {MISTAKE_MODES.map((candidate) => (
            <button
              key={candidate}
              type="button"
              className="mistakes-mode"
              aria-pressed={candidate === mode}
              onClick={() => setChosen(candidate)}
            >
              <strong>{counts[candidate]}</strong>
              <span>{t(modeTitleKey(candidate))}</span>
            </button>
          ))}
        </div>

        {list.length > 0 ? (
          <ul className="mistakes-grid">
            {list.map((entry) => <CountryCard key={entry.country} entry={entry} language={i18n.language} />)}
          </ul>
        ) : (
          <p className="mistakes-empty">{t(total === 0 ? 'mistakes.empty_all' : 'mistakes.empty_mode')}</p>
        )}

        {list.length > 0 && (
          <div className="mistakes-action">
            {canReplay ? (
              <button
                type="button"
                className="mistakes-replay"
                onClick={() => navigate(REPLAY_ROUTES[mode], { state: { practice: true, isTraining: true, gameType: mode } })}
              >
                {t('mistakes.replay', { count: list.length })}
              </button>
            ) : (
              <p className="profile-muted">{t('mistakes.soon')}</p>
            )}
          </div>
        )}
      </main>
    </div>
  )
}
