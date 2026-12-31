import { FocusEvent, useEffect, useRef, useState } from 'react'

/** How long the atom stays collapsed once the pointer has left, before it falls back into superposition. */
const LEAVE_DELAY_MS = 350

export interface Collapse {
  /** The name the wave function collapsed to, or `null` while the atom is in superposition. */
  chosen: string | null
  /** The pointer reached the atom itself: collapse to the next name in the cycle. */
  atomEnter: () => void
  /** The pointer, the focus or a tap reached one chip: collapse to that name. */
  enter: (name: string) => void
  /** The pointer left the atom: back to superposition after a short delay, and the next visit picks the next name. */
  leave: () => void
  /** The focus left the atom (keyboard): same as the pointer leaving, unless the pointer is still over it. */
  blur: (event: FocusEvent<HTMLElement>) => void
}

/**
 * The collapse interaction of the atom. Hovering is the observation, leaving re-enters superposition, and the next
 * observation picks the next name, so a visitor who just enters the atom sees them all in turn.
 * The first state is superposition, which is what the server renders.
 *
 * @param names - The names the atom can collapse to, in the order of the cycle.
 * @returns The state and the handlers to wire to the atom.
 */
export function useCollapse (names: readonly string[]): Collapse {
  const [chosen, setChosen] = useState<string | null>(null)
  const hot = useRef(0)
  const pointerOver = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => { clearTimeout(timer.current) }, [])

  const fallBack = (): void => {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      setChosen(null)
      hot.current = (hot.current + 1) % names.length
    }, LEAVE_DELAY_MS)
  }

  return {
    chosen,
    atomEnter: () => {
      clearTimeout(timer.current)
      pointerOver.current = true
      setChosen(names[hot.current % names.length])
    },
    enter: (name) => {
      clearTimeout(timer.current)
      hot.current = names.indexOf(name)
      setChosen(name)
    },
    leave: () => {
      pointerOver.current = false
      fallBack()
    },
    blur: (event) => {
      if (!event.currentTarget.contains(event.relatedTarget) && !pointerOver.current) fallBack()
    }
  }
}
