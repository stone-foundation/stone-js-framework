/**
 * The link columns of the landing footer. The name of a column and the text of a link are words
 * (`columns.<id>.title` and `columns.<id>.links.<id>` in the `landing-footer` catalog), keyed by the ids below.
 */
import { LANDING_LINKS, LandingLink } from './links'

export interface FooterLink {
  id: string
  href: string
}

export interface FooterColumn {
  id: string
  links: readonly FooterLink[]
}

const link = (id: string, to: LandingLink): FooterLink => ({ id, href: LANDING_LINKS[to] })

export const FOOTER_COLUMNS: readonly FooterColumn[] = [
  {
    id: 'build',
    links: [link('docs', 'docs'), link('modules', 'ecosystem'), link('starters', 'starters'), link('blog', 'blog')]
  },
  {
    id: 'community',
    links: [link('github', 'github'), link('discord', 'discord'), link('discussions', 'discussions'), link('roadmap', 'roadmap'), link('stability', 'stability')]
  },
  {
    id: 'ideas',
    links: [link('manifesto', 'manifesto'), link('continuum', 'continuumDocs')]
  }
]
