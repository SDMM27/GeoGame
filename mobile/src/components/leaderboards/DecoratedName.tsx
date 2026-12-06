// A player's name in a leaderboard row, in the color they picked, with the chip of the title they wear on a second line
// under it (on one line the chip, which never shrinks, left the name a letter or two). The flag they wear stands beside
// the two lines as a small avatar, in their frame if any; a frame without a flag is a small ring before the name, and a
// duo frame a ring with a second color around it (see @shared/utils/decorations). Without a uid (guest score) it's the
// plain name.
import type { ReactNode } from 'react'
import { View } from 'react-native'

import { useDecoration } from '@shared/hooks/useDecoration'
import { decorationStyle } from '@shared/utils/decorations'

import { DUO_OUTER_WIDTH, outerRingBorder, ringBorder } from '@/components/profile/decorationStyle'
import { FlagDisc, flagRadius } from '@/components/profile/ProfileSections'
import { TitleChip } from '@/components/TitleChip'
import { getAvatarFlag } from '@/historicalFlags'
import { makeStyles } from '@/theme'
import { Text } from '../ui'

export function DecoratedName({
  uid,
  color,
  fill,
  onPress,
  below,
  children,
}: {
  uid?: string
  // Used when the player picked no color
  color?: string
  // Takes the free room of a row (the name is followed by other cells)
  fill?: boolean
  onPress?: () => void
  // Small actions (add as friend, report) on the title's line, under the name, so that they leave the name its room
  below?: ReactNode
  // The name, plus anything that follows it on the same line
  children: ReactNode
}) {
  const styles = useStyles()
  const { frame, nameColor, flag, title } = decorationStyle(useDecoration(uid))
  const ring = ringBorder(frame)
  // Second ring of a duo frame, as an outline around the marker (a View border would push the name)
  const duo = outerRingBorder(frame)
  const outline = duo ? { marginHorizontal: 2, outlineColor: duo.borderColor, outlineWidth: DUO_OUTER_WIDTH, outlineOffset: 1 } : null
  const hasFlag = Boolean(flag && getAvatarFlag(flag) != null)
  return (
    <View style={[styles.outer, fill && { flex: 1 }]}>
      {/* The worn flag, as a small avatar beside the two lines (name, title): on the name's line it was 10 pt */}
      {hasFlag ? (
        <View style={[styles.flagMarker, ring ? [ring, { borderWidth: 2 }] : null, outline, { marginHorizontal: 2 }]} testID="name-flag">
          <FlagDisc iso={flag!} size={ring ? FLAG_SIZE - 4 : FLAG_SIZE} />
        </View>
      ) : null}
      <View style={styles.stack}>
        <View style={styles.name}>
          {!hasFlag && ring ? <View style={[styles.marker, ring, { borderWidth: 2 }, outline]} /> : null}
          <Text variant="body" numberOfLines={1} color={nameColor ?? color} style={{ flexShrink: 1 }} onPress={onPress}>
            {children}
          </Text>
        </View>
        {below ? (
          <View style={styles.below}>
            <TitleChip title={title} />
            {below}
          </View>
        ) : (
          <TitleChip title={title} />
        )}
      </View>
    </View>
  )
}

const FLAG_SIZE = 22

const useStyles = makeStyles((colors) => ({
  outer: { flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  stack: { flexShrink: 1, alignItems: 'flex-start', gap: 2 },
  below: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { flexShrink: 1, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6 },
  flagMarker: { width: FLAG_SIZE, height: FLAG_SIZE, alignItems: 'center', justifyContent: 'center', borderRadius: flagRadius(FLAG_SIZE), borderColor: colors.border },
  marker: { width: 12, height: 12, borderRadius: 6, borderColor: colors.border },
}))
