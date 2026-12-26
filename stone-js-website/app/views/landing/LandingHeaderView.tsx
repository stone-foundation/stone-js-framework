import { JSX } from 'react'
import { useConfig } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { useStuck } from '../../hooks/useStuck'
import type { SiteSettings } from '../../contracts/config/site'
import { INSTALL_ROUTE, NAV_ROUTES } from '../../data/landing/hero'
import { AnnouncementView } from '../chrome/AnnouncementView'
import { LandingHeader } from '../../components/landing/LandingHeader'

/**
 * The top of the landing: the announcement, the same bar as every other page (`AnnouncementView`), and the header.
 * The announcement scrolls away with the page; the header stays pinned. Both are direct children of the page, which is what
 * lets a sticky header follow the whole length of it.
 */
export function LandingHeaderView (): JSX.Element {
  const t = useT('landing-header')
  const config = useConfig()
  const site = config.get('app.site') as SiteSettings
  const { sentinel, stuck } = useStuck()

  return (
    <>
      <AnnouncementView />
      <div ref={sentinel} aria-hidden='true' className='hd-sentinel' />
      <LandingHeader
        brand={site.name}
        homeLabel={t('header.home')}
        navLabel={t('header.navLabel')}
        menuLabel={t('header.menu')}
        closeLabel={t('header.close')}
        links={[
          ...NAV_ROUTES.map((route) => ({ label: t(`header.nav.${route.id}`), href: route.href })),
          { label: t('header.nav.manifesto'), href: site.social.manifesto }
        ]}
        secondary={{ label: t('header.github'), href: site.social.github }}
        action={{ label: t('header.start'), href: INSTALL_ROUTE }}
        stuck={stuck}
      />
    </>
  )
}
