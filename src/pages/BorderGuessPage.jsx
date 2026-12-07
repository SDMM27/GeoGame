import React, { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLocation, useNavigate } from 'react-router-dom'
import { GeoJSON, MapContainer, useMap } from 'react-leaflet'
import { ToastContainer } from 'react-toastify'
import { getCountryName } from '../utils/getCountryName'
import { localeOf } from '../i18n/languages'
import NavBar from '../components/NavBar'
import { GameFlightTag } from '../components/GameEmblem'
import useDesktopAutofocus from '../hooks/useDesktopAutofocus'
import ShareScoreButton from '../components/ShareScoreButton'
import ChallengeBanner from '../components/ChallengeBanner'
import { resolveMode } from '../utils/challenge'
import useBorderGuessState, { BORDER_GUESS_COUNTRIES } from '../hooks/useBorderGuessState'
import { practiceCountries } from '../utils/mistakes'
import { getCountryStyle, getFocusCountry, getViewportSettings } from '../utils/borderGuessMap'
import DailyForm from './DailyForm'
import DailyLeaderboard from './DailyLeaderboard'
import { GAME_TYPES } from '../utils/gameTypes'
import { useAccount, useRecordGame } from '../auth'
import { useDailyPlayedElsewhere } from '../hooks/useDailyPlayedElsewhere'
import DailyPlayedElsewhere from '../components/DailyPlayedElsewhere'
import BorderGuessReveal from '../components/BorderGuessReveal'
import MapAssistToggle from '../components/MapAssistToggle'
import CountryClueMap from './CountryClueMap'
import { readMapAssistPref, writeMapAssistPref } from '../utils/mapAssist'
import { formatTime } from '../utils/formatTime'
import 'leaflet/dist/leaflet.css'
import '../components/map/mapTheme'
import 'react-toastify/dist/ReactToastify.css'
import './BorderGuessPage.css'
import useSubmitOnPick from '../hooks/useSubmitOnPick'
import { useMistakesAddedSince } from '../hooks/useMistakesAddedSince'
import MistakesNudge from '../components/MistakesNudge'

export function FitCountryBounds({ country }) {
  const map = useMap()

  useEffect(() => {
    if (!country) return
    const { bounds, zoom, padding } = getViewportSettings(country)
    if (!bounds.isValid()) return
    const fit = () => {
      // A full-screen map needs more room around the silhouette than the small frame on phones.
      const { x, y } = map.getSize()
      const roomy = Math.min(x, y) > 600
      map.fitBounds(bounds, { padding: roomy ? padding.map((p) => Math.max(p, 48)) : padding, maxZoom: zoom, animate: false })
    }
    fit()
    // The map fills the screen on desktop: keep the silhouette centered when the window is resized.
    map.on('resize', fit)
    return () => map.off('resize', fit)
  }, [country, map])

  return null
}

export function GuessHistory({ guesses, t, i18n }) {
  if (guesses.length === 0) {
    return <p className="border-guess-empty">{t('labels.no_attempts')}</p>
  }

  return (
    <div className="border-guess-history">
      {[...guesses].reverse().map((guess, index) => (
        <div
          key={`${guess.value}-${index}`}
          className={`border-guess-chip ${guess.isCorrect ? 'border-guess-chip--correct' : 'border-guess-chip--wrong'}`}
        >
          <div className="border-guess-chip-main">
            <span>{(guess.iso && getCountryName(guess.iso, i18n.language)) || guess.value}</span>
            {!guess.isCorrect && guess.distanceKm != null && (
              <div className="border-guess-hint">
                {guess.direction && guess.directionArrow && (
                  <span className="border-guess-arrow" aria-hidden="true">
                    {guess.directionArrow}
                  </span>
                )}
                <small>
                  {guess.distanceKm.toLocaleString(localeOf(i18n.language))} km
                  {guess.direction ? ` • ${t(`country_clue.directions.${guess.direction}`, guess.direction)}` : ''}
                </small>
              </div>
            )}
          </div>
          <strong>{guess.isCorrect ? t('labels.found') : t('labels.missed')}</strong>
        </div>
      ))}
    </div>
  )
}

