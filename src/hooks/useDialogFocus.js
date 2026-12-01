import { useEffect } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const focusables = (root) => [...root.querySelectorAll(FOCUSABLE)].filter(el => !el.closest('[hidden], [inert]'))

/**
 * A modal dialog's keyboard focus (RGAA 7.1, 12.8): on opening it goes into the dialog (its first control, or the
 * dialog itself), Tab and Shift+Tab stay inside it, and on closing it goes back to the control that opened it.
 */
export function useDialogFocus(ref, active = true) {
  useEffect(() => {
    if (!active) return undefined
    const dialog = ref.current
    if (!dialog) return undefined
    const opener = document.activeElement
    const first = focusables(dialog)[0]
    if (first) first.focus()
    else {
      if (!dialog.hasAttribute('tabindex')) dialog.setAttribute('tabindex', '-1')
      dialog.focus()
    }
    const onKeyDown = (event) => {
      if (event.key !== 'Tab') return
      const items = focusables(dialog)
      if (!items.length) {
        event.preventDefault()
        return
      }
      const head = items[0]
      const tail = items[items.length - 1]
      if (event.shiftKey && (document.activeElement === head || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        tail.focus()
      } else if (!event.shiftKey && (document.activeElement === tail || !dialog.contains(document.activeElement))) {
        event.preventDefault()
        head.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (opener && typeof opener.focus === 'function' && document.contains(opener)) opener.focus()
    }
  }, [ref, active])
}
