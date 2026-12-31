import { useEffect, useState } from 'react'

/**
 * Something the visitor can dismiss for good (an announcement bar).
 *
 * It is shown on the server and on the first client render, so hydration matches, and hidden by an effect when the
 * visitor already dismissed it: `localStorage` is never read while rendering, or the server and the browser would disagree.
 *
 * @param key - The `localStorage` key that remembers the dismissal.
 * @returns Whether it is dismissed, and the function that dismisses it.
 */
export function useDismissible (key: string): { dismissed: boolean, dismiss: () => void } {
  const [dismissed, setDismissed] = useState(false)
  useEffect(() => {
    try { if (localStorage.getItem(key) === '1') setDismissed(true) } catch {}
  }, [key])
  const dismiss = (): void => {
    setDismissed(true)
    try { localStorage.setItem(key, '1') } catch {}
  }
  return { dismissed, dismiss }
}
