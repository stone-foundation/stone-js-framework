import { describe, it, expect } from 'vitest'
import { createHead, defineHead, HeadManager } from '../src/head-manager'
import { serializeHead } from '../src/head'
import { applyHeadToHtml } from '../src/dom'

describe('HeadManager — basic meta', () => {
  it('builds title, description, canonical, viewport, charset', () => {
    const ctx = createHead()
      .charset()
      .viewport()
      .title('Home')
      .description('Welcome')
      .canonical('https://stonejs.dev/')
      .toContext()

    expect(ctx.title).toBe('Home')
    expect(ctx.description).toBe('Welcome')
    expect(ctx.metas).toContainEqual({ charset: 'utf-8' })
    expect(ctx.metas).toContainEqual({ name: 'viewport', content: 'width=device-width, initial-scale=1' })
    expect(ctx.links).toContainEqual({ rel: 'canonical', href: 'https://stonejs.dev/' })
  })

  it('applies a title template', () => {
    const ctx = createHead().title('Blog').titleTemplate('%s — Stone.js').toContext()
    expect(ctx.title).toBe('Blog — Stone.js')
    expect(ctx.titleTemplate).toBeUndefined()
  })

  it('dedupes metas by name/property (last wins)', () => {
    const ctx = createHead()
      .meta({ name: 'robots', content: 'index' })
      .meta({ name: 'robots', content: 'noindex' })
      .toContext()
    const robots = ctx.metas?.filter((m) => m.name === 'robots') ?? []
    expect(robots).toHaveLength(1)
    expect(robots[0].content).toBe('noindex')
  })
})

describe('HeadManager — Open Graph', () => {
  it('emits og:* property metas and falls back to title/description', () => {
    const ctx = createHead()
      .title('Post')
      .description('An article')
      .og({ type: 'article', url: 'https://x/p', siteName: 'Stone.js' })
      .toContext()

    expect(ctx.metas).toContainEqual({ property: 'og:title', content: 'Post' })
    expect(ctx.metas).toContainEqual({ property: 'og:description', content: 'An article' })
    expect(ctx.metas).toContainEqual({ property: 'og:type', content: 'article' })
    expect(ctx.metas).toContainEqual({ property: 'og:site_name', content: 'Stone.js' })
  })

  it('expands a structured og image', () => {
    const ctx = createHead()
      .og({ image: { url: 'https://x/c.png', width: 1200, height: 630, alt: 'Cover' } })
      .toContext()

    expect(ctx.metas).toContainEqual({ property: 'og:image', content: 'https://x/c.png' })
    expect(ctx.metas).toContainEqual({ property: 'og:image:width', content: '1200' })
    expect(ctx.metas).toContainEqual({ property: 'og:image:height', content: '630' })
    expect(ctx.metas).toContainEqual({ property: 'og:image:alt', content: 'Cover' })
  })
})

describe('HeadManager — Twitter, robots, jsonLd', () => {
  it('emits twitter:* name metas', () => {
    const ctx = createHead()
      .title('T')
      .twitter({ card: 'summary_large_image', site: '@stonejs', image: 'https://x/i.png' })
      .toContext()

    expect(ctx.metas).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' })
    expect(ctx.metas).toContainEqual({ name: 'twitter:site', content: '@stonejs' })
    expect(ctx.metas).toContainEqual({ name: 'twitter:title', content: 'T' })
    expect(ctx.metas).toContainEqual({ name: 'twitter:image', content: 'https://x/i.png' })
  })

  it('serializes robots directives', () => {
    const ctx = createHead().robots({ index: true, follow: false, maxImagePreview: 'large' }).toContext()
    expect(ctx.metas).toContainEqual({ name: 'robots', content: 'index, nofollow, max-image-preview:large' })
  })

  it('collects jsonLd blocks', () => {
    const ctx = createHead()
      .jsonLd({ '@type': 'Article', headline: 'H' })
      .toContext()
    expect(ctx.jsonLd).toEqual([{ '@type': 'Article', headline: 'H' }])
  })
})

