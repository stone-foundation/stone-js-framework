import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Copy a text to the clipboard and confirm for a moment. The clipboard is only touched when the visitor clicks, never
 * while rendering, so the server and the first client render agree.
 *
 * @param text - What to copy.
 * @param confirmMs - How long the confirmation lasts.
 * @returns Whether the text was just copied, and the function that copies it.
 */
export function useCopy (text: string, confirmMs = 1500): { copied: boolean, copy: () => void } {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = useCallback((): void => {
    const confirm = (): void => {
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), confirmMs)
    }
    if (navigator.clipboard?.writeText !== undefined) void navigator.clipboard.writeText(text).then(confirm, () => {})
    else confirm()
  }, [text, confirmMs])
  return { copied, copy }
}
