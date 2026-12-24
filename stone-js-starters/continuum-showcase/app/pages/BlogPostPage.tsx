import React from 'react'
import {
  Page,
  createHead,
  IPage,
  PageRenderContext,
  PageHeadContext,
  ReactIncomingEvent
} from '@stone-js/use-react'

interface Post {
  slug: string
  title: string
  excerpt: string
  cover: string
  body: string
}

/**
 * Blog post page — demonstrates a fully dynamic, data-driven head built from the
 * loader (`handle`) output, including an `article` Open Graph type and per-post JSON-LD.
 */
@Page('/blog/:slug')
export class BlogPostPage implements IPage<ReactIncomingEvent> {
  handle (event: ReactIncomingEvent): Post {
    const slug = event.getParam<string>('slug', 'hello-world')
    return {
      slug,
      title: 'Hello, Continuum',
      excerpt: 'How Stone.js applies context to your domain at runtime.',
      cover: `https://showcase.stonejs.dev/covers/${slug}.png`,
      body: 'Full article content…'
    }
  }

  head ({ data }: PageHeadContext<Post>) {
    const post = data as Post
    return createHead()
      .title(post.title)
      .titleTemplate('%s — Stone.js Blog')
      .description(post.excerpt)
      .canonical(`https://showcase.stonejs.dev/blog/${post.slug}`)
      .og({ type: 'article', image: post.cover, siteName: 'Stone.js Blog' })
      .twitter({ card: 'summary_large_image', site: '@stonejs' })
      .jsonLd({
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: post.title,
        description: post.excerpt
      })
      .toContext()
  }

  render ({ data }: PageRenderContext<Post>) {
    return (
      <article className='cx-article'>
        <a className='cx-back' href='/'>← Back</a>
        <p className='cx-kicker'>Stone.js Blog</p>
        <h1>{data?.title}</h1>
        <p className='cx-excerpt'>{data?.excerpt}</p>
        <p>{data?.body}</p>
      </article>
    )
  }
}