describe('HeadManager — merge (hierarchical heads)', () => {
  it('merges layout head with page head, page wins on scalars, metas dedupe', () => {
    const layout = createHead().title('Site').meta({ name: 'theme-color', content: '#000' })
    const page = createHead().title('Page').og({ type: 'website' })

    const ctx = layout.merge(page).toContext()

    expect(ctx.title).toBe('Page')
    expect(ctx.metas).toContainEqual({ name: 'theme-color', content: '#000' })
    expect(ctx.metas).toContainEqual({ property: 'og:type', content: 'website' })
  })

  it('accepts a plain HeadContext in merge', () => {
    const ctx = createHead().merge({ title: 'X', metas: [{ name: 'a', content: 'b' }] }).toContext()
    expect(ctx.title).toBe('X')
    expect(ctx.metas).toContainEqual({ name: 'a', content: 'b' })
  })
})

describe('HeadManager — serialization integration', () => {
  it('produces SSR-safe HTML including og, jsonLd, base', () => {
    const ctx = createHead()
      .title('Post')
      .base('/app/')
      .og({ type: 'article', image: 'https://x/c.png' })
      .jsonLd({ '@context': 'https://schema.org', '@type': 'Article', headline: '</script>' })
      .toContext()

    const html = serializeHead(ctx)

    expect(html).toContain('<title>Post</title>')
    expect(html).toContain('<base href="/app/">')
    expect(html).toContain('<meta property="og:type" content="article">')
    expect(html).toContain('application/ld+json')
    // JSON-LD payload cannot break out of the script tag.
    expect(html.match(/<\/script>/g)).toHaveLength(1)
  })
})

describe('defineHead (imperative parity)', () => {
  it('returns the head context as-is', () => {
    const ctx = { title: 'X' }
    expect(defineHead(ctx)).toBe(ctx)
  })
})

describe('HeadManager class', () => {
  it('is constructible directly and seeded from an initial context', () => {
    const mgr = new HeadManager({ title: 'seed' })
    expect(mgr.toContext().title).toBe('seed')
  })
})

describe('HeadManager: links, scripts and styles', () => {
  it('adds a theme color, and replaces it rather than stacking a second one', () => {
    const ctx = createHead().themeColor('#111').themeColor('#222').toContext()

    expect(ctx.metas?.filter((m) => m.name === 'theme-color')).toEqual([{ name: 'theme-color', content: '#222' }])
  })

  it('preloads a resource, with or without an `as`, and with another relationship', () => {
    const ctx = createHead()
      .preload('/font.woff2', 'font')
      .preload('/next.js', undefined, 'prefetch')
      .preload('/app.js', 'script', 'modulepreload')
      .toContext()

    expect(ctx.links).toEqual([
      { rel: 'preload', href: '/font.woff2', as: 'font' },
      { rel: 'prefetch', href: '/next.js' },
      { rel: 'modulepreload', href: '/app.js', as: 'script' }
    ])
  })

  it('adds stylesheet and alternate links with their extra attributes', () => {
    const ctx = createHead()
      .stylesheet('/a.css')
      .stylesheet('/print.css', { media: 'print' })
      .alternate('/fr', { hreflang: 'fr' })
      .alternate('/feed.xml')
      .toContext()

    expect(ctx.links).toEqual([
      { rel: 'stylesheet', href: '/a.css' },
      { rel: 'stylesheet', href: '/print.css', media: 'print' },
      { rel: 'alternate', href: '/fr', hreflang: 'fr' },
      { rel: 'alternate', href: '/feed.xml' }
    ])
  })

  it('never lists the same link twice', () => {
    const ctx = createHead().stylesheet('/a.css').stylesheet('/a.css').canonical('/x').canonical('/x').toContext()

    expect(ctx.links).toHaveLength(2)
  })

  it('collects scripts and inline styles in the order they were added', () => {
    const ctx = createHead()
      .script({ src: '/a.js', defer: true })
      .script({ content: 'window.ready = true' })
      .style('body { margin: 0 }')
      .style('@media print { a { color: #000 } }', { media: 'print' })
      .toContext()

    expect(ctx.scripts).toEqual([{ src: '/a.js', defer: true }, { content: 'window.ready = true' }])
    expect(ctx.styles).toEqual([
      { content: 'body { margin: 0 }' },
      { content: '@media print { a { color: #000 } }', media: 'print' }
    ])
  })

  it('sets the base element with or without a target', () => {
    expect(createHead().base('/app/').toContext().base).toEqual({ href: '/app/' })
    expect(createHead().base('/app/', '_blank').toContext().base).toEqual({ href: '/app/', target: '_blank' })
  })

  it('sets and extends the attributes of the html and body elements', () => {
    const ctx = createHead()
      .htmlAttributes({ lang: 'en' })
      .htmlAttributes({ dir: 'ltr' })
      .bodyAttributes({ class: 'dark' })
      .bodyAttributes({ id: 'app' })
      .toContext()

    expect(ctx.htmlAttributes).toEqual({ lang: 'en', dir: 'ltr' })
    expect(ctx.bodyAttributes).toEqual({ class: 'dark', id: 'app' })
  })
})

