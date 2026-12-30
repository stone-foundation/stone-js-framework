import { useEffect, useState } from 'react'
import { useRouter } from '@stone-js/use-react'
import { RouteEvent } from '@stone-js/router'

/** Drops a trailing slash except on the root, so `/a/b` and `/a/b/` compare equal. */
function normalizePath (p: string): string {
  return p.length > 1 ? p.replace(/\/+$/, '') : p
}

/**
 * The current pathname, reactive across navigations and safe while pre-rendering.
 *
 * It reads the same source that makes a refresh highlight correctly: the pathname actually navigated to (from the router's
 * ROUTED event) and `window.location` for back and forward. Deriving it from the URL rather than from the route's pattern
 * keeps a click in lockstep with a refresh, so a sidebar item selects and its section opens either way.
 *
 * @returns The path, without a trailing slash.
 */
export function useCurrentPath (): string {
  const router = useRouter()

  const readLocation = (): string => {
    if (typeof window !== 'undefined') return normalizePath(window.location.pathname)
    const p = (router?.getCurrentRoute?.() as { path?: string } | undefined)?.path
    return typeof p === 'string' ? normalizePath(p) : ''
  }

  const [path, setPath] = useState(readLocation)

  useEffect(() => {
    const onRouted = (event: { get?: (k: string) => any }): void => {
      const incoming = event?.get?.('event')
      const p = incoming?.decodedPathname ?? incoming?.pathname
      setPath(typeof p === 'string' ? normalizePath(p) : readLocation())
    }
    const onPop = (): void => setPath(readLocation())
    router?.on?.(RouteEvent.ROUTED, onRouted)
    window.addEventListener('popstate', onPop)
    setPath(readLocation()) // resync if a navigation landed between render and effect
    return () => {
      router?.off?.(RouteEvent.ROUTED, onRouted)
      window.removeEventListener('popstate', onPop)
    }
  }, [router])

  return path
}
