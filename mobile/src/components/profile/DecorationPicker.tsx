// Own profile: a button opening a sheet where the player picks the frame around their avatar, the color of their
// name (catalog in @shared/utils/decorations), the title next to it (the ones the admin granted) and the flag of their
// collection worn as their picture. A tap saves at once; the choice shows right away and is reverted if the
// write fails.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, ScrollView, TextInput, View } from 'react-native'

import { useDecoration } from '@shared/hooks/useDecoration'
import { useXp } from '@shared/hooks/useXp'
import { avatarFlagName, DEFAULT_DECORATION, decorationStyle, FRAMES, isUnlocked, NAME_COLORS, previewAvatarFlag, saveAvatarFlag, saveDecoration, saveTitle } from '@shared/utils/decorations'
import { TITLES, heldTitles, readEarnedTitles, readTitles, titleUnlockLabel } from '@shared/utils/titles'
import { HISTORICAL_FLAGS } from '@shared/data/historicalFlags'
import { readFlags } from '@shared/utils/flagCollection'
import { FLAG_POOL } from '@shared/utils/flagCollectionData'
import { readHistoricalFlags } from '@shared/utils/historicalFlagCollection'
import { fetchPublicData, onPublicDataPatched } from '@shared/utils/publicProfile'

import { Kicker, ScreenTitle } from '@/components/flight'
import { ModalBackdrop } from '@/components/ModalBackdrop'
import { TitleChip } from '@/components/TitleChip'
import { Button, Text, Touchable } from '@/components/ui'
import { useTestMode } from '@/testMode'
import { makeStyles, radius, space, useColors } from '@/theme'
import { Avatar, FlagDisc, type Decoration } from './ProfileSections'

type Item = { id: string; unlock?: { kind: string; level?: number; title?: string } }

// Flags listed before "show all" (up to ~240 flags: the grid stays light), and from how many a search box shows up
const FLAGS_SHOWN = 36
const SEARCH_FROM = 12

// The flags of the player's collection (and the raw `flags` of their document), loaded once and again after a patch.
function useCollectionFlags(uid: string) {
  const [state, setState] = useState<{ unlocked: string[]; raw: Record<string, unknown> | null }>({ unlocked: [], raw: null })
  useEffect(() => {
    let cancelled = false
    const load = () =>
      fetchPublicData(uid)
        .then((data: { flags?: Record<string, unknown> } | null) => {
          if (!cancelled) setState({ unlocked: [...readFlags(data, FLAG_POOL).unlocked, ...readHistoricalFlags(data).unlocked], raw: data })
        })
        .catch((error: unknown) => console.warn('[decoration]', error))
    load()
    const stop = onPublicDataPatched((patched: string) => patched === uid && load())
    return () => {
      cancelled = true
      stop()
    }
  }, [uid])
  return state
}

// The flags to list, sorted by name in `lang`: the collection's, or in test mode every flag; empty until loaded (outside test mode).
function useListedFlags(unlocked: string[], testMode: boolean, lang: string): string[] {
  return useMemo(() => {
    const name = (iso: string) => avatarFlagName(iso, lang)
    const isos = testMode ? [...FLAG_POOL.map((flag: { iso: string }) => flag.iso), ...HISTORICAL_FLAGS.map((flag: { id: string }) => flag.id)] : unlocked
    return [...isos].sort((a, b) => name(a).localeCompare(name(b), lang))
  }, [unlocked, testMode, lang])
}