describe('HeadManager: robots, Open Graph and Twitter, in full', () => {
  it('writes every robots directive it knows, in a stable order', () => {
    const ctx = createHead()
      .robots({ index: false, follow: true, noarchive: true, nosnippet: true, maxSnippet: 120, maxImagePreview: 'none' })
      .toContext()

    expect(ctx.metas).toContainEqual({
      name: 'robots',
      content: 'noindex, follow, noarchive, nosnippet, max-snippet:120, max-image-preview:none'
    })
  })

  it('writes an empty robots directive when none is given', () => {
    expect(createHead().robots({}).toContext().metas).toContainEqual({ name: 'robots', content: '' })
  })

  it('writes the Open Graph tags an author can set, from a plain image url or a typed one', () => {
    const plain = createHead().og({ title: 'T', description: 'D', locale: 'fr_FR', image: 'https://x/c.png' }).toContext()

    expect(plain.metas).toContainEqual({ property: 'og:title', content: 'T' })
    expect(plain.metas).toContainEqual({ property: 'og:description', content: 'D' })
    expect(plain.metas).toContainEqual({ property: 'og:locale', content: 'fr_FR' })
    expect(plain.metas).toContainEqual({ property: 'og:image', content: 'https://x/c.png' })

    const typed = createHead().og({ image: { url: 'https://x/c.jpg', type: 'image/jpeg' } }).toContext()

    expect(typed.metas).toContainEqual({ property: 'og:image', content: 'https://x/c.jpg' })
    expect(typed.metas).toContainEqual({ property: 'og:image:type', content: 'image/jpeg' })
    expect(typed.metas?.some((m) => m.property === 'og:image:width')).toBe(false)
  })

  it('writes no Open Graph title or description when the page has none and none is given', () => {
    expect(createHead().og({ type: 'website' }).toContext().metas).toEqual([{ property: 'og:type', content: 'website' }])
  })

  it('defaults the Twitter card, and carries the creator, description and image alt', () => {
    const ctx = createHead()
      .description('A page')
      .twitter({ creator: '@mrstone', imageAlt: 'Cover' })
      .toContext()

    expect(ctx.metas).toContainEqual({ name: 'twitter:card', content: 'summary_large_image' })
    expect(ctx.metas).toContainEqual({ name: 'twitter:creator', content: '@mrstone' })
    expect(ctx.metas).toContainEqual({ name: 'twitter:description', content: 'A page' })
    expect(ctx.metas).toContainEqual({ name: 'twitter:image:alt', content: 'Cover' })
    expect(ctx.metas?.some((m) => m.name === 'twitter:title')).toBe(false)
  })
})

