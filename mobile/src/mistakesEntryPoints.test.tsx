import { act, create } from 'react-test-renderer'

import { STORAGE_KEY } from '@shared/utils/mistakes'

import { MistakesNudge } from './components/game/MistakesNudge'
import { ReviewCard } from './components/home/ReviewCard'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ router: { push: (arg: unknown) => mockPush(arg) } }))
/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('@/components/ui', () => {
  const { Pressable, Text } = require('react-native')
  return { Text, Touchable: Pressable, Button: ({ label, onPress }: { label: string; onPress: () => void }) => <Pressable accessibilityRole="button" onPress={onPress}><Text>{label}</Text></Pressable> }
})
/* eslint-enable @typescript-eslint/no-require-imports */
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key) }),
}))

const entry = { misses: 1, lastMissAt: 1, cleared: 0 }
const names = (prefix: string, n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${prefix}${i}`, entry]))
function seed(data: unknown) {
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}
function render(node: React.ReactElement) {
  let tree!: ReturnType<typeof create>
  act(() => {
    tree = create(node)
  })
  return tree
}

beforeEach(() => {
  globalThis.localStorage.clear()
  mockPush.mockClear()
})

describe('ReviewCard', () => {
  it('stays hidden under 5 countries', () => {
    seed({ FLAGS: names('A', 4) })
    expect(render(<ReviewCard />).toJSON()).toBeNull()
  })

  it('shows the total and the busiest mode from 5 countries, and opens the notebook', () => {
    seed({ FLAGS: names('A', 3), CAPITALS: names('B', 2) })
    const tree = render(<ReviewCard />)
    const json = JSON.stringify(tree.toJSON())
    expect(json).toContain('mistakes.total {\\"count\\":5}')
    expect(json).toContain('games.flags.title')
    act(() => tree.root.findByProps({ accessibilityRole: 'button' }).props.onPress())
    expect(mockPush).toHaveBeenCalledWith('/mistakes')
  })
})

describe('MistakesNudge', () => {
  it('renders nothing without added countries', () => {
    expect(render(<MistakesNudge mode="FLAGS" count={0} />).toJSON()).toBeNull()
  })

  it('starts the practice game of every mode', () => {
    const flags = render(<MistakesNudge mode="FLAGS" count={3} />)
    act(() => flags.root.findByProps({ accessibilityRole: 'link' }).props.onPress())
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/game/flags', params: { practice: '1', gameType: 'FLAGS' } })
    const placement = render(<MistakesNudge mode="PLACEMENT" count={2} />)
    act(() => placement.root.findByProps({ accessibilityRole: 'link' }).props.onPress())
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/game/placement', params: { practice: '1', gameType: 'PLACEMENT' } })
    const survival = render(<MistakesNudge mode="SURVIVAL" count={1} />)
    act(() => survival.root.findByProps({ accessibilityRole: 'link' }).props.onPress())
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/game/survival', params: { practice: '1', gameType: 'SURVIVAL' } })
  })
})
