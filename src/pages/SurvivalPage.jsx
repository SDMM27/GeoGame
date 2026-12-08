// Solo survival run, launched from the home page with { modes, lives, timer, ramp }, or the practice run of the
// mistakes notebook with { practice: true } ("Rejouer mes erreurs").
import React, { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import NavBar from '../components/NavBar'
import { SURVIVAL_TIMERS, normalizeSurvivalModes, normalizeSurvivalRamp } from '../utils/survivalConfig'
import SurvivalGame from './survival/SurvivalGame'
import { GAME_TYPES } from '../utils/gameTypes'
import { getMistakes } from '../utils/mistakes'
import 'leaflet/dist/leaflet.css'
import './GamePage.css'

const newSeed = () => Math.floor(Math.random() * 2 ** 31)

function PracticeSurvival() {
  const navigate = useNavigate()
  // Taken once: the notebook changes as the run goes, the rounds don't
  const [names] = useState(() => getMistakes(GAME_TYPES.SURVIVAL).map(({ country, type }) => ({ country, type })))
  const [seed] = useState(newSeed)
  useEffect(() => {
    if (!names.length) navigate('/mistakes', { replace: true })
  }, [names, navigate])
  if (!names.length) return null
  return (
    <div className="survival-page">
      <NavBar />
      <SurvivalGame modes={[GAME_TYPES.FLAGS]} lives={Infinity} seed={seed} practice={names} onHome={() => navigate('/')} />
    </div>
  )
}

export default function SurvivalPage() {
  const { practice } = useLocation().state || {}
  return practice ? <PracticeSurvival /> : <SoloSurvival />
}

function SoloSurvival() {
  const navigate = useNavigate()
  const { modes: chosen, lives, timer = 0, ramp: chosenRamp } = useLocation().state || {}
  const modes = normalizeSurvivalModes(chosen)
  const [ramp] = useState(() => normalizeSurvivalRamp(chosenRamp))
  const [seed, setSeed] = useState(newSeed)
  const valid = modes.length > 0 && Number.isInteger(lives) && lives > 0 && SURVIVAL_TIMERS.includes(timer)

  useEffect(() => {
    if (!valid) navigate('/')
  }, [valid, navigate])

  if (!valid) return null

  return (
    <div className="survival-page">
      <NavBar />
      <SurvivalGame
        key={seed}
        modes={modes}
        lives={lives}
        timer={timer}
        ramp={ramp}
        seed={seed}
        onRestart={() => setSeed(newSeed())}
        onHome={() => navigate('/')}
      />
    </div>
  )
}
