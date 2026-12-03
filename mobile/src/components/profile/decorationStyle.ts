// Native drawing of a profile decoration (see @shared/utils/decorations): the border of a frame ring.
import type { ViewStyle } from 'react-native'

// `duo`: two rings, `color` inside (see ringBorder) and `color2` outside (see outerRingBorder).
export type Frame = { color: string; color2?: string; style: 'solid' | 'dashed' | 'double' | 'duo' } | null

// Widths of the ring; "double" is a thicker solid line.
export const RING_WIDTH = 2.5
export const RING_WIDTH_DOUBLE = 4
// The outer ring of a duo frame and the gap between its two rings.
export const DUO_OUTER_WIDTH = 1.5
export const DUO_GAP = 1.5
// How far a ring reaches out of the avatar's gap, for the widest frame: sizes the room reserved around a decorated avatar.
export const RING_REACH = Math.max(RING_WIDTH_DOUBLE, RING_WIDTH + DUO_GAP + DUO_OUTER_WIDTH)

// The ring around the avatar. A duo frame returns its inner ring here, a solid one in the first color, which is also
// all an old renderer would draw.
export function ringBorder(frame: Frame): Pick<ViewStyle, 'borderColor' | 'borderStyle' | 'borderWidth'> | null {
  if (!frame) return null
  return {
    borderColor: frame.color,
    borderStyle: frame.style === 'dashed' ? 'dashed' : 'solid',
    borderWidth: frame.style === 'double' ? RING_WIDTH_DOUBLE : RING_WIDTH,
  }
}

// The second, outer ring of a duo frame, drawn around the first one with DUO_GAP between them; null for any other frame.
export function outerRingBorder(frame: Frame): Pick<ViewStyle, 'borderColor' | 'borderStyle' | 'borderWidth'> | null {
  if (!frame || frame.style !== 'duo' || !frame.color2) return null
  return { borderColor: frame.color2, borderStyle: 'solid', borderWidth: DUO_OUTER_WIDTH }
}
