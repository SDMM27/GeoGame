import { act, create } from 'react-test-renderer'

import { TITLES } from '@shared/utils/titles'

import { TitleChip, midColor } from './TitleChip'

jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { title: string }) => `${key}:${options?.title}` }) }))

const render = (element: React.ReactElement) => {
  let tree!: ReturnType<typeof create>
  act(() => {
    tree = create(element)
  })
  return tree
}

describe('TitleChip', () => {
  it('shows nothing without a title', () => {
    expect(render(<TitleChip title={null} />).toJSON()).toBeNull()
  })

  it('shows the title, with an accessible label and a solid middle color (no gradient library in the app)', () => {
    const chip = render(<TitleChip title={TITLES[0]} />)
    const root = chip.root.findByProps({ testID: 'title-chip' })
    expect(root.props.accessibilityLabel).toBe('decorations.title_chip:Alpha')
    expect(root.props.style.flexShrink).toBe(0)
    expect(root.props.style.backgroundColor).toBe(midColor('#6d4bff', '#2f8cff'))
    expect(JSON.stringify(chip.toJSON())).toContain('Alpha')
    expect(JSON.stringify(chip.toJSON())).toContain('α')
  })

  it('mixes two colors', () => {
    expect(midColor('#000000', '#ffffff')).toBe('#808080')
  })
})
