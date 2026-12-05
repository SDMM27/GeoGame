import { act, create } from 'react-test-renderer'
import { Text } from 'react-native'

import { ExpandableRow } from './ExpandableRow'

jest.mock('@expo/vector-icons/MaterialCommunityIcons', () => () => null)
jest.mock('../ui', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Pressable, Text } = require('react-native')
  return { Text, Touchable: Pressable }
})

const render = (element: React.ReactElement) => {
  let tree!: ReturnType<typeof create>
  act(() => {
    tree = create(element)
  })
  return tree
}
const toggles = (tree: ReturnType<typeof create>) =>
  tree.root.findAll((node) => node.props.accessibilityState?.expanded !== undefined && typeof node.props.onPress === 'function')
const texts = (tree: ReturnType<typeof create>) => tree.root.findAllByType(Text).map((node) => node.props.children)

describe('ExpandableRow', () => {
  it('shows the report action under the details once opened, not in the row', () => {
    const tree = render(
      <ExpandableRow style={null} details={<Text>details</Text>} report={<Text>report</Text>}>
        <Text>name</Text>
      </ExpandableRow>,
    )
    expect(texts(tree)).toEqual(['name'])
    act(() => toggles(tree)[0].props.onPress())
    expect(texts(tree)).toEqual(['name', 'details', 'report'])
  })

  it('opens for the report alone when the entry has no details', () => {
    const tree = render(
      <ExpandableRow style={null} report={<Text>report</Text>}>
        <Text>name</Text>
      </ExpandableRow>,
    )
    act(() => toggles(tree)[0].props.onPress())
    expect(texts(tree)).toEqual(['name', 'report'])
  })

  it('is a plain row without details nor report', () => {
    const tree = render(
      <ExpandableRow style={null}>
        <Text>name</Text>
      </ExpandableRow>,
    )
    expect(toggles(tree)).toHaveLength(0)
  })
})
