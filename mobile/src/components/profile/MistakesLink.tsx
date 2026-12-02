// Entry to "Mes erreurs" from your own profile, with the number of countries to review on this device.
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'

import { useMistakes } from '@shared/hooks/useMistakes'

import { Button } from '@/components/ui'

// `hideWhenEmpty`: signed-out players only see it once they have something to review.
export function MistakesLink({ hideWhenEmpty = false }: { hideWhenEmpty?: boolean }) {
  const { t } = useTranslation()
  const { total } = useMistakes() as { total: number }
  if (hideWhenEmpty && total === 0) return null
  return <Button variant="secondary" label={`${t('mistakes.title')} · ${total}`} onPress={() => router.push('/mistakes')} />
}
