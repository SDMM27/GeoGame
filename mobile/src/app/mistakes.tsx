// "Mes erreurs": the countries missed in solo games, per mode, kept on this device (@shared/utils/mistakes), and the
// practice game that replays them, in every mode.
import { router } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Image, ScrollView, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { useMistakes } from '@shared/hooks/useMistakes'
import { GAME_TYPES } from '@shared/utils/gameTypes'
import { getCountryName } from '@shared/utils/getCountryName'
import { CLEAR_AFTER, MISTAKE_MODES, REPLAY_MODES } from '@shared/utils/mistakes'
import { isoOf, lastMissLabel, modeTitleKey, toneOf } from '@shared/utils/mistakesView'

import { ScreenHeader } from '@/components/ScreenHeader'
import { Button, Text, Touchable } from '@/components/ui'
import { getFlag } from '@/flags'
import { makeStyles, radius, space, useColors } from '@/theme'

type Entry = { country: string; misses: number; lastMissAt: number; cleared: number }

const REPLAY_PATHS: Record<string, '/game/placement' | '/game/flags' | '/game/missing-flag' | '/game/capitals' | '/game/border-guess' | '/game/survival'> = {
  [GAME_TYPES.PLACEMENT]: '/game/placement',
  [GAME_TYPES.HARDCORE]: '/game/placement',
  [GAME_TYPES.FLAGS]: '/game/flags',
  [GAME_TYPES.MISSING_FLAG]: '/game/missing-flag',
  [GAME_TYPES.CAPITALS]: '/game/capitals',
  [GAME_TYPES.BORDER_GUESS]: '/game/border-guess',
  [GAME_TYPES.SURVIVAL]: '/game/survival',
}

function CountryCard({ entry, language }: { entry: Entry; language: string }) {
  const { t } = useTranslation()
  const styles = useStyles()
  const colors = useColors()
  const iso = isoOf(entry.country) as string | null
  const name = (iso && (getCountryName(iso, language) as string)) || entry.country
  const flag = iso ? getFlag(iso) : null
  const tone = colors[toneOf(entry.misses) as 'danger' | 'warning' | 'accent']
  return (
    <View style={[styles.card, { borderBottomColor: tone }]} testID={`mistake-${entry.country}`}>
      {flag != null && (
        // The box holds the 3:2 ratio: on the web an Image keeps its file's height despite aspectRatio.
        <View style={styles.flag}>
          <Image source={flag} style={styles.flagImage} resizeMode="cover" accessible={false} alt="" />
        </View>
      )}
      <Text variant="bodyStrong" numberOfLines={2} style={{ fontSize: 14 }}>
        {name}
      </Text>
      <Text variant="caption" style={{ fontSize: 12 }}>
        {t('mistakes.misses', { count: entry.misses })} · {lastMissLabel(entry.lastMissAt, language) as string}
      </Text>
      <View
        style={styles.bar}
        accessibilityRole="progressbar"
        accessibilityLabel={t('mistakes.mastery', { cleared: entry.cleared, total: CLEAR_AFTER })}>
        <View style={[styles.barFill, { width: `${(entry.cleared / CLEAR_AFTER) * 100}%` }]} />
      </View>
    </View>
  )
}

export default function MistakesScreen() {
  const styles = useStyles()
  const colors = useColors()
  const { t, i18n } = useTranslation()
  const insets = useSafeAreaInsets()
  const { counts, total, mistakes } = useMistakes() as {
    counts: Record<string, number>
    total: number
    mistakes: (mode: string) => Entry[]
  }
  const [chosen, setChosen] = useState<string | null>(null)
  const modes = MISTAKE_MODES as string[]
  const mode = chosen ?? modes.find((candidate) => counts[candidate] > 0) ?? modes[0]
  const list = mistakes(mode)
  const canReplay = (REPLAY_MODES as string[]).includes(mode) && list.length > 0

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + space.lg, paddingHorizontal: space.lg, paddingBottom: space.xxl * 3, gap: space.lg }}>
        <ScreenHeader title={t('mistakes.title')} />
        <Text variant="caption">{t('mistakes.device')}</Text>

        <View style={styles.hero}>
          <View style={styles.ring}>
            <Text variant="number" color={colors.accent}>
              {total}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{t('mistakes.total', { count: total })}</Text>
            <Text variant="caption">{t('mistakes.hint')}</Text>
          </View>
        </View>

        <View style={styles.modes}>
          {modes.map((candidate) => (
            <Touchable
              key={candidate}
              testID={`mode-${candidate}`}
              accessibilityRole="button"
              accessibilityState={{ selected: candidate === mode }}
              onPress={() => setChosen(candidate)}
              style={[styles.mode, candidate === mode && { borderColor: colors.accent }]}>
              <Text variant="bodyStrong">{counts[candidate]}</Text>
              <Text variant="caption" numberOfLines={1} style={{ fontSize: 12 }}>
                {t(modeTitleKey(candidate))}
              </Text>
            </Touchable>
          ))}
        </View>

        {list.length > 0 ? (
          <View style={styles.grid}>
            {list.map((entry) => (
              <CountryCard key={entry.country} entry={entry} language={i18n.language} />
            ))}
          </View>
        ) : (
          <Text variant="caption" style={{ textAlign: 'center', paddingVertical: space.xl }}>
            {t(total === 0 ? 'mistakes.empty_all' : 'mistakes.empty_mode')}
          </Text>
        )}

        {list.length > 0 && !canReplay && (
          <Text variant="caption" style={{ textAlign: 'center' }}>
            {t('mistakes.soon')}
          </Text>
        )}
      </ScrollView>

      {canReplay && (
        <View style={[styles.sticky, { paddingBottom: insets.bottom + space.md }]}>
          <Button
            label={t('mistakes.replay', { count: list.length })}
            onPress={() => router.push({ pathname: REPLAY_PATHS[mode], params: { practice: '1', gameType: mode } })}
          />
        </View>
      )}
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.lg,
    padding: space.lg,
    backgroundColor: colors.board,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ring: {
    width: 64,
    height: 64,
    borderRadius: radius.pill,
    borderWidth: 5,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modes: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  // Two even columns (as on the website at phone width): no flexGrow, so a lone last tile keeps its size.
  mode: {
    width: '48%',
    minHeight: 44,
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  card: {
    width: '48%',
    gap: 4,
    padding: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderBottomWidth: 3,
    backgroundColor: colors.surface,
  },
  flag: { width: '100%', aspectRatio: 3 / 2, borderRadius: radius.sm, overflow: 'hidden' },
  flagImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  bar: { height: 4, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: '100%', backgroundColor: colors.success },
  sticky: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.lg,
    paddingTop: space.md,
    backgroundColor: colors.bg,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
}))
