import React, { useRef, useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { useDialogFocus } from './useDialogFocus'

function Dialog() {
  const ref = useRef(null)
  useDialogFocus(ref)
  return (
    <div role="dialog" ref={ref}>
      <button>first</button>
      <button>last</button>
    </div>
  )
}

function Page() {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(o => !o)}>opener</button>
      {open && <Dialog />}
    </>
  )
}

describe('useDialogFocus', () => {
  it('moves the focus in, keeps it inside and gives it back', () => {
    render(<Page />)
    const opener = screen.getByText('opener')
    opener.focus()
    fireEvent.click(opener)
    expect(document.activeElement).toBe(screen.getByText('first'))

    screen.getByText('last').focus()
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByText('first'))
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(screen.getByText('last'))

    fireEvent.click(opener)
    expect(document.activeElement).toBe(opener)
  })
})
