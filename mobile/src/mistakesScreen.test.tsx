import { act, create } from 'react-test-renderer'

import { STORAGE_KEY } from '@shared/utils/mistakes'

// Kept out of src/app: Expo Router would load a test file there as a route.
import MistakesScreen from './app/mistakes'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ router: { push: (arg: unknown) => mockPush(arg), canGoBack: () => true, back: jest.fn() } }))
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }))
/* eslint-disable @typescript-eslint/no-require-imports */
jest.mock('react-native-reanimated', () => require('react-native-reanimated/mock'))
jest.mock('react-native-worklets', () => require('react-native-worklets/lib/module/mock'))
/* eslint-enable @typescript-eslint/no-require-imports */
jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null)
jest.mock('@/flags', () => ({ getFlag: () => null }))
jest.mock('@/components/ui', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require('react-native')
  return { Text, Touchable: Pressable, Button: ({ label, onPress }: { label: string; onPress: () => void }) => <Pressable accessibilityRole="button" onPress={onPress}><Text>{label}</Text></Pressable> }
})
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'fr' },
    t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
  }),
}))

function seed(data: unknown) {
  globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}
function render() {
  let tree!: ReturnType<typeof create>
  act(() => {
    tree = create(<MistakesScreen />)
  })
  return tree
}
const text = (tree: ReturnType<typeof create>) => JSON.stringify(tree.toJSON())
type Node = { children: (Node | string)[] }
const content = (node: Node | string): string => (typeof node === 'string' ? node : node.children.map(content).join(' '))
const replay = (tree: ReturnType<typeof create>) =>
  tree.root.findAll((node) => node.props?.accessibilityRole === 'button' && typeof node.props.onPress === 'function' && content(node as unknown as Node).includes('mistakes.replay'))

describe('MistakesScreen', () => {
  beforeEach(() => {
    globalThis.localStorage.clear()
    mockPush.mockClear()
  })

  it('shows an empty state with nothing missed', () => {
    const tree = render()
    expect(text(tree)).toContain('mistakes.empty_all')
    expect(text(tree)).not.toContain('mistakes.replay')
  })

  it('lists the countries of a replayable mode and starts the practice game', () => {
    seed({ FLAGS: { France: { misses: 2, lastMissAt: Date.now(), cleared: 1 } } })
    const tree = render()
    expect(tree.root.findAllByProps({ testID: 'mistake-France' }).length).toBeGreaterThan(0)
    act(() => replay(tree)[0].props.onPress())
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/game/flags', params: { practice: '1', gameType: 'FLAGS' } })
  })

  it('replays the hardcore mistakes on the map', () => {
    seed({ HARDCORE: { Bolivia: { misses: 1, lastMissAt: Date.now(), cleared: 0 } } })
    const tree = render()
    act(() => replay(tree)[0].props.onPress())
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/game/placement', params: { practice: '1', gameType: 'HARDCORE' } })
  })

  it('replays the survival, border guess and missing flag mistakes', () => {
    const cases = [['SURVIVAL', '/game/survival'], ['BORDER_GUESS', '/game/border-guess'], ['MISSING_FLAG', '/game/missing-flag']]
    for (const [mode, pathname] of cases) {
      globalThis.localStorage.clear()
      mockPush.mockClear()
      seed({ [mode]: { France: { misses: 1, lastMissAt: Date.now(), cleared: 0 } } })
      const tree = render()
      expect(text(tree)).not.toContain('mistakes.soon')
      act(() => replay(tree)[0].props.onPress())
      expect(mockPush).toHaveBeenCalledWith({ pathname, params: { practice: '1', gameType: mode } })
      act(() => tree.unmount())
    }
  })
})
