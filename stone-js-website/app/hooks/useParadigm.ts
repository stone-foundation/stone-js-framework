import { useEffect, useState } from 'react'
import type { Paradigm } from '../contracts/ui/paradigm'

/** The paradigm the visitor chose, `declarative` until they choose. */
function saved (): Paradigm {
  try {
    return localStorage.getItem('stone-paradigm') === 'imperative' ? 'imperative' : 'declarative'
  } catch { return 'declarative' }
}

/**
 * The code paradigm of the documentation (decorators or `define*`). The choice is saved, and published on `<html>`
 * as `data-paradigm`, which is what reveals the matching listing in every code block; the script of `index.html` has
 * already applied it before first paint, so a refresh does not flash the other paradigm.
 *
 * The saved value is read after mount, never while rendering, so the server and the first browser render agree.
 *
 * @returns The current paradigm and a function to change it.
 */
export function useParadigm (): { paradigm: Paradigm, choose: (next: Paradigm) => void } {
  const [paradigm, setParadigm] = useState<Paradigm>('declarative')

  useEffect(() => {
    const value = saved()
    setParadigm(value)
    document.documentElement.setAttribute('data-paradigm', value)
  }, [])

  const choose = (next: Paradigm): void => {
    setParadigm(next)
    document.documentElement.setAttribute('data-paradigm', next)
    try { localStorage.setItem('stone-paradigm', next) } catch {}
  }

  return { paradigm, choose }
}
