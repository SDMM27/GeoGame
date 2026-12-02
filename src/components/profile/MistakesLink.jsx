// Entry to "Mes erreurs" from your own profile, with the number of countries to review on this device.
import React from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMistakes } from '../../hooks/useMistakes'

// `hideWhenEmpty`: signed-out players only see it once they have something to review.
export default function MistakesLink({ hideWhenEmpty = false }) {
  const { t } = useTranslation()
  const { total } = useMistakes()
  if (hideWhenEmpty && total === 0) return null
  return (
    <Link to="/mistakes" className="friends-btn">
      {t('mistakes.title')} · {total}
    </Link>
  )
}
