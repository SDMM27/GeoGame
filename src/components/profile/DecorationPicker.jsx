// Own profile: a dialog to pick the avatar frame, the username color, the flag and the title (see utils/decorations.js).
import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useDecoration } from '../../hooks/useDecoration'
import { useXp } from '../../hooks/useXp'
import { useDialogFocus } from '../../hooks/useDialogFocus'
import { DEFAULT_DECORATION, FRAMES, NAME_COLORS, avatarFlagName, decorationStyle, isUnlocked, previewAvatarFlag, saveAvatarFlag, saveDecoration, saveTitle } from '../../utils/decorations'
import { TITLES, heldTitles, readEarnedTitles, readTitles, titleUnlockLabel } from '../../utils/titles'
import { HISTORICAL_FLAGS } from '../../data/historicalFlags'
import { FLAG_POOL } from '../../utils/flagCollectionData'
import { readFlags } from '../../utils/flagCollection'
import { readHistoricalFlags } from '../../utils/historicalFlagCollection'
import { fetchPublicData, onPublicDataPatched } from '../../utils/publicProfile'
import { isTestMode } from '../../utils/testMode'
import FlagTile from '../FlagTile'
import TitleChip from '../TitleChip'
import { Avatar } from './ProfileBody'
import './DecorationPicker.css'

// What a locked item says: the level that unlocks it, or that it is reserved (unlocked by a title).
const lockedLabel = (t, item) =>
  item.unlock?.kind === 'titles' ? t('decorations.pantheon_only') : item.unlock?.kind === 'title' ? t('decorations.alpha_only') : t('decorations.locked', { level: item.unlock?.level })

function Option({ selected, item, progress, onPick, children, label }) {
  const { t } = useTranslation()
  const locked = !isUnlocked(item, progress)
  return (
    <button type="button" className="decoration-option" aria-pressed={selected} disabled={locked} onClick={onPick}>
      {children}
      <span>{label}</span>
      {locked && <small>{lockedLabel(t, item)}</small>}
    </button>
  )
}

const SEARCH_FROM = 12

function FlagOption({ iso, name, selected, onPick }) {
  return (
    <button type="button" className="decoration-option decoration-flag-option" aria-pressed={selected} onClick={onPick} title={name}>
      <FlagTile iso={iso} blur={4} className="decoration-flag-thumb" />
      <span>{name}</span>
    </button>
  )
}

