import data from './blog.json'
import type { BlogAuthor, BlogPostFact, ShareNetwork } from '../contracts/data/blog'

/**
 * The blog: which articles exist and the facts about each. Facts only. What an article is called, what it promises and how
 * it is tagged (a card's words) is copy: it lives in the `blog` catalog under `posts.<slug>`, and the article itself is
 * `content/blog/<locale>/<slug>.json`. The build reads the same file (`stone.config.mjs`) to know which articles to pre-render,
 * and the RSS script (`scripts/build-feed.mjs`) to know which ones to publish.
 */

export const BLOG = data as { authors: Record<string, BlogAuthor>, posts: BlogPostFact[] }

/** Where the RSS feed is published. */
export const FEED_PATH = '/blog/feed.xml'

/** Where an article's social card sits, from the site root. Derived: the file is named after the article. */
export const cardOf = (slug: string): string => `/og/${slug}.jpg`

export const SHARE_NETWORKS: ShareNetwork[] = [
  { id: 'x', name: 'X', href: 'https://twitter.com/intent/tweet?text={title}&url={url}' },
  { id: 'linkedin', name: 'LinkedIn', href: 'https://www.linkedin.com/sharing/share-offsite/?url={url}' },
  { id: 'hacker-news', name: 'Hacker News', href: 'https://news.ycombinator.com/submitlink?u={url}&t={title}' },
  { id: 'reddit', name: 'Reddit', href: 'https://www.reddit.com/submit?url={url}&title={title}' }
]
