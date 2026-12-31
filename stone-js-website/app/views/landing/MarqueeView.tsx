import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { MarqueeBand } from '../../components/landing/MarqueeBand'

/** The band under the machine: where one codebase can run. The names come from the `landing-marquee` catalog. */
export function MarqueeView (): JSX.Element {
  const t = useT('landing-marquee')
  return <MarqueeBand heading={t('heading')} items={t.items<string>('places')} />
}
