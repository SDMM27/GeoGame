// The home globe's skin picker: a round button over the globe's corner opening a sheet of skins (catalog in
// @shared/utils/globeSkins). Same locked/unlocked option style as the profile's DecorationPicker; a tap applies at once.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import * as Haptics from 'expo-haptics'
import { Modal, Pressable, ScrollView, Switch, View } from 'react-native'

import { isSkinUnlocked, saveAccentEnabled, visibleSkins } from '@shared/utils/globeSkins'

import { useAccentEnabled, type GlobeSkin } from '@/hooks/useActiveGlobeSkin'
import { ScreenTitle } from '@/components/flight'
import { ModalBackdrop } from '@/components/ModalBackdrop'
import { Button, Text, Touchable } from '@/components/ui'
import { isTestMode, setTestMode, testModeAvailable } from '@/testMode'
import { makeStyles, radius, space, useColors } from '@/theme'

import { resolveGlobeSwatch } from './globePalette'

type Skin = Pick<GlobeSkin, 'id' | 'fixedPalette' | 'swatch'> & { unlock: { kind: string; level?: number } }

export function GlobeSkinPicker({
  uid,
  level,
  secret,
  choice,
  onChoose,
}: {
  uid?: string | null
  level: number
  secret: boolean
  choice: string
  onChoose: (id: string) => void
}) {
  const { t } = useTranslation()
  const styles = useStyles()
  const colors = useColors()
  const [open, setOpen] = useState(false)
  // Three even columns: the tile width comes from the measured row width (percentages + gap overflow on small phones)
  const [gridWidth, setGridWidth] = useState(0)
  const tileWidth = gridWidth ? Math.floor((gridWidth - 2 * space.sm) / 3) : undefined
  const accentEnabled = useAccentEnabled()
  const progress = { level, secret }
  // Test mode (non-production builds only): a long press on the button turns it on or off
  const toggleTestMode = () => {
    setTestMode(!isTestMode())
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {})
  }

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('globe.skins_open')} onPress={() => setOpen(true)}
        onLongPress={testModeAvailable ? toggleTestMode : undefined}
        delayLongPress={800}
        hitSlop={6}
        style={styles.button}>
        <MaterialCommunityIcons name="palette" size={20} color={colors.text} />
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <ModalBackdrop style={styles.backdrop} onClose={() => setOpen(false)} label={t('decorations.close')}>
          <View style={styles.sheet}>
            <ScreenTitle size={20}>{t('globe.skins_title')}</ScreenTitle>
            <Text variant="caption">{t(uid ? 'globe.skins_hint' : 'globe.skins_signin')}</Text>
            <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.options}
              onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
              {(visibleSkins(progress) as Skin[]).map((skin) => {
                const selected = choice === skin.id
                const locked = !isSkinUnlocked(skin, progress)
                const [ocean, land] = resolveGlobeSwatch(skin, colors)
                return (
                  <Touchable
                    key={skin.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected, disabled: locked }}
                    disabled={locked}
                    onPress={() => onChoose(skin.id)}
                    style={[styles.option, { width: tileWidth }, selected && styles.optionSelected, locked && { opacity: 0.45 }]}>
                    <View style={[styles.swatch, { backgroundColor: ocean }]}>
                      <View style={[styles.land, { backgroundColor: land }]} />
                    </View>
                    <Text variant="caption" numberOfLines={2} style={styles.name} color={selected ? colors.text : colors.textMuted}>
                      {t(`globe.skin.${skin.id}`)}
                    </Text>
                    {locked && (
                      <Text variant="caption" numberOfLines={1} style={{ fontSize: 11 }}>
                        {t('globe.skins_locked', { level: skin.unlock.level })}
                      </Text>
                    )}
                  </Touchable>
                )
              })}
            </ScrollView>
            <View style={styles.switchRow}>
              <Text variant="body" style={{ flex: 1 }}>{t('globe.skins_accent')}</Text>
              <Switch
                value={accentEnabled}
                onValueChange={saveAccentEnabled}
                trackColor={{ false: colors.surfaceHigh, true: colors.accent }}
                thumbColor={accentEnabled ? colors.onAccent : colors.textMuted}
                accessibilityLabel={t('globe.skins_accent')}
              />
            </View>
            <Button label={t('decorations.close')} variant="secondary" onPress={() => setOpen(false)} />
          </View>
        </ModalBackdrop>
      </Modal>
    </>
  )
}

const useStyles = makeStyles((colors) => ({
  button: {
    position: 'absolute',
    top: 0,
    right: 0,
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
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
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingTop: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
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
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  land: { position: 'absolute', left: 14, top: 8, width: 14, height: 14, borderRadius: 7 },
}))
