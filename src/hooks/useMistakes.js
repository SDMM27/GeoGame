// The mistakes notebook as React state: re-read after every change made here and after a change from another tab.
import { useEffect, useMemo, useState } from 'react'
import { MISTAKE_MODES, getMistakes, mistakeCounts, subscribeMistakes } from '../utils/mistakes'

export function useMistakes() {
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const refresh = () => setVersion((value) => value + 1)
    const stop = subscribeMistakes(refresh)
    const canListen = typeof globalThis.addEventListener === 'function'
    if (canListen) globalThis.addEventListener('storage', refresh)
    return () => {
      stop()
      if (canListen) globalThis.removeEventListener('storage', refresh)
    }
  }, [])
  return useMemo(() => {
    const counts = mistakeCounts()
    const total = MISTAKE_MODES.reduce((sum, mode) => sum + counts[mode], 0)
    return { counts, total, mistakes: getMistakes }
  }, [version]) // eslint-disable-line react-hooks/exhaustive-deps
}
