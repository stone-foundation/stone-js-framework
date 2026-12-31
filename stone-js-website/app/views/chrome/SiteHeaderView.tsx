import { JSX, ReactNode } from 'react'
import { StoneLink, useConfig } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { useTheme } from '../../hooks/useTheme'
import { NAVIGATION } from '../../data/navigation'
import { Portal } from '../../components/brand/Portal'
import { Wordmark } from '../../components/brand/Wordmark'
import { DiscordIcon, GitHubIcon } from '../../components/icons/Icons'
import { SiteHeader } from '../../components/layout/SiteHeader'
import type { SiteSettings } from '../../contracts/config/site'

/** An internal link from the header: the router navigates, the page does not reload. */
function RouterLink ({ to, children, onClick }: { to: string, children?: ReactNode, onClick?: () => void }): JSX.Element {
  return <StoneLink to={to} onClick={onClick}>{children}</StoneLink>
}

/** The header of the site pages: the brand, the navigation from `NAVIGATION`, the version, the theme toggle, the community links. */
export function SiteHeaderView (): JSX.Element {
  const t = useT('chrome')
  const config = useConfig()
  const site = config.get<SiteSettings>('app.site') as SiteSettings
  const { toggle } = useTheme()

  return (
    <SiteHeader
      brand={<><Portal size={30} id='bz-nav' /><Wordmark name={site.name} /></>}
      drawerBrand={<><Portal size={30} id='bz-nav-drawer' /><Wordmark name={site.name} /></>}
      homeLabel={t('header.home')}
      links={NAVIGATION.map((n) => ({
        id: n.id,
        label: t(`header.nav.${n.id}`),
        href: n.href ?? site.social[n.id as 'manifesto'],
        external: n.external
      }))}
      version={config.get<string>('app.version', '')}
      actions={[
        { id: 'discord', href: site.social.discord, label: t('header.actions.discord.label'), title: t('header.actions.discord.title'), icon: <DiscordIcon /> },
        { id: 'github', href: site.social.github, label: t('header.actions.github.label'), title: t('header.actions.github.title'), icon: <GitHubIcon /> }
      ]}
      menuLabel={t('header.menu')}
      closeLabel={t('header.close')}
      navLabel={t('header.navLabel')}
      themeLabel={t('header.theme')}
      onToggleTheme={toggle}
      link={RouterLink}
    />
  )
}
