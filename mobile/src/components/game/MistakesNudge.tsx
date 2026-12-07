// End-of-game line: the countries this game added to the mistakes notebook, with a way to review them (the practice
// game for the modes of REPLAY_MODES, the notebook for the other modes). `count` comes from useMistakesAddedSince.
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { GAME_TYPES } from '@shared/utils/gameTypes'
import { REPLAY_MODES } from '@shared/utils/mistakes'

import { Text, Touchable } from '@/components/ui'
import { space, useColors } from '@/theme'

const REPLAY_PATHS: Record<string, '/game/placement' | '/game/flags' | '/game/missing-flag' | '/game/capitals' | '/game/border-guess' | '/game/survival'> = {
  [GAME_TYPES.PLACEMENT]: '/game/placement',
  [GAME_TYPES.HARDCORE]: '/game/placement',
  [GAME_TYPES.FLAGS]: '/game/flags',
  [GAME_TYPES.MISSING_FLAG]: '/game/missing-flag',
  [GAME_TYPES.CAPITALS]: '/game/capitals',
  [GAME_TYPES.BORDER_GUESS]: '/game/border-guess',
  [GAME_TYPES.SURVIVAL]: '/game/survival',
}

export function MistakesNudge({ mode, count }: { mode: string; count: number }) {
  const { t } = useTranslation()
  const colors = useColors()
  if (!(count > 0)) return null
  const canReplay = REPLAY_MODES.includes(mode)
  const open = () => (canReplay ? router.push({ pathname: REPLAY_PATHS[mode], params: { practice: '1', gameType: mode } }) : router.push('/mistakes'))
  return (
    <View style={{ alignItems: 'center', gap: space.xs }}>
      <Text variant="caption" style={{ textAlign: 'center' }}>
        {t('mistakes.added', { count })}
      </Text>
      <Touchable onPress={open} accessibilityRole="link" hitSlop={space.sm}>
        <Text variant="bodyStrong" color={colors.accent}>
          {t(canReplay ? 'mistakes.review' : 'mistakes.notebook')}
        </Text>
      </Touchable>
    </View>
  )
}
