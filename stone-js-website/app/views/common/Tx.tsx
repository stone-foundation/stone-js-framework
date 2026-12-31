import { JSX, ReactNode } from 'react'
import { StoneLink } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { RichText } from '../../components/text/RichText'

/** An internal link from a catalog string: the router navigates, the page does not reload. */
export function InternalLink ({ to, className, children, onClick }: { to: string, className?: string, children?: ReactNode, onClick?: () => void }): JSX.Element {
  return <StoneLink to={to} className={className} onClick={onClick}>{children}</StoneLink>
}

/** A string that carries inline markup (`<code>`, `<strong>`, `<link to>`...), internal links routed by Stone.js. */
export function Rich ({ text }: { text: string }): JSX.Element {
  return <RichText text={text} link={InternalLink} />
}

/** `<Tx ns='chrome' k='footer.credit' />`: a catalog string with inline markup, read from its namespace. */
export function Tx ({ ns, k, values }: { ns: string | string[], k: string, values?: Record<string, unknown> }): JSX.Element {
  const t = useT(ns)
  return <Rich text={t(k, values)} />
}
