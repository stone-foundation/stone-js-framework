// @vitest-environment jsdom

import { applyHeadToDocument, applyJsonLd, applyLink, applyMeta, applyScript, applyStyle, STONE_HEAD_ATTR } from '../src/dom'
import { HeadContext } from '../src/declarations'
import { createHead } from '../src/head-manager'
import { serializeHead } from '../src/head'

const newDocument = (): Document => globalThis.document.implementation.createHTMLDocument('Test')

/** How many mutations of any kind (attributes, children, text) an action makes inside an element. */
function mutationsIn (el: Node, action: () => void): number {
  const observer = new MutationObserver(() => {})
  observer.observe(el, { attributes: true, childList: true, characterData: true, subtree: true })
  action()
  const count = observer.takeRecords().length
  observer.disconnect()
  return count
}

/** The elements of a head as markup, without the marker Stone.js adds, in a stable order. */
function headMarkup (doc: Document): string[] {
  return [...doc.head.children]
    .filter(el => el.tagName !== 'TITLE')
    .map(el => el.outerHTML.replace(` ${STONE_HEAD_ATTR}=""`, '').replace(` ${STONE_HEAD_ATTR}="true"`, ''))
    .sort()
}

/** What the server writes for a head, parsed the way a browser parses it. */
function served (head: Parameters<typeof serializeHead>[0]): Document {
  return new DOMParser().parseFromString(`<!doctype html><html><head>${serializeHead(head)}</head><body></body></html>`, 'text/html')
}

