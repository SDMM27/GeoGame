// A player's name in a leaderboard row, in the color they picked and after a small ring when they wear a frame (with the
// flag they wear inside, if any), and the chip of the title they wear on a second line under it, as on one line the chip
// (which never shrinks) left the name a letter or two (see @shared/utils/decorations). A duo frame is a small ring with a
// second color around it. Without a uid (guest score) it's the plain name.
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { useDecoration } from '@shared/hooks/useDecoration'
import { decorationStyle } from '@shared/utils/decorations'

import { DUO_OUTER_WIDTH, outerRingBorder, ringBorder } from '@/components/profile/decorationStyle'
import { FlagDisc } from '@/components/profile/ProfileSections'
import { TitleChip } from '@/components/TitleChip'
import { getAvatarFlag } from '@/historicalFlags'
import { makeStyles } from '@/theme'
import { Text } from '../ui'

export function DecoratedName({
  uid,
  color,
  fill,
  onPress,
  children,
}: {
  uid?: string
  // Used when the player picked no color
  color?: string
  // Takes the free room of a row (the name is followed by other cells)
  fill?: boolean
  onPress?: () => void
  // The name, plus anything that follows it on the same line
  children: ReactNode
}) {
  const styles = useStyles()
  const { frame, nameColor, flag, title } = decorationStyle(useDecoration(uid))
  const ring = ringBorder(frame)
  // Second ring of a duo frame, as an outline around the marker (a View border would push the name)
  const duo = outerRingBorder(frame)
  const outline = duo ? { marginHorizontal: 2, outlineColor: duo.borderColor, outlineWidth: DUO_OUTER_WIDTH, outlineOffset: 1 } : null
  return (
    <View style={[styles.stack, fill && { flex: 1 }]}>
      <View style={styles.name}>
        {flag && getAvatarFlag(flag) != null ? (
          <View style={[styles.marker, styles.flagMarker, ring ? [ring, { borderWidth: 2 }] : null, outline]} testID="name-flag">
            <FlagDisc iso={flag} size={ring ? 8 : 10} />
          </View>
        ) : ring ? (
          <View style={[styles.marker, ring, { borderWidth: 2 }, outline]} />
        ) : null}
        <Text variant="body" numberOfLines={1} color={nameColor ?? color} style={{ flexShrink: 1 }} onPress={onPress}>
          {children}
        </Text>
      </View>
      <TitleChip title={title} />
    </View>
  )
}

const useStyles = makeStyles((colors) => ({
  stack: { flexShrink: 1, alignItems: 'flex-start', gap: 2 },
  name: { flexShrink: 1, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  flagMarker: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderRadius: 3 },
  marker: { width: 12, height: 12, borderRadius: 6, borderColor: colors.border },
}))
