import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import type { BlogPostSummary } from '../../contracts/content/blog'
import { coverFor } from '../../data/landing/covers'
import { LANDING_LINKS } from '../../data/landing/links'
import { HeaderBar } from '../../components/landing/Headers'
import { Eyebrow, SectionTitle, TextLink } from '../../components/landing/SectionText'
import { Cover } from '../../components/landing/Cover'
import { CardGrid, PostCard } from '../../components/landing/PostCard'
import { Container, Section } from '../../components/landing/Section'

export interface BlogViewProps {
  posts: readonly BlogPostSummary[]
}

/** A day, written in the visitor's language. UTC, so the server and the browser always name the same day. */
const DAY = { dateStyle: 'medium', timeZone: 'UTC' } as const

/** The excerpt of an article is markdown: a card shows it as plain text. */
const plain = (markdown: string): string => markdown.replace(/`/g, '')

/** Learn: the most recent articles, as cards. */
export function BlogView ({ posts }: BlogViewProps): JSX.Element {
  const t = useT('landing-blog')
  return (
    <Section tone='dk' pad={[104, 112]}>
      <Container>
        <HeaderBar action={<TextLink href={LANDING_LINKS.blog} prominent>{t('all')}</TextLink>}>
          <Eyebrow>{t('eyebrow')}</Eyebrow>
          <SectionTitle size={[28, 3.4, 44]} gap={14}>{t('title')}</SectionTitle>
        </HeaderBar>
        <CardGrid>
          {posts.map((post, index) => (
            <PostCard
              key={post.slug}
              href={`${LANDING_LINKS.blog}/${post.slug}`}
              cover={<Cover kind={coverFor(post.slug, index)} />}
              meta={t('byline', { date: t.date(post.date, DAY), author: post.author })}
              title={post.title}
              excerpt={plain(post.excerpt)}
              tags={post.tags.join(' · ')}
            />
          ))}
        </CardGrid>
      </Container>
    </Section>
  )
}
