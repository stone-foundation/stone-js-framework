import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { FOOTER_COLUMNS } from '../../data/landing/footer'
import { Wordmark } from '../../components/landing/Wordmark'
import { LandingFooter } from '../../components/landing/LandingFooter'

/** The footer of the landing page: who it belongs to, and where to go next. */
export function LandingFooterView (): JSX.Element {
  const t = useT('landing-footer')
  const columns = FOOTER_COLUMNS.map((column) => ({
    id: column.id,
    title: t(`columns.${column.id}.title`),
    links: column.links.map((link) => ({ id: link.id, href: link.href, label: t(`columns.${column.id}.links.${link.id}`) }))
  }))
  return (
    <LandingFooter
      brand={<Wordmark name={t('brand')} />}
      tagline={t('tagline')}
      navLabel={t('navLabel')}
      columns={columns}
      legal={t('legal')}
    />
  )
}