function PickerDialog({ account, onClose }) {
  const { t, i18n } = useTranslation()
  const language = i18n?.language
  const titleId = useId()
  const dialogRef = useRef(null)
  useDialogFocus(dialogRef)
  const saved = useDecoration(account.uid)
  const level = useXp(account.uid)?.level ?? 1
  const [choice, setChoice] = useState(null)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const [unlocked, setUnlocked] = useState(null)
  const [publicData, setPublicData] = useState(null)
  // The titles the admin granted to this account (users/{uid}.titles, read-only for the client): they unlock items
  const titles = useMemo(() => readTitles(publicData), [publicData])
  // Every title the account holds (granted, level, league, achievements: utils/titles.js)
  const held = useMemo(() => heldTitles(publicData), [publicData])
  const earned = useMemo(() => readEarnedTitles(publicData), [publicData])
  const progress = { level, titles, earned }
  // The preview's test mode lists every flag; the ones not really unlocked are only tried on locally
  const testMode = isTestMode()
  const [query, setQuery] = useState('')
  const current = choice ?? saved ?? DEFAULT_DECORATION

  useEffect(() => {
    const onKey = (event) => event.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // The flags of the player's collection (the same source as the profile's collection section).
  useEffect(() => {
    let cancelled = false
    const load = () => fetchPublicData(account.uid).then((data) => {
      if (cancelled) return
      setPublicData(data)
      setUnlocked([...readFlags(data, FLAG_POOL).unlocked, ...readHistoricalFlags(data).unlocked])
    })
    load()
    const stop = onPublicDataPatched((uid) => uid === account.uid && load())
    return () => {
      cancelled = true
      stop()
    }
  }, [account.uid])

  const flags = useMemo(() => {
    const collator = (a, b) => a.name.localeCompare(b.name, language)
    const isos = testMode && unlocked ? [...FLAG_POOL.map((flag) => flag.iso), ...HISTORICAL_FLAGS.map((flag) => flag.id)] : unlocked ?? []
    return isos.map((iso) => ({ iso, name: avatarFlagName(iso, language) })).sort(collator)
  }, [unlocked, language, testMode])
  const needle = query.trim().toLowerCase()
  const shownFlags = needle ? flags.filter((flag) => flag.name.toLowerCase().includes(needle)) : flags

  // Shows the new choice at once; goes back to the previous one if the save fails.
  const pick = async (patch) => {
    const previous = current
    const next = { ...current, ...patch }
    setChoice(next)
    setFailed(false)
    setSaving(true)
    try {
      await saveDecoration(account.uid, next, progress)
    } catch (error) {
      console.warn('[decorations]', error?.code, error)
      setChoice(previous)
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  // Wears a flag (or none), keeping the frame and the color; goes back to the previous choice if the save fails.
  const pickFlag = async (iso) => {
    const previous = current
    setChoice({ ...current, flag: iso })
    setFailed(false)
    setSaving(true)
    try {
      if (testMode && iso !== null && !(unlocked ?? []).includes(iso)) {
        // Test mode, a flag not in the collection: shown on this device only (firestore.rules would refuse it)
        previewAvatarFlag(account.uid, iso, publicData, unlocked ?? [])
        return
      }
      await saveAvatarFlag(account.uid, iso, unlocked ?? [])
    } catch (error) {
      console.warn('[decorations]', error?.code, error)
      setChoice(previous)
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  // Wears a title (or none), keeping the rest; goes back to the previous choice if the save fails.
  const pickTitle = async (id) => {
    const previous = current
    setChoice({ ...current, title: id })
    setFailed(false)
    setSaving(true)
    try {
      await saveTitle(account.uid, id, held)
    } catch (error) {
      console.warn('[decorations]', error?.code, error)
      setChoice(previous)
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  const { nameColor, title: wornTitle } = decorationStyle(current)

  return createPortal(
    <div className="profile-detail-backdrop" onClick={onClose}>
      <div className="profile-detail decoration-picker" ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(event) => event.stopPropagation()}>
        <div className="profile-detail-header">
          <strong id={titleId}>{t('decorations.title')}</strong>
          <button type="button" className="profile-detail-close" onClick={onClose} aria-label={t('decorations.close')}>
            ✕
          </button>
        </div>
        <p className="decoration-hint">{t('decorations.hint')}</p>
        <div className="decoration-preview" aria-label={t('decorations.preview')}>
          <Avatar username={account.username} size={56} decoration={current} />
          <strong style={{ color: nameColor ?? undefined }}>{account.username}</strong>
          <TitleChip title={wornTitle} />
        </div>
        <h3 className="decoration-section">{t('decorations.frames')}</h3>
        <div className="decoration-options">
          {FRAMES.map((frame) => (
            <Option key={frame.id} item={frame} progress={progress} selected={current.frame === frame.id} onPick={() => pick({ frame: frame.id })} label={t(`decorations.frame.${frame.id}`)}>
              <Avatar username={account.username} size={40} decoration={{ frame: frame.id, color: 'default' }} />
            </Option>
          ))}
        </div>
        <h3 className="decoration-section">{t('decorations.colors')}</h3>
        <div className="decoration-options">
          {NAME_COLORS.map((color) => (
            <Option key={color.id} item={color} progress={progress} selected={current.color === color.id} onPick={() => pick({ color: color.id })} label={t(`decorations.color.${color.id}`)}>
              <span className="decoration-swatch" style={{ background: color.value ?? 'var(--sd-muted)' }} />
            </Option>
          ))}
        </div>
        <h3 className="decoration-section">{t('decorations.title_section')}</h3>
        <div className="decoration-options">
          <button type="button" className="decoration-option" aria-pressed={!current.title} onClick={() => pickTitle(null)}>
            <span className="decoration-title-none" aria-hidden="true" />
            <span>{t('decorations.title_none')}</span>
          </button>
          {TITLES.map((title) => {
            const owned = held.includes(title.id)
            return (
              <button key={title.id} type="button" className="decoration-option" aria-pressed={current.title === title.id} disabled={!owned} onClick={() => pickTitle(title.id)}>
                <TitleChip title={title} size="md" />
                <small>{owned ? t(`decorations.title_rarity.${title.rarity}`) : titleUnlockLabel(t, title)}</small>
              </button>
            )
          })}
        </div>
        <h3 className="decoration-section">{t('decorations.flag_section')}</h3>
        <p className="decoration-flag-hint">{t('decorations.flag_hint')}</p>
        {unlocked && flags.length === 0 ? (
          <p className="decoration-flag-hint">{t('decorations.flag_empty')}</p>
        ) : (
          unlocked && (
            <>
              {flags.length > SEARCH_FROM && (
                <input
                  type="search"
                  className="decoration-flag-search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t('decorations.flag_search')}
                  aria-label={t('decorations.flag_search')}
                />
              )}
              <div className="decoration-options decoration-flag-grid">
                <button type="button" className="decoration-option decoration-flag-option" aria-pressed={!current.flag} onClick={() => pickFlag(null)}>
                  <span className="decoration-flag-thumb decoration-flag-thumb--none" aria-hidden="true" />
                  <span>{t('decorations.flag_none')}</span>
                </button>
                {shownFlags.map(({ iso, name }) => (
                  <FlagOption key={iso} iso={iso} name={name} selected={current.flag === iso} onPick={() => pickFlag(iso)} />
                ))}
              </div>
            </>
          )
        )}
        <p className="decoration-status" role="status">
          {failed ? t('decorations.error') : saving ? t('decorations.saving') : ''}
        </p>
      </div>
    </div>,
    document.body
  )
}

export default function DecorationPicker({ account }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="decoration-open" onClick={() => setOpen(true)}>
        {t('decorations.open')}
      </button>
      {open && <PickerDialog account={account} onClose={() => setOpen(false)} />}
    </>
  )
}
