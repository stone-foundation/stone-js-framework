import { JSX } from 'react'
import { useConfig } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { useDismissible } from '../../hooks/useDismissible'
import { Tx } from '../common/Tx'
import { AnnouncementBar } from '../../components/layout/AnnouncementBar'
import type { SiteSettings } from '../../contracts/config/site'

/** The public-beta bar above the header. Once dismissed, it stays dismissed. */
export function AnnouncementView (): JSX.Element | null {
  const t = useT('chrome')
  const site = useConfig().get<SiteSettings>('app.site') as SiteSettings
  const { dismissed, dismiss } = useDismissible('stone-beta-dismissed')
  if (dismissed) return null
  return (
    <AnnouncementBar
      label={t('beta.region')}
      tag={t('beta.tag')}
      cta={{ label: t('beta.cta'), href: `${site.social.github}/stone-js-framework/discussions` }}
      closeLabel={t('beta.close')}
      onClose={dismiss}
    >
      <Tx ns='chrome' k='beta.message' />
    </AnnouncementBar>
  )
}
