import { RefObject, useEffect, useRef } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

/**
 * The keyboard behaviour of a modal dialog: focus moves into it when it opens, Tab stays inside it, Escape closes it,
 * and focus goes back to what opened it when it closes. Attach the returned ref to the dialog element; call the hook in
 * the component that is mounted for as long as the dialog is open.
 *
 * @param onClose - What closing means.
 * @returns The ref of the dialog element.
 */
export function useDialog<T extends HTMLElement> (onClose: () => void): RefObject<T | null> {
  const dialog = useRef<T>(null)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const element = dialog.current
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusable = (): HTMLElement[] => Array.from(element?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])
    focusable()[0]?.focus()

    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') { event.preventDefault(); close.current(); return }
      if (event.key !== 'Tab') return
      const items = focusable()
      if (items.length === 0) { event.preventDefault(); return }
      const first = items[0]
      const last = items[items.length - 1]
      const outside = !(element?.contains(document.activeElement) ?? false)
      if (event.shiftKey && (document.activeElement === first || outside)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || outside)) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      opener?.focus()
    }
  }, [])

  return dialog
}
