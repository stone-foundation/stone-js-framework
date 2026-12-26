import { RefCallback, useCallback, useEffect, useState } from 'react'

/**
 * Whether a sticky element is currently stuck to the top of the viewport.
 *
 * A sticky element cannot tell, so a 1px sentinel is placed just before it: while the sentinel is in view the element is
 * in its natural place, and when it scrolls out the element is stuck. Nothing is measured on scroll, one
 * IntersectionObserver reports the change.
 *
 * @returns A ref callback for the sentinel, and whether the element is stuck.
 */
export function useStuck (): { sentinel: RefCallback<HTMLElement>, stuck: boolean } {
  const [target, setTarget] = useState<HTMLElement | null>(null)
  const [stuck, setStuck] = useState(false)
  const sentinel = useCallback((el: HTMLElement | null) => { setTarget(el) }, [])

  useEffect(() => {
    if (target === null || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => { setStuck(!entry.isIntersecting) })
    observer.observe(target)
    return () => observer.disconnect()
  }, [target])

  return { sentinel, stuck }
}
