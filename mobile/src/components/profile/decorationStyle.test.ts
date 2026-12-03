import { DUO_OUTER_WIDTH, RING_REACH, RING_WIDTH, RING_WIDTH_DOUBLE, outerRingBorder, ringBorder } from './decorationStyle'

describe('ringBorder', () => {
  it('draws nothing without a frame', () => {
    expect(ringBorder(null)).toBeNull()
  })

  it('draws a solid ring in the frame color', () => {
    expect(ringBorder({ color: '#5FD4F4', style: 'solid' })).toEqual({ borderColor: '#5FD4F4', borderStyle: 'solid', borderWidth: RING_WIDTH })
  })

  it('draws a dashed ring', () => {
    expect(ringBorder({ color: '#3DDC97', style: 'dashed' })?.borderStyle).toBe('dashed')
  })

  it('draws "double" as a thicker solid ring', () => {
    expect(ringBorder({ color: '#F5B83D', style: 'double' })).toEqual({ borderColor: '#F5B83D', borderStyle: 'solid', borderWidth: RING_WIDTH_DOUBLE })
  })
})

describe('duo frame', () => {
  const alpha = { color: '#6d4bff', color2: '#2f8cff', style: 'duo' as const }

  it('draws its first color as the inner ring', () => {
    expect(ringBorder(alpha)).toEqual({ borderColor: '#6d4bff', borderStyle: 'solid', borderWidth: RING_WIDTH })
  })

  it('draws its second color as an outer ring, and no other frame does', () => {
    expect(outerRingBorder(alpha)).toEqual({ borderColor: '#2f8cff', borderStyle: 'solid', borderWidth: DUO_OUTER_WIDTH })
    expect(outerRingBorder({ color: '#F5B83D', style: 'double' })).toBeNull()
    expect(outerRingBorder({ color: '#6d4bff', style: 'duo' })).toBeNull()
    expect(outerRingBorder(null)).toBeNull()
  })

  it('fits in the room reserved around an avatar', () => {
    expect(RING_REACH).toBeGreaterThanOrEqual(RING_WIDTH + DUO_OUTER_WIDTH)
    expect(RING_REACH).toBeGreaterThanOrEqual(RING_WIDTH_DOUBLE)
  })
})
