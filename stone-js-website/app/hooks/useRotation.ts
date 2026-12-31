import { FocusEvent, useEffect, useState } from 'react'

export interface Rotation {
  /** Index of the item on show. */
  index: number
  /** The visitor picked an item: show it, and never rotate again. */
  select: (index: number) => void
  /** Props for the element that holds the rotating content: the rotation waits while the pointer or the focus is inside. */
  handlers: {
    onMouseEnter: () => void
    onMouseLeave: () => void
    onFocus: () => void
    onBlur: (event: FocusEvent<HTMLElement>) => void
  }
}

/**
 * An automatic rotation through a fixed number of items. The first render is always the first item (what the server renders).
 * The timer lives in an effect: it waits while the pointer or the focus is inside the element, stops for good once the
 * visitor picks an item, and never starts under `prefers-reduced-motion: reduce`, where the first item stays put.
 *
 * @param count - How many items there are.
 * @param intervalMs - How long an item stays on screen.
 * @returns The index on show, how to pick one, and the handlers to spread on the container.
 */
export function useRotation (count: number, intervalMs: number): Rotation {
  const [index, setIndex] = useState(0)
  const [hovering, setHovering] = useState(false)
  const [focused, setFocused] = useState(false)
  const [picked, setPicked] = useState(false)
  const [calm, setCalm] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const sync = (): void => { setCalm(query.matches) }
    sync()
    query.addEventListener('change', sync)
    return () => { query.removeEventListener('change', sync) }
  }, [])

  const running = !hovering && !focused && !picked && !calm
  useEffect(() => {
    if (!running) return undefined
    const timer = setInterval(() => { setIndex((current) => (current + 1) % count) }, intervalMs)
    return () => { clearInterval(timer) }
  }, [running, count, intervalMs])

  return {
    index,
    select: (next) => {
      setIndex(next)
      setPicked(true)
    },
    handlers: {
      onMouseEnter: () => { setHovering(true) },
      onMouseLeave: () => { setHovering(false) },
      onFocus: () => { setFocused(true) },
      onBlur: (event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }
    }
  }
}