describe('HeadManager: merging everything a head can hold', () => {
  it('carries the template, description, base, scripts, styles, json-ld and attributes of the head merged in', () => {
    const layout = createHead().htmlAttributes({ lang: 'en' }).bodyAttributes({ class: 'layout' }).script({ src: '/layout.js' })
    const page = createHead()
      .title('Page')
      .titleTemplate('%s | Site')
      .description('A page')
      .base('/p/')
      .script({ src: '/page.js' })
      .style('p { margin: 0 }')
      .jsonLd({ '@type': 'WebPage' })
      .htmlAttributes({ dir: 'ltr' })
      .bodyAttributes({ id: 'page' })

    const ctx = layout.merge(page).toContext()

    expect(ctx.title).toBe('Page | Site')
    expect(ctx.description).toBe('A page')
    expect(ctx.base).toEqual({ href: '/p/' })
    expect(ctx.scripts).toEqual([{ src: '/layout.js' }, { src: '/page.js' }])
    expect(ctx.styles).toEqual([{ content: 'p { margin: 0 }' }])
    expect(ctx.jsonLd).toEqual([{ '@type': 'WebPage' }])
    expect(ctx.htmlAttributes).toEqual({ lang: 'en', dir: 'ltr' })
    expect(ctx.bodyAttributes).toEqual({ class: 'layout', id: 'page' })
  })

  it('carries the links of the head merged in, without listing one twice', () => {
    const layout = createHead().stylesheet('/site.css').canonical('/')
    const page = createHead().stylesheet('/site.css').canonical('/page')

    const ctx = layout.merge(page).toContext()

    expect(ctx.links).toEqual([
      { rel: 'stylesheet', href: '/site.css' },
      { rel: 'canonical', href: '/' },
      { rel: 'canonical', href: '/page' }
    ])
  })

  it('keeps the title template of a plain context until the title is read', () => {
    const ctx = createHead().title('Page').merge({ titleTemplate: '%s | Site' }).toContext()

    expect(ctx.title).toBe('Page | Site')
  })

  it('merges an empty head as a no-op', () => {
    const ctx = createHead().title('Kept').merge({}).toContext()

    expect(ctx.title).toBe('Kept')
  })
})

describe('HeadManager: what it does with what it is handed', () => {
  it('copies the seed context, so changing the manager never changes the caller\'s object', () => {
    const seed = { title: 'Seed', metas: [{ name: 'a', content: '1' }] }

    createHead(seed).title('Changed').meta({ name: 'b', content: '2' })

    expect(seed).toEqual({ title: 'Seed', metas: [{ name: 'a', content: '1' }] })
  })

  it('still copies a seed that cannot be structured-cloned, keeping what can be serialized', () => {
    const seed: any = { title: 'Seed', jsonLd: [{ '@type': 'Thing', toJSON: undefined, run: () => 'nope' }] }

    const ctx = createHead(seed).toContext()

    expect(ctx.title).toBe('Seed')
    expect(ctx.jsonLd).toEqual([{ '@type': 'Thing' }])
  })

  it('keys a meta by charset, property, name or http-equiv, and by its whole shape otherwise', () => {
    const ctx = createHead()
      .meta({ 'http-equiv': 'refresh', content: '5' })
      .meta({ 'http-equiv': 'refresh', content: '10' })
      .meta({ itemprop: 'name', content: 'a' })
      .meta({ itemprop: 'name', content: 'a' })
      .meta({ itemprop: 'name', content: 'b' })
      .toContext()

    expect(ctx.metas).toEqual([
      { 'http-equiv': 'refresh', content: '10' },
      { itemprop: 'name', content: 'a' },
      { itemprop: 'name', content: 'b' }
    ])
  })

  it('drops empty collections from the final context', () => {
    const ctx = createHead().title('Only a title').toContext()

    expect(ctx.metas).toBeUndefined()
    expect(ctx.links).toBeUndefined()
    expect(ctx.scripts).toBeUndefined()
    expect(ctx.styles).toBeUndefined()
    expect(ctx.jsonLd).toBeUndefined()
  })
})

