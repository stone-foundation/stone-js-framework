import { JSX, ReactNode } from 'react'
import { useAnalytics } from '../../hooks/useAnalytics'
import { useScrollToHash } from '../../hooks/useScrollToHash'

/** The frame of a page that brings its own header and footer (the landing page): only the behaviours every page shares. */
export function BareShellView ({ children }: { children: ReactNode }): JSX.Element {
  useAnalytics()
  useScrollToHash()
  return <>{children}</>
}
