import { act, create, type ReactTestRendererJSON } from 'react-test-renderer'

import { DecoratedName } from './DecoratedName'

let mockDecoration: object | null = null
jest.mock('@shared/hooks/useDecoration', () => ({ useDecoration: () => mockDecoration }))
jest.mock('firebase/firestore', () => ({}))
jest.mock('@shared/Firebase', () => ({ firestore: {} }))
jest.mock('@shared/utils/publicProfile', () => ({}))
jest.mock('@/components/profile/ProfileSections', () => ({ FlagDisc: () => null, flagRadius: (size: number) => Math.round(size * 0.24) }))
let mockFlagSource: number | null = null
jest.mock('@/historicalFlags', () => ({ getAvatarFlag: () => mockFlagSource }))
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }))
jest.mock('../ui', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Text } = require('react-native')
  return { Text }
})

const render = (element: React.ReactElement) => {
  let tree!: ReturnType<typeof create>
  act(() => {
    tree = create(element)
  })
  return tree
}
const chips = (tree: ReturnType<typeof create>) => tree.root.findAll((node) => node.props.testID === 'title-chip' && typeof node.type === 'string')

describe('DecoratedName', () => {
  it('draws the title chip on a line under the name, so that it leaves the name the whole width', () => {
    mockDecoration = { frame: 'none', color: 'default', flag: null, title: 'alpha' }
    const tree = render(<DecoratedName uid="u">Alice</DecoratedName>)
    expect(chips(tree)).toHaveLength(1)
    const name = tree.root.findAll((node) => node.props.numberOfLines === 1 && node.props.variant === 'body')[0]
    expect(name.props.style).toEqual({ flexShrink: 1 })
    // Without a flag, the outer row holds only the column of the name's line over the chip
    const outer = tree.toJSON() as ReactTestRendererJSON
    expect(outer.children).toHaveLength(1)
    const stack = outer.children![0] as ReactTestRendererJSON
    expect(stack.children).toHaveLength(2)
    expect(JSON.stringify(stack.props.style)).not.toContain('"flexDirection":"row"')
  })

  it('draws the worn flag as a small avatar beside the name and the title, not on the name line', () => {
    mockFlagSource = 1
    mockDecoration = { frame: 'none', color: 'default', flag: 'FR', title: 'alpha' }
    const tree = render(<DecoratedName uid="u">Alice</DecoratedName>)
    mockFlagSource = null
    const outer = tree.toJSON() as ReactTestRendererJSON
    expect(outer.children).toHaveLength(2)
    const marker = outer.children![0] as ReactTestRendererJSON
    expect(marker.props.testID).toBe('name-flag')
    expect(JSON.stringify(marker.props.style)).toContain('"width":22')
  })

  it('draws the duo frame as a violet marker with a blue outline', () => {
    mockDecoration = { frame: 'alpha', color: 'default', flag: null, title: null }
    const tree = render(<DecoratedName uid="u">Alice</DecoratedName>)
    expect(chips(tree)).toHaveLength(0)
    const json = JSON.stringify(tree.toJSON())
    expect(json).toContain('#6d4bff')
    expect(json).toContain('#2f8cff')
  })

  it('draws neither without a title or a frame', () => {
    mockDecoration = null
    const tree = render(<DecoratedName uid="u">Alice</DecoratedName>)
    expect(chips(tree)).toHaveLength(0)
    expect(JSON.stringify(tree.toJSON())).not.toContain('outline')
  })
})
