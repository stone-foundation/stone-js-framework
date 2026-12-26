import { JSX } from 'react'
import { useConfig } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { useStuck } from '../../hooks/useStuck'
import type { SiteSettings } from '../../contracts/config/site'
import { INSTALL_ROUTE, NAV_ROUTES, RELEASE_NOTES_ROUTE } from '../../data/landing/hero'
import { AnnouncementBar } from '../../components/landing/AnnouncementBar'
import { LandingHeader } from '../../components/landing/LandingHeader'

/**
 * The top of the landing: the announcement (when the Blueprint switches it on, `app.landing.announcement`) and the header.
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
      {config.get<boolean>('app.landing.announcement', false) && (
        <AnnouncementBar
          label={t('announcement.label')}
          badge={t('announcement.badge')}
          headline={t('announcement.headline')}
          detail={t('announcement.detail')}
          href={RELEASE_NOTES_ROUTE}
          linkLabel={t('announcement.cta')}
        />
      )}
      <div ref={sentinel} aria-hidden='true' className='hd-sentinel' />
      <LandingHeader
        brand={site.name}
        homeLabel={t('header.home')}
        navLabel={t('header.navLabel')}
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
