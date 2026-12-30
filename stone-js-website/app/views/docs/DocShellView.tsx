import { JSX, ReactNode } from 'react'
import { StoneOutlet, useConfig, useService } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { useTheme } from '../../hooks/useTheme'
import { useParadigm } from '../../hooks/useParadigm'
import { useCurrentPath } from '../../hooks/useCurrentPath'
import { useScrollToHash } from '../../hooks/useScrollToHash'
import { useAnalytics, usePageViews } from '../../hooks/useAnalytics'
import { Portal } from '../../components/brand/Portal'
import { Wordmark } from '../../components/brand/Wordmark'
import { GitHubIcon, MoonIcon } from '../../components/icons/Icons'
import { DocBreadcrumbs } from '../../components/docs/DocBreadcrumbs'
import { DocSearch } from '../../components/docs/DocSearch'
import { DocShell } from '../../components/docs/DocShell'
import { DocSidebar, SidebarPage, SidebarSection } from '../../components/docs/DocSidebar'
import { DocToc } from '../../components/docs/DocToc'
import { ParadigmSwitch } from '../../components/docs/ParadigmSwitch'
import { AnnouncementView } from '../chrome/AnnouncementView'
import { SiteFooterView } from '../chrome/SiteFooterView'
import { InternalLink } from '../common/Tx'
import type { SearchSettings } from '../../contracts/config/search'
import type { SiteSettings } from '../../contracts/config/site'
import type { DocsService } from '../../services/DocsService'
import type { DocPageEntry } from '../../contracts/content/docs'

/**
 * The frame of the documentation: bar, sidebar, article, table of contents, footer. It reads the site map from the docs
 * service and the words from the `docs` and `docs-nav` catalogs; the frame itself is the pure `DocShell`.
 */
export function DocShellView ({ children }: { children: ReactNode }): JSX.Element {
  const t = useT('docs')
  const nav = useT('docs-nav')
  const docs = useService<DocsService>('docs')
  const config = useConfig()
  const site = config.get<SiteSettings>('app.site') as SiteSettings
  const search = config.get<SearchSettings>('app.search') as SearchSettings
  const currentPath = useCurrentPath()
  const { toggle } = useTheme()
  const { paradigm, choose } = useParadigm()
  useAnalytics()
  useScrollToHash()
  usePageViews(currentPath)

  const page = (entry: DocPageEntry): SidebarPage => ({ id: entry.id, title: nav(`pages.${entry.id}`), path: entry.path, soon: entry.soon })
  const sections: SidebarSection[] = docs.tree().sections.map((section) => ({
    id: section.id,
    title: nav(`sections.${section.id}.title`),
    blurb: nav(`sections.${section.id}.blurb`),
    items: section.items.map(page)
  }))

  const here = docs.locate(currentPath)
  const paradigmLabels = { group: t('paradigm.group'), title: t('paradigm.title'), declarative: t('paradigm.declarative'), imperative: t('paradigm.imperative') }
  const theme = <button className='icon-btn' onClick={toggle} aria-label={t('header.theme')} title={t('header.theme')}><MoonIcon /></button>
  const source = <a className='icon-btn' href={site.social.github} target='_blank' rel='noopener noreferrer' aria-label={t('header.github')} title={t('header.github')}><GitHubIcon /></a>

  return (
    <DocShell
      path={currentPath}
      announcement={<AnnouncementView />}
      brand={<InternalLink to='/' className='brand'><Portal size={26} id='bz-docs' /><Wordmark name={site.name} /></InternalLink>}
      drawerBrand={<InternalLink to='/' className='brand'><Portal size={30} id='bz-docs-drawer' /><Wordmark name={site.name} /></InternalLink>}
      crumb={t('header.crumb')}
      search={<DocSearch settings={search} placeholder={t('header.search')} />}
      tools={<><ParadigmSwitch value={paradigm} onChange={choose} labels={paradigmLabels} />{theme}{source}</>}
      menu={(
        <>
          <ParadigmSwitch value={paradigm} onChange={choose} labels={paradigmLabels} />
          <div className='dh-menu-row'>
            <button className='dh-menu-item' onClick={toggle}><MoonIcon />{t('header.themeShort')}</button>
            <a className='dh-menu-item' href={site.social.github} target='_blank' rel='noopener noreferrer'><GitHubIcon />{t('header.github')}</a>
          </div>
        </>
      )}
      breadcrumbs={here !== undefined && (
        <DocBreadcrumbs
          label={t('breadcrumbs.label')}
          homeLabel={t('breadcrumbs.home')}
          homeHref='/docs'
          section={nav(`sections.${here.section.id}.title`)}
          page={nav(`pages.${here.page.id}`)}
          link={InternalLink}
        />
      )}
      sidebar={(close) => <DocSidebar label={t('sidebar.label')} soonLabel={t('sidebar.soon')} sections={sections} currentPath={currentPath} onNavigate={close} link={InternalLink} />}
      toc={<DocToc title={t('toc.title')} pathKey={currentPath} />}
      footer={<SiteFooterView />}
      labels={{ menu: t('header.menu'), close: t('header.close'), more: t('header.more') }}
    >
      <StoneOutlet>{children}</StoneOutlet>
    </DocShell>
  )
}
