// src/pages/GamePage.jsx
import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import useGameState from '../hooks/useGameState'
import useAscensionState from '../hooks/useAscensionState'
import { GAME_TYPES } from '../utils/gameTypes'
import { practiceCountries } from '../utils/mistakes'
import countries from '../data/countriesWithDifficulty_FR.json'
import PlacementGameLayout from './game/PlacementGameLayout'
import MultiplayerPlacementGame from './game/MultiplayerPlacementGame'
import 'leaflet/dist/leaflet.css'
import 'react-toastify/dist/ReactToastify.css'
import './GamePage.css'

export { MultiplayerPlacementGame }

function StandardPlacementGame({ difficulty, isTraining, continent, gameType }) {
  const state = useGameState(difficulty, isTraining, null, null, null, continent, gameType)
  return (
    <PlacementGameLayout
      difficulty={difficulty ?? continent}
      isTraining={isTraining}
      isAscension={false}
      presetName={null}
      state={state}
      continent={continent}
      gameType={gameType}
    />
  )
}

// "Rejouer mes erreurs": the countries of the notebook (Trouve le Pays or Hardcore), in a game that is not rated and
// does not count in the history.
function PracticePlacementGame({ gameType }) {
  const navigate = useNavigate()
  const [list] = useState(() => practiceCountries(gameType, countries.features).map((feature) => feature.properties.ADMIN))
  useEffect(() => {
    if (!list.length) navigate('/mistakes', { replace: true })
  }, [list, navigate])
  return list.length ? <PracticePlacementGameBody list={list} gameType={gameType} /> : null
}

function PracticePlacementGameBody({ list, gameType }) {
  const state = useGameState(null, true, list, null, null, null, gameType, true)
  return <PlacementGameLayout difficulty={null} isTraining isAscension={false} presetName={null} state={state} gameType={gameType} practice />
}

function AscensionPlacementGame({ phases, isTraining, presetName, gameType = GAME_TYPES.PLACEMENT }) {
  const state = useAscensionState(gameType, phases, isTraining, true)
  return (
    <PlacementGameLayout
      difficulty={null}
      isTraining={isTraining}
      isAscension
      presetName={presetName}
      state={state}
      gameType={gameType}
    />
  )
}

export default function GamePage() {
  const location = useLocation()
  const params = new URLSearchParams(location.search)
  const { difficulty = params.get('difficulty'), isTraining, isAscension, phases, presetName, continent, gameType = params.get('gameType') ?? GAME_TYPES.PLACEMENT, practice } = location.state || {}

  if (practice) return <PracticePlacementGame gameType={gameType === GAME_TYPES.HARDCORE ? GAME_TYPES.HARDCORE : GAME_TYPES.PLACEMENT} />

  if (isAscension) {
    return (
      <AscensionPlacementGame
        phases={phases}
        isTraining={isTraining}
        presetName={presetName ?? null}
        gameType={gameType}
      />
    )
  }

  return <StandardPlacementGame difficulty={difficulty} isTraining={isTraining} continent={continent} gameType={gameType} />
}