describe('an inline script puts its content in its text, as the server does', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
  })

  it('writes the content as the text of the script, never as an attribute', () => {
    applyHeadToDocument(doc, { scripts: [{ type: 'application/ld+json', content: '{"@type":"Thing"}' }] })

    const script = doc.head.querySelector('script') as HTMLScriptElement
    expect(script.textContent).toBe('{"@type":"Thing"}')
    expect(script.getAttribute('type')).toBe('application/ld+json')
    expect(script.hasAttribute('content')).toBe(false)
    expect(script.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('keeps markup in the content as text', () => {
    const content = '</script><img src=x onerror="alert(1)"><b>x</b>'
    applyHeadToDocument(doc, { scripts: [{ type: 'application/json', content }] })

    const script = doc.head.querySelector('script') as HTMLScriptElement
    expect(script.textContent).toBe(content)
    expect(script.children).toHaveLength(0)
    expect(doc.querySelector('img')).toBeNull()
  })

  it('sets the text before the script reaches the document, so it is there when a browser runs it', () => {
    let textAtInsertion: string | null = null
    const append = doc.head.appendChild.bind(doc.head)
    vi.spyOn(doc.head, 'appendChild').mockImplementation(((node: Node) => {
      textAtInsertion = node.textContent
      return append(node)
    }) as any)

    applyHeadToDocument(doc, { scripts: [{ content: 'window.ready = true' }] })

    expect(textAtInsertion).toBe('window.ready = true')
  })

  it('does not duplicate a descriptor that is applied again, and writes nothing for it', () => {
    const head = { scripts: [{ type: 'application/ld+json', content: '{"a":1}', id: 'seo' }] }
    applyHeadToDocument(doc, head)

    expect(mutationsIn(doc.head, () => applyHeadToDocument(doc, head))).toBe(0)
    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
  })

  it('updates the text of the script when the content changes, on the same element', () => {
    applyHeadToDocument(doc, { scripts: [{ type: 'application/ld+json', content: '{"a":1}' }] })
    const script = doc.head.querySelector('script')

    applyHeadToDocument(doc, { scripts: [{ type: 'application/ld+json', content: '{"a":2}' }] })

    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
    expect(doc.head.querySelector('script')).toBe(script)
    expect(script?.textContent).toBe('{"a":2}')
  })

  it('treats scripts of a different shape as different scripts', () => {
    applyHeadToDocument(doc, {
      scripts: [
        { type: 'application/ld+json', content: '{"a":1}' },
        { type: 'application/json', content: '{"b":2}' },
        { content: 'one()' },
        { content: 'two()', defer: true }
      ]
    })

    expect([...doc.head.querySelectorAll('script')].map(s => s.textContent)).toEqual(['{"a":1}', '{"b":2}', 'one()', 'two()'])
  })

  it('keeps several scripts of one shape in a head apart, and updates them in order', () => {
    applyHeadToDocument(doc, { scripts: [{ type: 'application/ld+json', content: 'A1' }, { type: 'application/ld+json', content: 'A2' }] })
    const [first, second] = [...doc.head.querySelectorAll('script')]

    applyHeadToDocument(doc, { scripts: [{ type: 'application/ld+json', content: 'B1' }, { type: 'application/ld+json', content: 'B2' }] })

    const scripts = [...doc.head.querySelectorAll('script')]
    expect(scripts[0]).toBe(first)
    expect(scripts[1]).toBe(second)
    expect([first.textContent, second.textContent]).toEqual(['B1', 'B2'])
  })

  it('applies one descriptor on its own with applyScript', () => {
    applyScript(doc, { content: 'run()' })
    applyScript(doc, { content: 'run()' })
    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
    expect(doc.head.querySelector('script')?.textContent).toBe('run()')
  })

  it('writes the text of a script that also has a src, as the server does, and leaves one without content empty', () => {
    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', async: true }, { src: '/b.js', content: 'boot()' }] })

    expect(doc.head.querySelector('script[src="/a.js"]')?.textContent).toBe('')
    expect(doc.head.querySelector('script[src="/b.js"]')?.textContent).toBe('boot()')
    expect(doc.head.querySelector('script[src="/b.js"]')?.hasAttribute('content')).toBe(false)
  })

  it('leaves a src script untouched when it is applied again unchanged, and updates its attributes as before', () => {
    const head = { scripts: [{ src: '/a.js', defer: true }] }
    applyHeadToDocument(doc, head)
    expect(mutationsIn(doc.head, () => applyHeadToDocument(doc, head))).toBe(0)

    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', defer: false, type: 'module' }] })
    const script = doc.head.querySelector('script') as HTMLScriptElement
    expect(script.hasAttribute('defer')).toBe(false)
    expect(script.getAttribute('type')).toBe('module')
  })

  it('writes a missing content as no text', () => {
    applyHeadToDocument(doc, { scripts: [{ type: 'module', content: undefined, defer: true }] })
    applyHeadToDocument(doc, { scripts: [{ type: 'module', content: null as any, defer: true }] })

    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
    expect(doc.head.querySelector('script')?.textContent).toBe('')
  })

  it('does not take the JSON-LD blocks of the head for scripts, nor the other way round', () => {
    const head = { jsonLd: [{ a: 1 }], scripts: [{ type: 'application/ld+json', content: '{"b":2}' }] }
    applyHeadToDocument(doc, head)
    applyHeadToDocument(doc, head)

    expect([...doc.head.querySelectorAll('script')].map(s => s.textContent).sort()).toEqual(['{"a":1}', '{"b":2}'])
  })
})

describe('a JSON-LD block is not added again when it is applied again', () => {
  it('adds a block once, and a different block next to it', () => {
    const doc = newDocument()
    applyJsonLd(doc, { a: 1 })
    applyJsonLd(doc, { a: 1 })
    expect(doc.head.querySelectorAll('script[type="application/ld+json"]')).toHaveLength(1)

    applyJsonLd(doc, { a: 2 })
    expect([...doc.head.querySelectorAll('script')].map(s => s.textContent)).toEqual(['{"a":1}', '{"a":2}'])
  })

  it('does not pile blocks up as a head is applied on every navigation', () => {
    const doc = newDocument()
    const head = { jsonLd: [{ '@type': 'Article' }] }
    applyHeadToDocument(doc, head)
    applyHeadToDocument(doc, head)
    applyHeadToDocument(doc, head)
    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
  })
})

describe('a meta carries every field the server writes, and a second head replaces the right element', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
  })

  it('writes the charset of the document, once', () => {
    applyHeadToDocument(doc, { metas: [{ charset: 'utf-8' } as any] })
    applyHeadToDocument(doc, { metas: [{ charset: 'utf-8' } as any] })
    expect(doc.head.querySelectorAll('meta[charset]')).toHaveLength(1)
    expect(doc.head.querySelector('meta[charset]')?.getAttribute('charset')).toBe('utf-8')
    expect(doc.head.querySelector('meta[charset]')?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('replaces the charset it wrote when another head names another one', () => {
    applyHeadToDocument(doc, { metas: [{ charset: 'utf-8' } as any] })
    applyHeadToDocument(doc, { metas: [{ charset: 'iso-8859-1' } as any] })

    expect(doc.head.querySelectorAll('meta[charset]')).toHaveLength(1)
    expect(doc.head.querySelector('meta[charset]')?.getAttribute('charset')).toBe('iso-8859-1')
  })

  it('never adds a second charset to a document whose template already has one, and leaves the template\'s alone', () => {
    doc.head.innerHTML = '<meta charset="utf-8">'

    applyHeadToDocument(doc, { metas: [{ charset: 'utf-8' } as any] })
    applyHeadToDocument(doc, { metas: [{ charset: 'windows-1252' } as any] })

    expect(doc.head.querySelectorAll('meta[charset]')).toHaveLength(1)
    expect(doc.head.querySelector('meta[charset]')?.getAttribute('charset')).toBe('utf-8')
    expect(doc.head.querySelector('meta[charset]')?.hasAttribute(STONE_HEAD_ATTR)).toBe(false)
  })

  it('identifies an http-equiv meta by its http-equiv', () => {
    applyHeadToDocument(doc, { metas: [{ 'http-equiv': 'refresh', content: '5' }, { 'http-equiv': 'content-security-policy', content: "default-src 'self'" }] as any })
    applyHeadToDocument(doc, { metas: [{ 'http-equiv': 'refresh', content: '10' }] as any })

    const metas = [...doc.head.querySelectorAll('meta')]
    expect(metas.map(m => [m.getAttribute('http-equiv'), m.getAttribute('content')])).toEqual([
      ['refresh', '10'],
      ['content-security-policy', "default-src 'self'"]
    ])
  })

  it('identifies a meta that has only an itemprop by its whole shape, as the server does', () => {
    const head = { metas: [{ itemprop: 'name', content: 'A' }, { itemprop: 'name', content: 'B' }] as any }
    applyHeadToDocument(doc, head)
    applyHeadToDocument(doc, head)

    expect([...doc.head.querySelectorAll('meta')].map(m => `${m.getAttribute('itemprop') ?? ''}=${m.getAttribute('content') ?? ''}`)).toEqual(['name=A', 'name=B'])
  })

  it('writes the other attributes of a name or property meta, and takes back the ones a later head leaves out', () => {
    applyHeadToDocument(doc, { metas: [{ name: 'theme-color', content: '#fff', media: '(prefers-color-scheme: light)', 'data-x': 1 }] as any })
    const meta = doc.head.querySelector('meta[name="theme-color"]') as HTMLMetaElement
    expect(meta.getAttribute('media')).toBe('(prefers-color-scheme: light)')
    expect(meta.getAttribute('data-x')).toBe('1')

    applyHeadToDocument(doc, { metas: [{ name: 'theme-color', content: '#000' }] })

    expect(doc.head.querySelectorAll('meta[name="theme-color"]')).toHaveLength(1)
    expect(meta.getAttribute('content')).toBe('#000')
    expect(meta.hasAttribute('media')).toBe(false)
    expect(meta.hasAttribute('data-x')).toBe(false)
    expect(meta.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('leaves a meta untouched when it is applied again unchanged, extra attributes included', () => {
    const head = { metas: [{ name: 'a', content: 'b', media: 'print', hidden: true, skip: undefined }] as any }
    applyHeadToDocument(doc, head)
    expect(mutationsIn(doc.head, () => applyHeadToDocument(doc, head))).toBe(0)
  })

  it('writes the attribute names the server would, and none it would drop', () => {
    applyHeadToDocument(doc, { metas: [{ name: 'x', content: 'y', 'data-a b"': 'z', '"<>': 'dropped' }] as any })

    const meta = doc.head.querySelector('meta') as HTMLMetaElement
    expect(meta.getAttribute('data-ab')).toBe('z')
    expect([...meta.attributes].map(a => a.name).sort()).toEqual(['content', 'data-ab', STONE_HEAD_ATTR, 'name'])
  })

  it('finds a meta whose name contains a quote', () => {
    const head = { metas: [{ name: 'a"b', content: 'x' }] }
    expect(() => applyHeadToDocument(doc, head)).not.toThrow()
    applyHeadToDocument(doc, { metas: [{ name: 'a"b', content: 'y' }] })

    expect(doc.head.querySelectorAll('meta')).toHaveLength(1)
    expect(doc.head.querySelector('meta')?.getAttribute('content')).toBe('y')
  })

  it('still ignores a meta that nothing identifies', () => {
    applyMeta(doc, { content: 'nobody' } as any)
    expect(doc.head.querySelectorAll('meta')).toHaveLength(0)
  })

  it('still finds a name before a property', () => {
    applyHeadToDocument(doc, { metas: [{ name: 'n', property: 'p', content: '1' }] as any })
    applyHeadToDocument(doc, { metas: [{ name: 'n', content: '2' }] })

    expect(doc.head.querySelectorAll('meta')).toHaveLength(1)
    expect(doc.head.querySelector('meta')?.getAttribute('content')).toBe('2')
  })
})

describe('the live head ends up as the server wrote it', () => {
  it('has the same elements, attributes and text for every kind of meta and script', () => {
    const head = {
      description: 'A page',
      metas: [
        { charset: 'utf-8' },
        { 'http-equiv': 'x-ua-compatible', content: 'ie=edge' },
        { itemprop: 'name', content: 'Item' },
        { name: 'viewport', content: 'width=device-width', 'data-a': 'b' },
        { property: 'og:title', content: 'Title', media: undefined, async: true },
        { name: 'theme-color', content: '#fff', media: '(prefers-color-scheme: dark)' }
      ],
      scripts: [
        { src: '/a.js', async: true, defer: false },
        { type: 'application/ld+json', content: '{"@type":"Thing"}' },
        { id: 'boot', content: 'window.x = 1' }
      ]
    } as any

    const doc = newDocument()
    applyHeadToDocument(doc, head)

    expect(headMarkup(doc)).toEqual(headMarkup(served(head)))
  })
})

describe('a head the server already wrote is not written a second time on the client', () => {
  const head = {
    description: 'A page',
    metas: [
      { charset: 'utf-8' },
      { name: 'viewport', content: 'width=device-width' },
      { 'http-equiv': 'x-ua-compatible', content: 'ie=edge' },
      { itemprop: 'name', content: 'Item' }
    ],
    links: [{ rel: 'canonical', href: '/page' }, { rel: 'preload', href: '/f.woff2', as: 'font', crossorigin: true }],
    styles: [{ content: 'body{margin:0}', type: 'text/css', media: 'screen' }],
    scripts: [
      { src: '/a.js', async: true },
      { type: 'application/ld+json', content: '{"@type":"Thing"}' },
      { content: 'window.once = (window.once ?? 0) + 1' },
      { content: 'window.once = (window.once ?? 0) + 1' }
    ],
    jsonLd: [{ '@type': 'Article', headline: 'a < b' }, { '@type': 'WebSite' }]
  } as any

  /** A document as the browser has it after a server render: the head in the markup, none of it marked. */
  const renderedDocument = (): Document => served(head)

  it('adds no element, and no script runs a second time, however often it is applied', () => {
    const doc = renderedDocument()
    const before = [...doc.head.children]
    const append = vi.spyOn(doc.head, 'appendChild')

    applyHeadToDocument(doc, head)
    applyHeadToDocument(doc, head)

    expect(append).not.toHaveBeenCalled()
    expect([...doc.head.children]).toEqual(before)
    expect([...doc.head.children].every((el, i) => el === before[i])).toBe(true)
  })

  it('marks what it took over as its own, so a later head can update it', () => {
    const doc = renderedDocument()
    applyHeadToDocument(doc, head)

    const unmarked = [...doc.head.children].filter(el => el.tagName !== 'TITLE' && !el.hasAttribute(STONE_HEAD_ATTR))
    // The charset is one per document: it is the document's, so it stays the template's.
    expect(unmarked.map(el => el.outerHTML)).toEqual(['<meta charset="utf-8">'])

    applyHeadToDocument(doc, { metas: [{ name: 'viewport', content: 'width=320' }], links: [{ rel: 'canonical', href: '/page', title: 'Page' }] })
    expect(doc.head.querySelectorAll('meta[name="viewport"]')).toHaveLength(1)
    expect(doc.head.querySelector('meta[name="viewport"]')?.getAttribute('content')).toBe('width=320')
    expect(doc.head.querySelector('link[rel="canonical"]')?.getAttribute('title')).toBe('Page')
  })

  it('ends up with the head the server wrote, nothing more', () => {
    const doc = renderedDocument()
    applyHeadToDocument(doc, head)
    expect(headMarkup(doc)).toEqual(headMarkup(served(head)))
  })

  it('does not take over an element of the template that differs in an attribute or in its text', () => {
    const doc = newDocument()
    doc.head.innerHTML = '<meta name="viewport" content="initial-scale=1"><script>one()</script><style>body{margin:1px}</style><link rel="canonical" href="/x" title="t">'

    applyHeadToDocument(doc, {
      metas: [{ name: 'viewport', content: 'width=device-width' }],
      scripts: [{ content: 'two()' }],
      styles: [{ content: 'body{margin:0}' }],
      links: [{ rel: 'canonical', href: '/x' }]
    })

    expect(doc.head.querySelectorAll('meta[name="viewport"]')).toHaveLength(2)
    expect(doc.head.querySelectorAll('script')).toHaveLength(2)
    expect(doc.head.querySelectorAll('style')).toHaveLength(2)
    expect(doc.head.querySelectorAll('link[rel="canonical"]')).toHaveLength(2)
    expect(doc.head.firstElementChild?.getAttribute('content')).toBe('initial-scale=1')
    expect(doc.head.firstElementChild?.hasAttribute(STONE_HEAD_ATTR)).toBe(false)
  })

  it('takes over one server-written script for each identical descriptor, never the same one twice', () => {
    const doc = newDocument()
    doc.head.innerHTML = '<script>tick()</script><script>tick()</script>'
    const [first, second] = [...doc.head.querySelectorAll('script')]

    applyHeadToDocument(doc, { scripts: [{ content: 'tick()' }, { content: 'tick()' }, { content: 'tick()' }] })

    const scripts = [...doc.head.querySelectorAll('script')]
    expect(scripts).toHaveLength(3)
    expect(scripts[0]).toBe(first)
    expect(scripts[1]).toBe(second)
  })

  it('takes over a JSON-LD block whose text holds a character the server writes escaped', () => {
    const doc = newDocument()
    doc.head.innerHTML = '<script type="application/ld+json">{"x":"a \\u003C b"}</script>'

    applyJsonLd(doc, { x: 'a < b' })

    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
    expect(doc.head.querySelector('script')?.getAttribute(STONE_HEAD_ATTR)).toBe('true')
  })
})

describe('a style carries every attribute the server writes, and is updated in place', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
  })

  it('writes the attributes of the descriptor, named and valued as the server does', () => {
    applyHeadToDocument(doc, { styles: [{ content: 'a{color:red}', nonce: 'n1', id: 'critical', media: 'print', 'data-a b': 'x', hidden: true, title: undefined, '"<>': 'dropped' }] as any })

    const style = doc.head.querySelector('style') as HTMLStyleElement
    expect(style.textContent).toBe('a{color:red}')
    expect(style.getAttribute('nonce')).toBe('n1')
    expect(style.id).toBe('critical')
    expect(style.getAttribute('media')).toBe('print')
    expect(style.getAttribute('data-ab')).toBe('x')
    expect(style.getAttribute('hidden')).toBe('')
    expect(style.hasAttribute('title')).toBe(false)
    expect(style.hasAttribute('content')).toBe(false)
    expect(style.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('ends up with the very element the server writes', () => {
    const head = { styles: [{ content: 'a{color:red}', nonce: 'n1', type: 'text/css', media: 'screen', 'data-x': 1 }, { content: 'b{}' }] } as any
    const live = newDocument()
    applyHeadToDocument(live, head)
    expect(headMarkup(live)).toEqual(headMarkup(served(head)))
  })

  it('leaves a style untouched when it is applied again unchanged', () => {
    const head = { styles: [{ content: 'a{}', nonce: 'n1' }] } as any
    applyHeadToDocument(doc, head)
    expect(mutationsIn(doc.head, () => applyHeadToDocument(doc, head))).toBe(0)
  })

  it('updates the style of the same content in place: attributes changed, attributes left out removed', () => {
    applyHeadToDocument(doc, { styles: [{ content: 'a{}', media: 'print', nonce: 'n1' }] as any })
    const style = doc.head.querySelector('style')

    applyHeadToDocument(doc, { styles: [{ content: 'a{}', media: 'screen', id: 'x' }] as any })

    expect(doc.head.querySelectorAll('style')).toHaveLength(1)
    expect(doc.head.querySelector('style')).toBe(style)
    expect(style?.getAttribute('media')).toBe('screen')
    expect(style?.id).toBe('x')
    expect(style?.hasAttribute('nonce')).toBe(false)
    expect(style?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('keeps styles of different content apart, and writes a missing content as no text', () => {
    applyStyle(doc, { content: 'a{}' })
    applyStyle(doc, { content: 'b{}' })
    applyStyle(doc, { content: undefined as any })
    applyStyle(doc, { content: undefined as any })

    expect([...doc.head.querySelectorAll('style')].map(s => s.textContent)).toEqual(['a{}', 'b{}', ''])
  })

  it('takes over a server-written style that has more than a type and a media', () => {
    const live = served({ styles: [{ content: 'a{}', nonce: 'n1', id: 'critical' }] as any })
    const style = live.head.querySelector('style')

    applyHeadToDocument(live, { styles: [{ content: 'a{}', nonce: 'n1', id: 'critical' }] as any })

    expect(live.head.querySelectorAll('style')).toHaveLength(1)
    expect(live.head.querySelector('style')).toBe(style)
    expect(style?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })
})

describe('the base of the document is applied as the server writes it', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
  })

  it('writes one <base> with the href and the target', () => {
    applyHeadToDocument(doc, { base: { href: '/app/', target: '_blank' } })
    applyHeadToDocument(doc, { base: { href: '/app/', target: '_blank' } })

    expect(doc.head.querySelectorAll('base')).toHaveLength(1)
    const base = doc.head.querySelector('base') as HTMLBaseElement
    expect(base.getAttribute('href')).toBe('/app/')
    expect(base.getAttribute('target')).toBe('_blank')
    expect(base.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('writes no target when there is none, and ends up with the element the server writes', () => {
    const head = { base: { href: '/app/' } }
    applyHeadToDocument(doc, head)

    expect(doc.head.querySelector('base')?.hasAttribute('target')).toBe(false)
    expect(headMarkup(doc)).toEqual(headMarkup(served(head)))
  })

  it('updates the base it wrote when another head names another one, and drops a target left out', () => {
    applyHeadToDocument(doc, { base: { href: '/a/', target: '_blank' } })
    const base = doc.head.querySelector('base')

    applyHeadToDocument(doc, { base: { href: '/b/' } })

    expect(doc.head.querySelectorAll('base')).toHaveLength(1)
    expect(doc.head.querySelector('base')).toBe(base)
    expect(base?.getAttribute('href')).toBe('/b/')
    expect(base?.hasAttribute('target')).toBe(false)
  })

  it('leaves a <base> of the template alone, and adds no second one', () => {
    doc.head.innerHTML = '<base href="/template/" target="_self">'

    applyHeadToDocument(doc, { base: { href: '/page/', target: '_blank' } })
    applyHeadToDocument(doc, { base: { href: '/other/' } })

    expect(doc.head.querySelectorAll('base')).toHaveLength(1)
    expect(doc.head.querySelector('base')?.getAttribute('href')).toBe('/template/')
    expect(doc.head.querySelector('base')?.getAttribute('target')).toBe('_self')
    expect(doc.head.querySelector('base')?.hasAttribute(STONE_HEAD_ATTR)).toBe(false)
  })

  it('takes over the <base> the server wrote for this very head, so a later head can update it', () => {
    const live = served({ base: { href: '/app/', target: '_blank' } })
    const base = live.head.querySelector('base')

    applyHeadToDocument(live, { base: { href: '/app/', target: '_blank' } })
    expect(base?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)

    applyHeadToDocument(live, { base: { href: '/next/' } })
    expect(live.head.querySelectorAll('base')).toHaveLength(1)
    expect(base?.getAttribute('href')).toBe('/next/')
  })

  it('writes nothing for a base without an href, as the server does', () => {
    applyHeadToDocument(doc, { base: { target: '_blank' } })
    applyHeadToDocument(doc, { base: {} })
    expect(doc.head.querySelectorAll('base')).toHaveLength(0)
  })
})

describe('a meta descriptor needs no content when it is a charset, an http-equiv or an itemprop', () => {
  it('types a head whose metas have no content, and builds it without a cast', () => {
    const head: HeadContext = {
      metas: [{ charset: 'utf-8' }, { 'http-equiv': 'refresh', content: '5' }, { itemprop: 'name', content: 'Item' }, { name: 'robots', content: 'noindex' }]
    }
    const built = createHead().charset().meta({ 'http-equiv': 'refresh', content: '5' }).meta({ itemprop: 'name' }).toContext()

    const doc = newDocument()
    applyHeadToDocument(doc, head)

    expect(doc.head.querySelectorAll('meta')).toHaveLength(4)
    expect(built.metas).toEqual([{ charset: 'utf-8' }, { 'http-equiv': 'refresh', content: '5' }, { itemprop: 'name' }])
  })

  it('applies a meta that has no content at all', () => {
    const doc = newDocument()
    applyMeta(doc, { itemprop: 'isFamilyFriendly' })
    expect(doc.head.querySelector('meta')?.hasAttribute('content')).toBe(false)
  })
})

describe('a link is found by walking the links, not by a selector built from its values', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
  })

  it('applies a link whose rel or href holds a quote, once', () => {
    const head = { links: [{ rel: 'alt"ernate', href: '/a"b?x=1' }] }
    expect(() => applyHeadToDocument(doc, head)).not.toThrow()
    applyHeadToDocument(doc, head)

    expect(doc.head.querySelectorAll('link')).toHaveLength(1)
  })

  it('updates the link of the same rel and href in place, and removes attributes the later descriptor leaves out', () => {
    applyLink(doc, { rel: 'icon', href: '/i.ico', type: 'image/png', sizes: '32x32', crossorigin: true } as any)
    const link = doc.head.querySelector('link')

    applyLink(doc, { rel: 'icon', href: '/i.ico', sizes: '16x16' } as any)

    expect(doc.head.querySelectorAll('link')).toHaveLength(1)
    expect(doc.head.querySelector('link')).toBe(link)
    expect(link?.getAttribute('sizes')).toBe('16x16')
    expect(link?.hasAttribute('type')).toBe(false)
    expect(link?.hasAttribute('crossorigin')).toBe(false)
    expect(link?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
  })

  it('never touches a link of the template, even one with the same rel and href', () => {
    doc.head.innerHTML = '<link rel="icon" href="/i.ico" type="image/svg+xml" sizes="any">'

    applyHeadToDocument(doc, { links: [{ rel: 'icon', href: '/i.ico', type: 'image/png' }] })
    applyHeadToDocument(doc, { links: [{ rel: 'icon', href: '/i.ico' }] })

    const template = doc.head.firstElementChild as Element
    expect(template.outerHTML).toBe('<link rel="icon" href="/i.ico" type="image/svg+xml" sizes="any">')
    expect(doc.head.querySelectorAll('link')).toHaveLength(2)
  })
})

describe('a script is updated in place, attributes the later descriptor leaves out removed', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
  })

  it('removes the attributes of a src script the next head no longer names, and keeps its marker', () => {
    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', async: true, type: 'module', crossorigin: 'anonymous' }] })
    const script = doc.head.querySelector('script')

    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', defer: true }] })

    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
    expect(doc.head.querySelector('script')).toBe(script)
    expect([...(script as Element).attributes].map(a => a.name).sort()).toEqual([STONE_HEAD_ATTR, 'defer', 'src'])
  })

  it('does not take the text of a src script away when the descriptor has no content', () => {
    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', content: 'boot()' }] })
    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', content: 'boot()', async: true }] })
    expect(doc.head.querySelector('script')?.textContent).toBe('boot()')
  })

  it('never touches a script of the template, even one with the same src', () => {
    doc.head.innerHTML = '<script src="/a.js" defer></script>'

    applyHeadToDocument(doc, { scripts: [{ src: '/a.js', async: true }] })
    applyHeadToDocument(doc, { scripts: [{ src: '/a.js' }] })

    expect(doc.head.firstElementChild?.outerHTML).toBe('<script src="/a.js" defer=""></script>')
    expect(doc.head.querySelectorAll('script')).toHaveLength(2)
  })
})
