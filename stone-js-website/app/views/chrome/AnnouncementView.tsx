import { JSX } from 'react'
import { useConfig } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { InternalLink } from '../common/Tx'
import { useDismissible } from '../../hooks/useDismissible'
import { AnnouncementBar } from '../../components/layout/AnnouncementBar'
import type { AnnouncementSettings } from '../../contracts/config/announcement'

/**
 * The announcement bar above the header, the same one on every page: the landing, the documentation, the blog, the modules, the
 * starters. The facts are `app.announcement` (`AnnouncementConfig`), the words are the `announcement` keys of the `chrome`
 * catalog: there is one message, said once. Once dismissed, it stays dismissed until the next announcement (another `id`).
 */
export function AnnouncementView (): JSX.Element | null {
  const t = useT('chrome')
  const announcement = useConfig().get<AnnouncementSettings>('app.announcement') as AnnouncementSettings
  const { dismissed, dismiss } = useDismissible(`stone-announcement-${announcement.id}`)
  if (!announcement.enabled || dismissed) return null
  return (
    <AnnouncementBar
      label={t('announcement.region')}
      badge={t(`announcement.${announcement.stability}.badge`)}
      headline={t(`announcement.${announcement.stability}.headline`)}
      detail={t(`announcement.${announcement.stability}.detail`)}
      cta={{ label: t(`announcement.${announcement.stability}.cta`), href: announcement.href }}
      link={InternalLink}
      external={/^https?:\/\//.test(announcement.href)}
      closeLabel={t('announcement.close')}
      onClose={dismiss}
    />
  )
}