// Lower case without accents, so "ecosse" finds "Écosse"
const fold = (text: string) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function DecorationPicker({ uid, username }: { uid: string; username: string }) {
  const { t, i18n } = useTranslation()
  const styles = useStyles()
  const colors = useColors()
  const testMode = useTestMode()
  const { unlocked, raw } = useCollectionFlags(uid)
  // The titles the admin granted to this account (users/{uid}.titles, read-only for the client)
  const titles: string[] = useMemo(() => readTitles(raw), [raw])
  // Every title the account holds (granted, level, league, achievements: @shared/utils/titles)
  const held: string[] = useMemo(() => heldTitles(raw), [raw])
  const flags = useListedFlags(unlocked, testMode, i18n.language)
  const [search, setSearch] = useState('')
  const [showAll, setShowAll] = useState(false)
  const level: number = useXp(uid)?.level ?? 1
  const saved: Decoration = useDecoration(uid) ?? DEFAULT_DECORATION
  const [open, setOpen] = useState(false)
  // The choice being saved, shown instead of the saved one meanwhile
  const [pending, setPending] = useState<Decoration | null>(null)
  const [failed, setFailed] = useState(false)
  // Three even columns: the tile width comes from the measured list width, so tiles line up whatever their label
  const [gridWidth, setGridWidth] = useState(0)
  const tile = gridWidth ? { width: Math.floor((gridWidth - 2 * space.sm) / 3) } : null
  const current = pending ?? saved
  const { nameColor, title: wornTitle } = decorationStyle(current)
  const earned: string[] = useMemo(() => readEarnedTitles(raw), [raw])
  const progress = { level, titles, earned }

  const choose = async (change: Partial<Decoration>) => {
    const next = { ...current, ...change }
    setPending(next)
    setFailed(false)
    try {
      await saveDecoration(uid, next, progress)
    } catch (error) {
      console.warn('[decoration]', error)
      setFailed(true)
    } finally {
      setPending(null)
    }
  }

  const chooseTitle = async (id: string | null) => {
    setPending({ ...current, title: id })
    setFailed(false)
    try {
      await saveTitle(uid, id, held)
    } catch (error) {
      console.warn('[decoration]', error)
      setFailed(true)
    } finally {
      setPending(null)
    }
  }

  const chooseFlag = async (iso: string | null) => {
    setPending({ ...current, flag: iso })
    setFailed(false)
    try {
      if (testMode && iso !== null && !unlocked.includes(iso)) {
        // Test mode, a flag not in the collection: shown on this device only (firestore.rules would refuse it)
        previewAvatarFlag(uid, iso, raw, unlocked)
        return
      }
      await saveAvatarFlag(uid, iso, unlocked)
    } catch (error) {
      console.warn('[decoration]', error)
      setFailed(true)
    } finally {
      setPending(null)
    }
  }

  const countryName = (iso: string) => avatarFlagName(iso, i18n.language)
  const query = fold(search.trim())
  const matching = query ? flags.filter((iso) => fold(countryName(iso)).includes(query)) : flags
  const listed = showAll || query ? matching : matching.slice(0, FLAGS_SHOWN)

  const lockedLabel = (item: Item) =>
    isUnlocked(item, progress) ? null : item.unlock?.kind === 'titles' ? t('decorations.pantheon_only') : item.unlock?.kind === 'title' ? t('decorations.alpha_only') : t('decorations.locked', { level: item.unlock?.level })

  return (
    <>
      <Button
        label={t('decorations.open')}
        variant="secondary"
        onPress={() => setOpen(true)}
        icon={<MaterialCommunityIcons name="palette-outline" size={20} color={colors.text} />}
      />
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <ModalBackdrop style={styles.backdrop} onClose={() => setOpen(false)} label={t('decorations.close')}>
          <View style={styles.sheet}>
            <ScreenTitle size={20}>{t('decorations.title')}</ScreenTitle>
            <Text variant="caption">{t('decorations.hint')}</Text>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ gap: space.lg }}
              onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
              <View style={styles.preview} accessibilityLabel={t('decorations.preview')}>
                <Avatar username={username} size={56} decoration={current} />
                <Text variant="title" numberOfLines={1} color={nameColor ?? undefined} style={{ flexShrink: 1 }}>
                  {username}
                </Text>
                <TitleChip title={wornTitle} />
              </View>

              <View style={{ gap: space.sm }}>
                <Kicker>{t('decorations.frames')}</Kicker>
                <View style={styles.options}>
                  {(FRAMES as Item[]).map((item) => {
                    const selected = current.frame === item.id
                    const locked = lockedLabel(item)
                    return (
                      <Touchable
                        key={item.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled: !!locked }}
                        disabled={!!locked}
                        onPress={() => choose({ frame: item.id })}
                        style={[styles.option, tile, selected && styles.optionSelected, !!locked && { opacity: 0.45 }]}>
                        <Avatar username={username} size={36} decoration={{ frame: item.id, color: DEFAULT_DECORATION.color }} />
                        <Text variant="caption" numberOfLines={2} style={styles.name} color={selected ? colors.text : colors.textMuted}>
                          {t(`decorations.frame.${item.id}`)}
                        </Text>
                        {locked && (
                          <Text variant="caption" numberOfLines={1} style={{ fontSize: 11 }}>
                            {locked}
                          </Text>
                        )}
                      </Touchable>
                    )
                  })}
                </View>
              </View>

              <View style={{ gap: space.sm }}>
                <Kicker>{t('decorations.colors')}</Kicker>
                <View style={styles.options}>
                  {(NAME_COLORS as (Item & { value: string | null })[]).map((item) => {
                    const selected = current.color === item.id
                    const locked = lockedLabel(item)
                    return (
                      <Touchable
                        key={item.id}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled: !!locked }}
                        disabled={!!locked}
                        onPress={() => choose({ color: item.id })}
                        style={[styles.option, tile, selected && styles.optionSelected, !!locked && { opacity: 0.45 }]}>
                        <View style={[styles.swatch, { backgroundColor: item.value ?? colors.textMuted }]} />
                        <Text variant="caption" numberOfLines={2} style={styles.name} color={selected ? colors.text : colors.textMuted}>
                          {t(`decorations.color.${item.id}`)}
                        </Text>
                        {locked && (
                          <Text variant="caption" numberOfLines={1} style={{ fontSize: 11 }}>
                            {locked}
                          </Text>
                        )}
                      </Touchable>
                    )
                  })}
                </View>
              </View>

              <View style={{ gap: space.sm }}>
                <Kicker>{t('decorations.title_section')}</Kicker>
                <View style={styles.options}>
                  <Touchable
                    testID="title-none"
                    accessibilityRole="radio"
                    accessibilityState={{ selected: !current.title }}
                    onPress={() => chooseTitle(null)}
                    style={[styles.option, tile, !current.title && styles.optionSelected]}>
                    <View style={styles.noTitle} />
                    <Text variant="caption" numberOfLines={2} style={styles.name} color={!current.title ? colors.text : colors.textMuted}>
                      {t('decorations.title_none')}
                    </Text>
                  </Touchable>
                  {TITLES.map((title: { id: string; rarity: string }) => {
                    const selected = current.title === title.id
                    const granted = held.includes(title.id)
                    return (
                      <Touchable
                        key={title.id}
                        testID={`title-option-${title.id}`}
                        accessibilityRole="radio"
                        accessibilityState={{ selected, disabled: !granted }}
                        disabled={!granted}
                        onPress={() => chooseTitle(title.id)}
                        style={[styles.option, tile, selected && styles.optionSelected, !granted && { opacity: 0.45 }]}>
                        <TitleChip title={title as never} size="md" />
                        <Text variant="caption" numberOfLines={2} style={[styles.name, { fontSize: 11 }]}>
                          {granted ? t(`decorations.title_rarity.${title.rarity}`) : titleUnlockLabel(t, title)}
                        </Text>
                      </Touchable>
                    )
                  })}
                </View>
              </View>

              <View style={{ gap: space.sm }}>
                <Kicker>{t('decorations.flag_section')}</Kicker>
                <Text variant="caption">{t('decorations.flag_hint')}</Text>
                {flags.length === 0 ? (
                  <Text variant="caption">{t('decorations.flag_empty')}</Text>
                ) : (
                  <>
                    {flags.length > SEARCH_FROM && (
                      <TextInput
                        value={search}
                        onChangeText={setSearch}
                        placeholder={t('decorations.flag_search')}
                        placeholderTextColor={colors.textMuted}
                        autoCapitalize="none"
                        autoCorrect={false}
                        style={styles.search}
                      />
                    )}
                    <View style={styles.options}>
                      <Touchable
                        testID="flag-none"
                        accessibilityRole="radio"
                        accessibilityState={{ selected: !current.flag }}
                        onPress={() => chooseFlag(null)}
                        style={[styles.option, tile, !current.flag && styles.optionSelected]}>
                        <Avatar username={username} size={36} flag={null} />
                        <Text variant="caption" numberOfLines={2} style={styles.name} color={!current.flag ? colors.text : colors.textMuted}>
                          {t('decorations.flag_none')}
                        </Text>
                      </Touchable>
                      {listed.map((iso) => {
                        const selected = current.flag === iso
                        return (
                          <Touchable
                            key={iso}
                            testID={`flag-option-${iso}`}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            accessibilityLabel={t('decorations.flag_alt', { country: countryName(iso) })}
                            onPress={() => chooseFlag(iso)}
                            style={[styles.option, tile, selected && styles.optionSelected]}>
                            <FlagDisc iso={iso} size={36} />
                            <Text variant="caption" numberOfLines={2} style={styles.name} color={selected ? colors.text : colors.textMuted}>
                              {countryName(iso)}
                            </Text>
                          </Touchable>
                        )
                      })}
                    </View>
                    {!query && matching.length > FLAGS_SHOWN && (
                      <Touchable accessibilityRole="button" onPress={() => setShowAll(!showAll)}>
                        <Text variant="caption" color={colors.highlight}>
                          {t(showAll ? 'collection.show_less' : 'collection.show_all')}
                        </Text>
                      </Touchable>
                    )}
                  </>
                )}
              </View>
            </ScrollView>
            {pending && <Text variant="caption">{t('decorations.saving')}</Text>}
            {failed && (
              <Text variant="caption" color={colors.danger}>
                {t('decorations.error')}
              </Text>
            )}
            <Button label={t('decorations.close')} variant="secondary" onPress={() => setOpen(false)} />
          </View>
        </ModalBackdrop>
      </Modal>
    </>
  )
}

const useStyles = makeStyles((colors) => ({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, backgroundColor: colors.scrim },
  sheet: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    gap: space.sm,
    padding: space.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.board,
    borderWidth: 1,
    borderColor: colors.border,
  },
  preview: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, backgroundColor: colors.bg },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  option: {
    minHeight: 92,
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.xs,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  name: { textAlign: 'center' },
  optionSelected: { borderColor: colors.accent, backgroundColor: `${colors.accent}1F` },
  search: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
    color: colors.text,
  },
  noTitle: { width: 44, height: 18, marginVertical: 5, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  swatch: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, borderColor: colors.border },
}))
