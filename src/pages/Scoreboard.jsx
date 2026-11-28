// src/pages/Scoreboard.jsx
import React, { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { fetchSoloScores } from '../utils/saveScore'
import { formatTime } from '../utils/formatTime'
import { useAccount } from '../auth'
import PlayerName, { mineClass } from '../components/PlayerName'
import { GAME_TYPES } from '../utils/gameTypes'
import { CONTINENTS } from '../utils/continents'
import { ALL_CONTINENTS, ALL_DIFFICULTIES, DIFFICULTIES } from '../utils/leaderboards'
import GamePicker from '../components/GamePicker'
import GameEmblem from '../components/GameEmblem'
import './scoreboard.css'
import RankBadge from '../components/RankBadge'

const ACTIVE_GAMES = [
  { id: GAME_TYPES.PLACEMENT, labelKey: 'games.placement.title' },
  { id: GAME_TYPES.HARDCORE, labelKey: 'games.hardcore.title' },
  { id: GAME_TYPES.FLAGS, labelKey: 'games.flags.title' },
  { id: GAME_TYPES.MISSING_FLAG, labelKey: 'games.missing_flag.title' },
  { id: GAME_TYPES.CAPITALS, labelKey: 'games.capitals.title' },
]
const ALL_GAMES_VALUE = 'AllGames'
const GAME_LABEL_KEYS = Object.fromEntries(ACTIVE_GAMES.map((game) => [game.id, game.labelKey]))

export default function Scoreboard({ defaultGame = GAME_TYPES.PLACEMENT, continentMode = false }) {
  const { t } = useTranslation()
  const { account } = useAccount()
  const [scores, setScores] = useState([])
  const [selectedGame, setSelectedGame] = useState(defaultGame)
  const [selectedDifficulty, setSelectedDifficulty] = useState(ALL_DIFFICULTIES)
  const [selectedContinent, setSelectedContinent] = useState(ALL_CONTINENTS)
  const [loading, setLoading] = useState(true)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    setSelectedGame(defaultGame)
  }, [defaultGame])

  // The best 100 scores of the selected filters, fetched again whenever they change.
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setFailed(false)
    fetchSoloScores({ game: selectedGame, continentMode, difficulty: selectedDifficulty, continent: selectedContinent })
      .then((result) => {
        if (!cancelled) setScores(result)
      })
      .catch((error) => {
        console.error(error)
        if (!cancelled) {
          setScores([])
          setFailed(true)
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [selectedGame, continentMode, selectedDifficulty, selectedContinent])

  // « All games » mixes the games' scores: each row then says which game it was
  const showGame = selectedGame === ALL_GAMES_VALUE

  return (
    <div className="scoreboard">
      <p className="gg-kicker">{t('scores.kicker')}</p>
      <h1 className="scoreboard-title gg-title">{t('scoreboard.title')}</h1>

      <div className="scoreboard-filters">
        <GamePicker games={ACTIVE_GAMES} value={selectedGame} onChange={setSelectedGame} allValue={ALL_GAMES_VALUE} />

        {continentMode ? (
          <select
            className="scoreboard-select"
            aria-label={t('scoreboard.filter_continent')}
            value={selectedContinent}
            onChange={(event) => setSelectedContinent(event.target.value)}
          >
            {CONTINENTS.map(({ name }) => (
              <option key={name} value={name}>{t(`continents.${name}`, name)}</option>
            ))}
            <option value={ALL_CONTINENTS}>{t('options.all_continents')}</option>
          </select>
        ) : (
          <select
            className="scoreboard-select"
            aria-label={t('scoreboard.filter_difficulty')}
            value={selectedDifficulty}
            onChange={(event) => setSelectedDifficulty(event.target.value)}
          >
            {DIFFICULTIES.map((difficulty) => (
              <option key={difficulty} value={difficulty}>{t(`difficulties.${difficulty}`, difficulty)}</option>
            ))}
            <option value={ALL_DIFFICULTIES}>{t('options.all_scores')}</option>
          </select>
        )}
      </div>

      {loading ? (
        <p className="scoreboard-loading">{t('messages.loading')}</p>
      ) : failed ? (
        <p className="scoreboard-empty">{t('messages.page_load_error')}</p>
      ) : scores.length === 0 ? (
        <p className="scoreboard-empty">{t('scoreboard.no_ascension_scores')}</p>
      ) : (
        <div className={`scoreboard-table${showGame ? ' scoreboard-table--games' : ''}`}>
          <div className="scoreboard-header gg-board-head">
            <span>#</span>
            <span>{t('labels.player')}</span>
            {showGame && <span>{t('labels.game')}</span>}
            <span>{t('profile.details.score')}</span>
            <span>{t('leaderboard.time')}</span>
            <span>{continentMode ? t('atlas.continent') : t('mp_room.difficulty')}</span>
          </div>
          {scores.map((score, index) => (
            <div
              key={index}
              className={`scoreboard-row ${index < 3 ? 'scoreboard-row--top' : ''}${mineClass(score, account)}`}
            >
              <span className="scoreboard-rank">
                <RankBadge rank={index + 1} />
              </span>
              <span className="scoreboard-name"><PlayerName entry={score} account={account} reportIn="scores" /></span>
              {showGame && (
                <span className="scoreboard-game">
                  <GameEmblem game={score.gameType} size={22} />
                  <span>{GAME_LABEL_KEYS[score.gameType] ? t(GAME_LABEL_KEYS[score.gameType]) : score.gameType}</span>
                </span>
              )}
              <span className="scoreboard-score">{score.score} {t('units.pts')}</span>
              <span className="scoreboard-time">
                {score.elapsedTime != null ? formatTime(score.elapsedTime) : '—'}
              </span>
              <span className="scoreboard-difficulty">
                {/* A continent score stores its continent as its difficulty too: show it once */}
                {score.continent
                  ? score.difficulty === score.continent
                    ? t(`continents.${score.continent}`, score.continent)
                    : `${t(`difficulties.${score.difficulty}`, score.difficulty)} · ${t(`continents.${score.continent}`, score.continent)}`
                  : t(`difficulties.${score.difficulty}`, score.difficulty)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
