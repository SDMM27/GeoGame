import { Canvas, type CanvasProps, type CanvasRef } from '@shopify/react-native-skia'
import { useEffect, useRef } from 'react'
import { Platform } from 'react-native'

import { releaseWebCanvas } from '@/skiaWebPictures'

export function MapCanvas(props: Omit<CanvasProps, 'ref'>) {
  const canvas = useRef<CanvasRef>(null)
  const mounted = useRef(false)
  useEffect(() => {
    if (Platform.OS !== 'web' || !canvas.current) return
    const id = canvas.current.getNativeId()
    mounted.current = true
    return () => {
      mounted.current = false
      queueMicrotask(() => {
        // Let Skia cancel its frame loop first. Strict Mode can also restart the effects for the same canvas.
        if (!mounted.current) releaseWebCanvas(id)
      })
    }
  }, [])
  return <Canvas {...props} ref={Platform.OS === 'web' ? canvas : undefined} />
}