describe('HeadManager: html and body attributes across nested heads', () => {
  it('combines the class tokens of a parent and a child head, parent first, each token once', () => {
    const layout = createHead().bodyAttributes({ class: 'site wide' }).htmlAttributes({ class: 'js' })
    const page = createHead().bodyAttributes({ class: 'wide post' }).htmlAttributes({ class: 'js  article' })

    const ctx = layout.merge(page).toContext()

    expect(ctx.bodyAttributes).toEqual({ class: 'site wide post' })
    expect(ctx.htmlAttributes).toEqual({ class: 'js article' })
  })

  it('combines the class of every level of a chain, in the order they are merged', () => {
    const ctx = createHead().bodyAttributes({ class: 'a' })
      .merge(createHead().bodyAttributes({ class: 'b' }))
      .merge(createHead().bodyAttributes({ class: 'c a' }))
      .toContext()

    expect(ctx.bodyAttributes).toEqual({ class: 'a b c' })
  })

  it('lets the innermost head win for every other attribute, by name, whatever the case', () => {
    const layout = createHead().htmlAttributes({ lang: 'en', dir: 'ltr' })
    const page = createHead().htmlAttributes({ LANG: 'fr' })

    const attributes = layout.merge(page).toContext().htmlAttributes as Record<string, string>

    expect(Object.keys(attributes)).toHaveLength(2)
    expect(attributes.LANG).toBe('fr')
    expect(attributes.dir).toBe('ltr')
  })

  it('keeps the position of an attribute a child head overrides', () => {
    const ctx = createHead().htmlAttributes({ lang: 'en', dir: 'ltr' }).merge(createHead().htmlAttributes({ lang: 'fr' })).toContext()
    expect(Object.keys(ctx.htmlAttributes as object)).toEqual(['lang', 'dir'])
  })

  it('keeps the value of the parent when the child has none (undefined or null)', () => {
    const layout = createHead().htmlAttributes({ lang: 'en' }).bodyAttributes({ class: 'site' })
    const page = createHead({ htmlAttributes: { lang: undefined }, bodyAttributes: { class: null } } as any)

    const ctx = layout.merge(page).toContext()

    expect(ctx.htmlAttributes).toEqual({ lang: 'en' })
    expect(ctx.bodyAttributes).toEqual({ class: 'site' })
  })

  it('does not record an attribute that is set to undefined or null', () => {
    const ctx = createHead().htmlAttributes({ lang: undefined, dir: null, id: 'x' }).toContext()
    expect(ctx.htmlAttributes).toEqual({ id: 'x' })
  })

  it('also combines the class of two calls on the same head', () => {
    const ctx = createHead().bodyAttributes({ class: 'dark' }).bodyAttributes({ class: 'wide' }).bodyAttributes({ id: 'app' }).toContext()
    expect(ctx.bodyAttributes).toEqual({ class: 'dark wide', id: 'app' })
  })

  it('combines with the class of a seed context', () => {
    const ctx = createHead({ bodyAttributes: { class: 'seed' } }).bodyAttributes({ class: 'more' }).toContext()
    expect(ctx.bodyAttributes).toEqual({ class: 'seed more' })
  })

  it('never changes the context it merges in, nor the one it was seeded with', () => {
    const seed = { bodyAttributes: { class: 'a' } }
    const other = { bodyAttributes: { class: 'b' } }

    createHead(seed).merge(other).toContext()

    expect(seed).toEqual({ bodyAttributes: { class: 'a' } })
    expect(other).toEqual({ bodyAttributes: { class: 'b' } })
  })

  it('renders on the server to the template tokens, then the layout, then the page', () => {
    const head = createHead().bodyAttributes({ class: 'layout' }).merge(createHead().bodyAttributes({ class: 'page' })).toContext()
    const html = applyHeadToHtml(head, '<html><head><!--app-head--></head><body class="app"></body></html>')

    expect(html).toContain('<body class="app layout page">')
  })
})

describe('HeadManager: attributes of a head that names one thing twice', () => {
  it('merges two spellings of one name in the seed the same way, the later standing for the inner head', () => {
    const ctx = createHead({ htmlAttributes: { lang: 'en', LANG: 'fr' }, bodyAttributes: { class: 'a', CLASS: 'b' } })
      .htmlAttributes({ dir: 'ltr' })
      .bodyAttributes({ id: 'x' })
      .toContext()

    expect(ctx.htmlAttributes).toEqual({ LANG: 'fr', dir: 'ltr' })
    expect(ctx.bodyAttributes).toEqual({ CLASS: 'a b', id: 'x' })
  })

  it('takes the class of a head after an outer class that had no value', () => {
    const ctx = createHead({ bodyAttributes: { class: undefined } } as any).bodyAttributes({ class: 'a' }).toContext()
    expect(ctx.bodyAttributes).toEqual({ class: 'a' })
  })
})
