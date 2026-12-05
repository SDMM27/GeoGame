import { act, create, type ReactTestRendererJSON } from 'react-test-renderer'

import { DecoratedName } from './DecoratedName'

let mockDecoration: object | null = null
jest.mock('@shared/hooks/useDecoration', () => ({ useDecoration: () => mockDecoration }))
jest.mock('firebase/firestore', () => ({}))
jest.mock('@shared/Firebase', () => ({ firestore: {} }))
jest.mock('@shared/utils/publicProfile', () => ({}))
jest.mock('@/components/profile/ProfileSections', () => ({ FlagDisc: () => null }))
jest.mock('@/historicalFlags', () => ({ getAvatarFlag: () => null }))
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
    // The name's line and the chip are stacked in a column, not side by side
    const stack = tree.toJSON() as ReactTestRendererJSON
    expect(stack.children).toHaveLength(2)
    expect(JSON.stringify(stack.props.style)).not.toContain('"flexDirection":"row"')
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
