// Play tab: a single line when the mistakes notebook (this device) holds enough countries to be worth a review.
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { View } from 'react-native'

import { useMistakes } from '@shared/hooks/useMistakes'
import { MISTAKE_MODES } from '@shared/utils/mistakes'
import { REVIEW_CARD_MIN, modeTitleKey, topMistakeMode } from '@shared/utils/mistakesView'

import { Button, Text } from '@/components/ui'
import { makeStyles, radius, space } from '@/theme'

export function ReviewCard() {
  const { t } = useTranslation()
  const styles = useStyles()
  const { counts, total } = useMistakes() as { counts: Record<string, number>; total: number }
  if (total < REVIEW_CARD_MIN) return null
  const top = topMistakeMode(counts, MISTAKE_MODES) as { mode: string; count: number }
  return (
    <View style={styles.card}>
      <View style={styles.text}>
        <Text variant="bodyStrong">{t('mistakes.total', { count: total })}</Text>
        <Text variant="caption">{t('mistakes.top_mode', { count: top.count, mode: t(modeTitleKey(top.mode)) })}</Text>
      </View>
      <Button variant="secondary" label={t('mistakes.revise')} onPress={() => router.push('/mistakes')} />
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    backgroundColor: colors.board,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.lg,
    marginTop: space.md,
  },
  text: { flex: 1, gap: 2 },
}))