export default function BorderGuessPage() {
  const { t, i18n } = useTranslation()
  const location = useLocation()
  const navigate = useNavigate()
  // "Rejouer mes erreurs": the countries of the notebook one after another, not rated, not in the history
  const [practice] = useState(() =>
    location.state?.practice ? practiceCountries(GAME_TYPES.BORDER_GUESS, BORDER_GUESS_COUNTRIES) : null
  )
  const mode = practice ? 'infinite' : resolveMode(location, 'daily')
  const {
    currentCountry,
    currentCountryISO,
    inputValue,
    setInputValue,
    guesses,
    isSolved,
    isLost,
    isComplete,
    answerName,
    filteredCountrySuggestions,
    dailyKey,
    handleSubmit,
    startNextInfiniteRound,
    revealCountry,
    goHome,
    hasStarted,
    startGame,
    elapsedTime,
    mapAssistUsed,
    markMapAssistUsed,
    practiceIndex,
    practiceDone,
  } = useBorderGuessState(mode, { practice })
  useEffect(() => {
    if (practice && !practice.length) navigate('/mistakes', { replace: true })
  }, [practice, navigate])
  const elsewhere = useDailyPlayedElsewhere(useAccount(), {
    gameType: GAME_TYPES.BORDER_GUESS,
    dailyKey,
    started: hasStarted || guesses.length > 0 || isComplete,
    enabled: mode === 'daily',
  })

  // Each country of the infinite mode is a game of the history too (it counts for the "find N countries" missions).
  useRecordGame(
    isComplete && mode === 'daily'
      ? { gameType: GAME_TYPES.BORDER_GUESS, mode: 'daily', dailyKey, solved: isSolved, attempts: guesses.length, elapsedTime }
      : isComplete && mode === 'infinite' && !practice
        ? { gameType: GAME_TYPES.BORDER_GUESS, mode: 'infinite', solved: isSolved, attempts: guesses.length }
        : null
  )

  const mistakesAdded = useMistakesAddedSince(GAME_TYPES.BORDER_GUESS, isComplete, mode === 'infinite' && !practice)

  const [mapAssistOn, setMapAssistOn] = useState(() => readMapAssistPref(GAME_TYPES.BORDER_GUESS))
  // The map displayed during the game is what puts a daily score in the map tier: turning it off afterwards does not remove it.
  const showAssistMap = mapAssistOn && !isComplete && (mode !== 'daily' || hasStarted)
  useEffect(() => {
    if (showAssistMap && !mapAssistUsed) markMapAssistUsed()
  }, [showAssistMap, mapAssistUsed]) // eslint-disable-line react-hooks/exhaustive-deps
  const score = guesses.length
  const toggleMapAssist = (on) => {
    setMapAssistOn(on)
    writeMapAssistPref(GAME_TYPES.BORDER_GUESS, on)
  }

  const inputRef = useRef(null)
  useDesktopAutofocus(inputRef, !isComplete && (mode !== 'daily' || hasStarted), `${currentCountryISO}-${guesses.length}`)

  const localizedAnswerName = getCountryName(currentCountryISO, i18n.language) || answerName

  const title = mode === 'daily' ? t('borderguess.daily_title') : t('borderguess.infinite_title')
  const subtitle =
    practice
      ? `${t('mistakes.title')} · ${Math.min(practiceIndex + 1, practice.length)} / ${practice.length}`
      : mode === 'daily'
      ? t('borderguess.daily_subtitle')
      : t('borderguess.infinite_subtitle')
  const trimmedInputValue = inputValue.trim()
  const shouldShowSuggestions =
    !isComplete &&
    filteredCountrySuggestions.length > 0 &&
    !filteredCountrySuggestions.some((countryName) => countryName === trimmedInputValue)

  const attemptsLabel = `${guesses.length} ${guesses.length === 1 ? t('units.attempt_one') : t('units.attempt_other')}`
  const mapAssistStatText = `${attemptsLabel} · 🗺️ ${t('map_assist.stat')} — ${elapsedTime != null ? formatTime(elapsedTime) : '—'}`

  const pickSuggestion = useSubmitOnPick(inputValue, setInputValue, handleSubmit)

  const onKeyDown = (event) => {
    if (event.key === 'Enter') {
      handleSubmit()
    }
  }

  const displayCountry = currentCountry ? getFocusCountry(currentCountry) : null

  if (practice && (practiceDone || !practice.length)) {
    return (
      <div className="border-guess-page">
        <NavBar />
        <main className="border-guess-main">
          <section className="border-guess-panel border-guess-practice-done">
            <h1>{t('mistakes.done')}</h1>
            <div className="border-guess-actions">
              <button className="border-guess-secondary" onClick={goHome}>{t('buttons.return_home')}</button>
              <button className="border-guess-primary border-guess-action-button" onClick={() => navigate('/mistakes', { replace: true })}>
                {t('mistakes.back')}
              </button>
            </div>
          </section>
        </main>
      </div>
    )
  }

  if (elsewhere.checking || elsewhere.game) {
    return (
      <DailyPlayedElsewhere title={title} game={elsewhere.game}>
        {elsewhere.game && currentCountry && (
          <section className="daily-form">
            <h2 className="daily-form__title">{t('borderguess.answer_was')} {localizedAnswerName}</h2>
            <BorderGuessReveal country={currentCountry} />
          </section>
        )}
        <DailyLeaderboard gameType={GAME_TYPES.BORDER_GUESS} dailyKey={dailyKey} />
      </DailyPlayedElsewhere>
    )
  }

  return (
    <div className="border-guess-page">
      <NavBar />
      <main className="border-guess-main">
        {mode === 'daily' && (
          <ChallengeBanner
            gameType="BORDER_GUESS"
            dailyKey={dailyKey}
            result={isComplete ? { score, solved: isSolved, mapAssist: mapAssistUsed } : null}
          />
        )}
        <GameFlightTag game={GAME_TYPES.BORDER_GUESS} className="game-flight-tag--board" />
        <section className="border-guess-panel border-guess-panel--hero">
          <div>
            <p className="border-guess-eyebrow gg-kicker">{t('labels.new_game')}</p>
            <h1>{title}</h1>
            <p className="border-guess-subtitle">{subtitle}</p>
          </div>
          <div className="border-guess-stats">
            <div className="border-guess-stat">
              <span className="border-guess-stat-value">{guesses.length}</span>
              <span className="border-guess-stat-label">{t('labels.attempts')}</span>
            </div>
          </div>
        </section>

        <section className="border-guess-layout">
          <div className="border-guess-panel border-guess-panel--map">
            <div className={`border-guess-map-frame${isComplete && currentCountry ? ' border-guess-map-frame--reveal' : ''}`}>
              {isComplete && currentCountry ? (
                <BorderGuessReveal country={currentCountry} />
              ) : mode === 'daily' && !hasStarted ? (
                <div className="daily-map-placeholder">
                  {t('borderguess.start_timer_hint')}
                </div>
              ) : currentCountry ? (
                <MapContainer
                  key={currentCountry.properties.ADMIN}
                  className="border-guess-map"
                  center={[20, 0]}
                  zoom={2}
                  zoomControl={false}
                  attributionControl={false}
                  dragging={false}
                  doubleClickZoom={false}
                  scrollWheelZoom={false}
                  boxZoom={false}
                  keyboard={false}
                  touchZoom={false}
                >
                  <GeoJSON data={displayCountry} style={() => getCountryStyle(currentCountry)} />
                  <FitCountryBounds country={currentCountry} />
                </MapContainer>
              ) : null}
            </div>
            {!isComplete && (
              <p className="border-guess-map-caption">
                {t('borderguess.map_caption')}
              </p>
            )}
          </div>

          <div className="border-guess-panel border-guess-panel--side">
            <div className="border-guess-input-wrap">
              {mode === 'daily' && !hasStarted && !isComplete && (
                <button className="daily-start-btn" onClick={startGame}>
                  {t('buttons.start_timer')}
                </button>
              )}
              <label htmlFor="border-guess-input" className="border-guess-label">
                {t('labels.your_country')}
              </label>
              <div className="border-guess-input-overlay">
                <input
                  id="border-guess-input"
                  ref={inputRef}
                  className="border-guess-input"
                  type="text"
                  placeholder={t('placeholders.country_examples')}
                  value={inputValue}
                  onChange={(event) => setInputValue(event.target.value)}
                  onKeyDown={onKeyDown}
                  disabled={isComplete || (mode === 'daily' && !hasStarted)}
                />
                {shouldShowSuggestions && (
                  <div className="border-guess-suggestions">
                    {filteredCountrySuggestions.map((countryName) => (
                      <button
                        key={countryName}
                        type="button"
                        className="border-guess-suggestion"
                        onClick={() => pickSuggestion(countryName)}
                      >
                        {countryName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <button
                className="border-guess-submit"
                onClick={handleSubmit}
                disabled={!inputValue.trim() || isComplete || (mode === 'daily' && !hasStarted)}
              >
                {t('buttons.validate')}
              </button>
            </div>

            {!isComplete && (
              <MapAssistToggle checked={mapAssistOn} onChange={toggleMapAssist} used={mapAssistUsed} penalized={mode === 'daily'} />
            )}

            {showAssistMap && (
              <div className="border-guess-assist-map">
                <CountryClueMap guesses={guesses} answerName={answerName} isLost={false} />
              </div>
            )}

            <GuessHistory guesses={guesses} t={t} i18n={i18n} />

            {isComplete && !practice && (
              <ShareScoreButton
                score={score}
                gameType="BORDER_GUESS"
                difficulty={mode === 'daily' ? 'Daily' : 'Infini'}
                scoreLabel={t('share.score_attempts')}
                details={(isSolved
                  ? t('share.details_found_attempts', { count: guesses.length })
                  : t('share.details_not_found_attempts', { count: guesses.length })) + (mode === 'daily' && mapAssistUsed ? ' · 🗺️' : '')}
                challenge={mode === 'daily' ? { route: '/border-guess', dailyKey, solved: isSolved, mapAssist: mapAssistUsed } : null}
                nudge={mode === 'daily'}
              />
            )}

            <div className={`border-guess-result${isSolved ? ' border-guess-result--win' : isLost ? ' border-guess-result--lose' : ''}`}>
              {isSolved && <p>{t('borderguess.success_message')} <strong>{localizedAnswerName}</strong>.</p>}
              {isLost && (
                <p>
                  {t('borderguess.answer_was')} <strong>{localizedAnswerName}</strong>.
                  {mode === 'daily' ? ` ${t('borderguess.see_tomorrow')}` : ` ${t('borderguess.start_new_game')}`}
                </p>
              )}
            </div>

            {isComplete && mode === 'daily' && (
              <>
                {isSolved && (
                  <DailyForm
                    attempts={guesses.length}
                    elapsedTime={elapsedTime}
                    guesses={guesses.map((g) => g.value)}
                    gameType={GAME_TYPES.BORDER_GUESS}
                    dailyKey={dailyKey}
                    mapAssist={mapAssistUsed}
                    statText={mapAssistUsed ? mapAssistStatText : undefined}
                  />
                )}
                <DailyLeaderboard gameType={GAME_TYPES.BORDER_GUESS} dailyKey={dailyKey} />
              </>
            )}

            <MistakesNudge mode={GAME_TYPES.BORDER_GUESS} count={mistakesAdded} />

            <div className="border-guess-actions">
              <button className="border-guess-secondary" onClick={goHome}>
                {t('buttons.return_home')}
              </button>
              {!isComplete && (mode !== 'daily' || hasStarted) && (
                <button className="border-guess-secondary border-guess-secondary--warning" onClick={revealCountry}>
                  {t('buttons.reveal_country')}
                </button>
              )}
              {mode === 'infinite' && (
                <button className="border-guess-primary border-guess-action-button" onClick={startNextInfiniteRound}>
                  {t('buttons.new_country')}
                </button>
              )}
            </div>
          </div>
        </section>
      </main>

      <ToastContainer enableMultiContainer containerId="topRightToast" position="top-right" autoClose={1800} theme="dark" hideProgressBar />
    </div>
  )
}
