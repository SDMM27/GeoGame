// Home page: a single line when the mistakes notebook (this device) holds enough countries to be worth a review.
import React from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useMistakes } from '../../hooks/useMistakes'
import { MISTAKE_MODES } from '../../utils/mistakes'
import { REVIEW_CARD_MIN, modeTitleKey, topMistakeMode } from '../../utils/mistakesView'
import './ReviewCard.css'

export default function ReviewCard() {
  const { t } = useTranslation()
  const { counts, total } = useMistakes()
  if (total < REVIEW_CARD_MIN) return null
  const top = topMistakeMode(counts, MISTAKE_MODES)
  return (
    <section className="review-home-card" aria-label={t('mistakes.title')}>
      {/* .home-icon comes from HomePage.css, the only page that shows this card */}
      <span className="home-icon" aria-hidden="true">🔁</span>
      <div className="review-home-text">
        <strong>{t('mistakes.total', { count: total })}</strong>
        <small>{t('mistakes.top_mode', { count: top.count, mode: t(modeTitleKey(top.mode)) })}</small>
      </div>
      <Link to="/mistakes" className="review-home-btn">{t('mistakes.revise')}</Link>
    </section>
  )
}
