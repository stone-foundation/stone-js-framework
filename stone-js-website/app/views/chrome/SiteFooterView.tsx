import { JSX } from 'react'
import { useConfig } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { Tx } from '../common/Tx'
import { Wordmark } from '../../components/brand/Wordmark'
import { SiteFooter } from '../../components/layout/SiteFooter'
import type { SiteSettings } from '../../contracts/config/site'

/** The footer of every page: the name, the tagline, the community links and the attribution. */
export function SiteFooterView (): JSX.Element {
  const t = useT('chrome')
  const site = useConfig().get<SiteSettings>('app.site') as SiteSettings
  const repo = `${site.social.github}/stone-js-framework`
  return (
    <SiteFooter
      wordmark={<Wordmark name={site.name} />}
      tagline={t('footer.tagline')}
      communityLabel={t('footer.community')}
      links={[
        { id: 'github', label: t('footer.links.github'), href: repo },
        { id: 'discord', label: t('footer.links.discord'), href: site.social.discord },
        { id: 'discussions', label: t('footer.links.discussions'), href: `${repo}/discussions` },
        { id: 'roadmap', label: t('footer.links.roadmap'), href: `${repo}/blob/main/ROADMAP.md` },
        { id: 'stability', label: t('footer.links.stability'), href: `${repo}/blob/main/STABILITY.md` }
      ]}
      credit={<Tx ns='chrome' k='footer.credit' />}
    />
  )
}
