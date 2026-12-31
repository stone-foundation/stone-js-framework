import { JSX, ReactNode } from 'react'
import { StoneOutlet } from '@stone-js/use-react'
import { useAnalytics } from '../../hooks/useAnalytics'
import { useScrollToHash } from '../../hooks/useScrollToHash'
import { AnnouncementView } from './AnnouncementView'
import { SiteFooterView } from './SiteFooterView'
import { SiteHeaderView } from './SiteHeaderView'

/** The frame of the marketing and content pages (Modules, Starters, Blog): announcement, header, the page, footer. */
export function SiteShellView ({ children }: { children: ReactNode }): JSX.Element {
  useAnalytics()
  useScrollToHash()
  return (
    <div className='site-root'>
      <AnnouncementView />
      <SiteHeaderView />
      <main className='site-main'>
        <StoneOutlet>{children}</StoneOutlet>
      </main>
      <SiteFooterView />
    </div>
  )
}
