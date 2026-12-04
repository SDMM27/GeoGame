// The chip of a player title (see @shared/utils/titles), drawn right after a name: a pill with a white disc holding the
// title's symbol. The site draws a gradient from `from` to `to`; the app has no gradient library (expo-linear-gradient
// would need a new store build, and the app ships over the air), so the pill is the middle color of the two.
import { useTranslation } from 'react-i18next'
import { Text as NativeText, View } from 'react-native'

import { titleLabel } from '@shared/utils/titles'

import { fonts } from '@/theme'

export type Title = { id: string; label?: string; rarity?: string; from: string; to: string; discColor: string; symbol: string }

// '#rrggbb' halfway between two such colors.
export function midColor(from: string, to: string): string {
  const channel = (hex: string, index: number) => parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16)
  return `#${[0, 1, 2].map((i) => Math.round((channel(from, i) + channel(to, i)) / 2).toString(16).padStart(2, '0')).join('')}`
}

// `size`: 'sm' in the leaderboard rows, 'md' in the profile header. The chip never shrinks: the name next to it does.
export function TitleChip({ title, size = 'sm' }: { title: Title | null | undefined; size?: 'sm' | 'md' }) {
  const { t } = useTranslation()
  if (!title) return null
  const label: string = titleLabel(t, title)
  const disc = size === 'sm' ? 13 : 16
  return (
    <View
      accessible
      accessibilityLabel={t('decorations.title_chip', { title: label })}
      testID="title-chip"
      style={{
        flexShrink: 0,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingVertical: 1.5,
        paddingLeft: 2,
        paddingRight: size === 'sm' ? 6 : 8,
        borderRadius: 999,
        backgroundColor: midColor(title.from, title.to),
      }}>
      <View style={{ width: disc, height: disc, borderRadius: disc / 2, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
        <NativeText allowFontScaling={false} style={{ color: title.discColor, fontSize: disc * 0.72, lineHeight: disc * 0.9, fontWeight: '800' }}>
          {title.symbol}
        </NativeText>
      </View>
      <NativeText allowFontScaling={false} numberOfLines={1} style={{ color: '#fff', fontFamily: fonts.bodyBold, fontSize: size === 'sm' ? 10 : 12, lineHeight: size === 'sm' ? 13 : 16 }}>
        {label}
      </NativeText>
    </View>
  )
}
