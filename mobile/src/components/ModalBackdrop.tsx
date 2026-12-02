import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'

// Dimmed backdrop of a centred modal sheet: tapping outside the sheet closes it.
// The tap target is a sibling behind the sheet, not a Pressable wrapping it: on Android a
// Pressable around a ScrollView grabs the start of the gesture and the list won't scroll
// until the user drags the other way first.
export function ModalBackdrop({ style, onClose, label, children }: {
  style: StyleProp<ViewStyle>
  onClose: () => void
  label: string
  children: ReactNode
}) {
  return (
    <View style={style}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel={label} />
      {children}
    </View>
  )
}
