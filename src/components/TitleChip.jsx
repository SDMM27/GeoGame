import React from 'react'
import { useTranslation } from 'react-i18next'
import { titleLabel } from '../utils/titles'
import './TitleChip.css'

// The chip of a player title (see utils/titles.js), drawn right after a name. `size`: 'sm' in the leaderboard rows,
// 'md' in the profile header. It never shrinks: the name next to it is what truncates.
export default function TitleChip({ title, size = 'sm' }) {
  const { t } = useTranslation()
  if (!title) return null
  const label = titleLabel(t, title)
  return (
    <span
      className={`title-chip title-chip--${size}`}
      role="img"
      aria-label={t('decorations.title_chip', { title: label })}
      style={{ '--chip-from': title.from, '--chip-to': title.to, '--chip-disc': title.discColor }}
    >
      <i aria-hidden="true">{title.symbol}</i>
      {label}
    </span>
  )
}
