// Offers to restart when an update was downloaded while the app was open (see updates.ts): without it, the player
// would stay on the old version until the next launch. In an APK installed from GitHub, first asks the player to
// switch to Google Play (see isApkBuild); "later" brings that back after a week.
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons'
import * as Updates from 'expo-updates'
import { usePathname } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Linking, View } from 'react-native'
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { makeStyles, radius, space, useColors } from '@/theme'
import { PLAY_STORE_URL } from '@/links'
import { isApkBuild, updatesEnabled } from '@/updates'
import { Button, Text, Touchable } from './ui'

const PLAY_DISMISSED_KEY = 'play_banner_dismissed_at'
const PLAY_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000

function playSnoozed(): boolean {
  try {
    const at = Number(globalThis.localStorage?.getItem(PLAY_DISMISSED_KEY))
    return at > 0 && Date.now() - at < PLAY_SNOOZE_MS
  } catch {
    return false
  }
}

function snoozePlay() {
  try {
    globalThis.localStorage?.setItem(PLAY_DISMISSED_KEY, String(Date.now()))
  } catch {
    // Storage unavailable: hidden for this session only.
  }
}

export function UpdateBanner() {
  const colors = useColors()
  const styles = useStyles()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const pathname = usePathname()
  const { isUpdatePending, downloadedUpdate } = Updates.useUpdates()
  const [showPlay, setShowPlay] = useState(() => isApkBuild && !playSnoozed())
  // The update the player said "later" to: the banner comes back only for a newer one.
  const [dismissed, setDismissed] = useState<string | null>(null)

  // Moving to Google Play outranks an update: the APK will never get the store version on its own.
  const kind = showPlay ? 'play' : isUpdatePending ? 'update' : null
  const bannerId = kind === 'play' ? 'play' : (downloadedUpdate?.updateId ?? null)
  // Never interrupt a game.
  const visible = updatesEnabled && kind != null && bannerId !== dismissed && !pathname.startsWith('/game')
  if (!visible) return null

  const later = () => {
    if (kind === 'play') {
      snoozePlay()
      setShowPlay(false)
    } else setDismissed(bannerId)
  }

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      style={[styles.banner, { top: insets.top + space.sm }]}
      accessibilityLiveRegion="polite">
      <View style={styles.icon}>
        <MaterialCommunityIcons name={kind === 'play' ? 'google-play' : 'update'} size={22} color={colors.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {t(kind === 'play' ? 'mobile.update.play_title' : 'mobile.update.title')}
        </Text>
        <Text variant="caption">{t(kind === 'play' ? 'mobile.update.play_message' : 'mobile.update.message')}</Text>
      </View>
      {kind === 'play' ? (
        <Button label={t('mobile.update.play_open')} onPress={() => void Linking.openURL(PLAY_STORE_URL)} style={styles.restart} />
      ) : (
        <Button label={t('mobile.update.restart')} onPress={() => void Updates.reloadAsync()} style={styles.restart} />
      )}
      <Touchable accessibilityRole="button" accessibilityLabel={t('mobile.update.later')} onPress={later} style={styles.close}>
        <MaterialCommunityIcons name="close" size={18} color={colors.textMuted} />
      </Touchable>
    </Animated.View>
  )
}

const useStyles = makeStyles((colors) => ({
  banner: {
    position: 'absolute',
    left: space.md,
    right: space.md,
    zIndex: 100,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceHigh,
    borderWidth: 1.5,
    borderColor: `${colors.accent}88`,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: `${colors.accent}22` },
  restart: { minHeight: 38, paddingHorizontal: space.md },
  close: { width: 32, height: 32, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
}))
