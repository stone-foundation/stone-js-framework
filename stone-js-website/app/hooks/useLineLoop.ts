import { useEffect, useRef, useState } from 'react'

export interface LineLoop {
  /** How many lines are on show. */
  shown: number
  /** Start over from an empty console (or a complete one, when the visitor asked for less motion). */
  restart: () => void
}

/**
 * A console that prints one line at a time, then starts again from the top. The server renders the complete console, the
 * loop starts once the page is in a browser. It restarts whenever `restartKey` changes, and idles when the visitor asked
 * for less motion: the console is then complete.
 *
 * @param total - The number of lines of a complete console.
 * @param intervalMs - How long between two lines.
 * @param restartKey - A value whose change restarts the loop (the tab on show, for instance).
 * @returns The lines on show and how to restart.
 */
export function useLineLoop (total: number, intervalMs: number, restartKey: string): LineLoop {
  const [shown, setShown] = useState(total)
  const reduced = useRef(false)

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer: ReturnType<typeof setInterval> | undefined
    const start = (): void => {
      clearInterval(timer)
      reduced.current = motion.matches
      if (motion.matches) {
        setShown(total)
        return
      }
      timer = setInterval(() => { setShown((count) => count >= total ? 0 : count + 1) }, intervalMs)
    }
    motion.addEventListener('change', start)
    start()
    return () => {
      clearInterval(timer)
      motion.removeEventListener('change', start)
    }
  }, [restartKey, total, intervalMs])

  return { shown, restart: () => { setShown(reduced.current ? total : 0) } }
}
