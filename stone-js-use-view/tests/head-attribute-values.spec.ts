// @vitest-environment jsdom

import { applyElementAttributes, applyHeadToDocument, applyHeadToHtml } from '../src/dom'
import { createHead } from '../src/head-manager'
import { serializeAttributes, serializeHead } from '../src/head'

const template = (open = '<html>', body = '<body>'): string =>
  `<!doctype html>${open}<head><!--app-head--></head>${body}</body></html>`

const newDocument = (): Document => globalThis.document.implementation.createHTMLDocument('Test')

/** The class tokens of an element, in the order the element lists them. */
const classes = (el: Element): string[] => [...el.classList]

/** How many attribute mutations an action makes on an element. */
function mutationsOf (el: Element, action: () => void): number {
  const observer = new MutationObserver(() => {})
  observer.observe(el, { attributes: true })
  action()
  const count = observer.takeRecords().length
  observer.disconnect()
  return count
}

describe('an attribute without a value is left out, never written as the word "undefined"', () => {
  describe('serializeAttributes', () => {
    it('omits an undefined or null value and keeps every other value as it was', () => {
      expect(serializeAttributes({ lang: undefined, dir: null, id: 'a', tab: 0, empty: '', n: 12 } as any))
        .toBe(' id="a" tab="0" empty="" n="12"')
    })

    it('writes nothing when every value is missing', () => {
      expect(serializeAttributes({ lang: undefined, dir: null } as any)).toBe('')
    })

    it('still writes a boolean as the string it names, as html and body attributes always have (aria-hidden, data-*)', () => {
      expect(serializeAttributes({ 'aria-hidden': true, 'data-off': false } as any)).toBe(' aria-hidden="true" data-off="false"')
    })
  })

  describe('<html> and <body> of an HTML string', () => {
    it('keeps the template value when the head value is undefined or null', () => {
      const result = applyHeadToHtml(
        { htmlAttributes: { lang: undefined, dir: null }, bodyAttributes: { class: undefined } },
        template('<html lang="en" dir="rtl">', '<body class="app">')
      )

      expect(result).toContain('<html lang="en" dir="rtl">')
      expect(result).toContain('<body class="app">')
      expect(result).not.toMatch(/undefined|null/)
    })

    it('adds nothing for a value the template has no attribute for', () => {
      const result = applyHeadToHtml({ htmlAttributes: { lang: undefined, id: 'x' } }, template('<html data-a="1">'))

      expect(result).toContain('<html data-a="1" id="x">')
      expect(result).not.toContain('lang')
    })

    it('writes an empty string, which is a value', () => {
      const result = applyHeadToHtml({ htmlAttributes: { 'data-empty': '' } }, template('<html>'))
      expect(result).toContain('<html data-empty="">')
    })

    it('treats a value that is only missing as missing even when the same name is spelled twice', () => {
      const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr', LANG: undefined } as any }, template('<html lang="en">'))
      expect(result).toContain('<html lang="fr">')
    })
  })

  describe('<head> elements of an HTML string', () => {
    it('omits a missing or false field, and writes true as a bare attribute', () => {
      const out = serializeHead({
        metas: [{ name: 'description', content: 'x', media: undefined, 'data-a': null } as any],
        links: [{ rel: 'preload', href: '/a', as: undefined, crossorigin: true, disabled: false } as any],
        scripts: [{ src: '/a.js', nonce: undefined, async: true, defer: false } as any]
      })

      expect(out).toContain('<meta name="description" content="x">')
      expect(out).toContain('<link rel="preload" href="/a" crossorigin>')
      expect(out).toContain('<script src="/a.js" async></script>')
      expect(out).not.toMatch(/undefined|null|false/)
    })
  })

  describe('<head> elements of the live document', () => {
    it('omits a missing or false field of a link, and writes true as a present, empty attribute', () => {
      const doc = newDocument()
      applyHeadToDocument(doc, {
        links: [{ rel: 'preload', href: '/a', as: undefined, media: null, disabled: false, crossorigin: true } as any]
      })

      const link = doc.head.querySelector('link') as HTMLLinkElement
      expect(link.hasAttribute('as')).toBe(false)
      expect(link.hasAttribute('media')).toBe(false)
      expect(link.hasAttribute('disabled')).toBe(false)
      expect(link.getAttribute('crossorigin')).toBe('')
    })

    it('leaves a link untouched when it is applied again unchanged, boolean included', () => {
      const doc = newDocument()
      const head = { links: [{ rel: 'preload', href: '/a', crossorigin: true, as: undefined }] } as any
      applyHeadToDocument(doc, head)
      const link = doc.head.querySelector('link') as HTMLLinkElement

      expect(mutationsOf(link, () => applyHeadToDocument(doc, head))).toBe(0)
    })

    it('drops an attribute of a link whose field has become missing', () => {
      const doc = newDocument()
      applyHeadToDocument(doc, { links: [{ rel: 'icon', href: '/i.ico', type: 'image/png', crossorigin: true }] })
      applyHeadToDocument(doc, { links: [{ rel: 'icon', href: '/i.ico', type: undefined, crossorigin: false }] as any })

      const link = doc.head.querySelector('link') as HTMLLinkElement
      expect(link.hasAttribute('type')).toBe(false)
      expect(link.hasAttribute('crossorigin')).toBe(false)
    })

    it('omits a missing field of a script, and leaves a script with a true flag untouched when re-applied', () => {
      const doc = newDocument()
      const head = { scripts: [{ src: '/a.js', nonce: undefined, integrity: null, async: true }] } as any
      applyHeadToDocument(doc, head)
      const script = doc.head.querySelector('script') as HTMLScriptElement

      expect(script.hasAttribute('nonce')).toBe(false)
      expect(script.hasAttribute('integrity')).toBe(false)
      expect(script.getAttribute('async')).toBe('')
      expect(mutationsOf(script, () => applyHeadToDocument(doc, head))).toBe(0)
    })

    it('writes no content attribute for a meta whose content is missing, new or already there', () => {
      const doc = newDocument()
      applyHeadToDocument(doc, { metas: [{ name: 'robots', content: undefined as any }] })
      expect(doc.head.querySelector('meta[name="robots"]')?.hasAttribute('content')).toBe(false)

      applyHeadToDocument(doc, { metas: [{ name: 'robots', content: 'noindex' }] })
      expect(doc.head.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex')

      applyHeadToDocument(doc, { metas: [{ name: 'robots', content: undefined as any }] })
      expect(doc.head.querySelector('meta[name="robots"]')?.hasAttribute('content')).toBe(false)
    })
  })

  describe('<html> and <body> of the live document', () => {
    it('leaves the element alone for a value that is undefined or null', () => {
      const doc = newDocument()
      doc.documentElement.setAttribute('lang', 'en')

      applyHeadToDocument(doc, { htmlAttributes: { lang: undefined, dir: null } as any })

      expect(doc.documentElement.getAttribute('lang')).toBe('en')
      expect(doc.documentElement.hasAttribute('dir')).toBe(false)
    })

    it('does not touch an element given an empty map, and ignores a missing element', () => {
      const doc = newDocument()
      expect(mutationsOf(doc.body, () => applyElementAttributes(doc.body, {}))).toBe(0)
      expect(() => applyElementAttributes(null, { lang: 'fr' })).not.toThrow()
    })
  })
})

describe('class tokens add up on the live element, as they do on the server', () => {
  let doc: Document

  beforeEach(() => {
    doc = newDocument()
    doc.body.setAttribute('class', 'app')
  })

  it('keeps the tokens the template has and adds the ones the head names', () => {
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark  wide' } })
    expect(classes(doc.body)).toEqual(['app', 'dark', 'wide'])
  })

  it('creates the attribute on an element that had none', () => {
    doc.body.removeAttribute('class')
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark' } })
    expect(doc.body.getAttribute('class')).toBe('dark')
  })

  it('does the same for <html>', () => {
    doc.documentElement.setAttribute('class', 'no-js')
    applyHeadToDocument(doc, { htmlAttributes: { class: 'js' } })
    expect(classes(doc.documentElement)).toEqual(['no-js', 'js'])
  })

  it('takes back what the previous page added on the next navigation, and keeps what the template had', () => {
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark wide' } })
    applyHeadToDocument(doc, { bodyAttributes: { class: 'light' } })

    expect(classes(doc.body)).toEqual(['app', 'light'])
  })

  it('keeps a token both pages name, and does not write anything for it', () => {
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark wide' } })

    expect(mutationsOf(doc.body, () => applyHeadToDocument(doc, { bodyAttributes: { class: 'dark wide' } }))).toBe(0)
    expect(classes(doc.body)).toEqual(['app', 'dark', 'wide'])

    applyHeadToDocument(doc, { bodyAttributes: { class: 'wide narrow' } })
    expect(classes(doc.body)).toEqual(['app', 'wide', 'narrow'])
  })

  it('never takes a template token away, even when a page named it after the first navigation', () => {
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark' } })
    applyHeadToDocument(doc, { bodyAttributes: { class: 'app light' } })
    applyHeadToDocument(doc, { bodyAttributes: { class: 'plain' } })

    expect(classes(doc.body)).toEqual(['app', 'plain'])
  })

  it('treats the tokens of a page that landed from the server as the page\'s own', () => {
    // The server already merged the head into the markup: the live element carries the page's tokens.
    doc.body.setAttribute('class', 'app dark')

    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark' } })
    applyHeadToDocument(doc, { bodyAttributes: { class: 'light' } })

    expect(classes(doc.body)).toEqual(['app', 'light'])
  })

  it('leaves the tokens alone when a head does not name a class', () => {
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark' } })

    applyHeadToDocument(doc, { title: 'No attributes at all' })
    applyHeadToDocument(doc, { bodyAttributes: { id: 'page' } })

    expect(classes(doc.body)).toEqual(['app', 'dark'])
    expect(doc.body.id).toBe('page')
  })

  it('clears the page\'s tokens, and only those, for a head whose class is empty', () => {
    applyHeadToDocument(doc, { bodyAttributes: { class: 'dark' } })
    applyHeadToDocument(doc, { bodyAttributes: { class: '' } })

    expect(classes(doc.body)).toEqual(['app'])
  })

  it('does not create an empty class attribute for an empty class', () => {
    doc.body.removeAttribute('class')
    applyHeadToDocument(doc, { bodyAttributes: { class: '' } })
    expect(doc.body.hasAttribute('class')).toBe(false)
  })

  it('matches the name case-insensitively, within one map as well', () => {
    applyHeadToDocument(doc, { bodyAttributes: { CLASS: 'a', class: 'b' } })
    expect(classes(doc.body)).toEqual(['app', 'a', 'b'])
  })

  it('lets the innermost value win for every other attribute, by name', () => {
    doc.documentElement.setAttribute('lang', 'en')
    applyHeadToDocument(doc, { htmlAttributes: { LANG: 'fr', dir: 'ltr' } })

    expect(doc.documentElement.getAttribute('lang')).toBe('fr')
    expect(doc.documentElement.getAttribute('dir')).toBe('ltr')
  })

  it('writes a value that is not a string as its string', () => {
    applyElementAttributes(doc.body, { 'data-n': 7 } as any)
    expect(doc.body.getAttribute('data-n')).toBe('7')
  })

  it('ends with the very classes the server writes for the same layers', () => {
    const layout = createHead().bodyAttributes({ class: 'site wide' }).htmlAttributes({ lang: 'en', class: 'js' })
    const page = createHead().bodyAttributes({ class: 'wide post' }).htmlAttributes({ LANG: 'fr' })
    const head = layout.merge(page).toContext()

    const served = applyHeadToHtml(head, template('<html class="no-js">', '<body class="app">'))
    const parsed = new DOMParser().parseFromString(served, 'text/html')

    doc.documentElement.setAttribute('class', 'no-js')
    applyHeadToDocument(doc, head)

    expect(classes(parsed.body)).toEqual(['app', 'site', 'wide', 'post'])
    expect(classes(doc.body)).toEqual(classes(parsed.body))
    expect(classes(parsed.documentElement)).toEqual(['no-js', 'js'])
    expect(classes(doc.documentElement)).toEqual(classes(parsed.documentElement))
    expect(parsed.documentElement.getAttribute('lang')).toBe('fr')
    expect(doc.documentElement.getAttribute('lang')).toBe('fr')
  })
})

describe('a value with no string form of its own is left out, never written as "[object Object]"', () => {
  class Plain {}
  class Named {
    toString (): string { return 'named' }
  }

  const withPrimitive = { [Symbol.toPrimitive]: () => 'primitive' }

  afterEach(() => { vi.restoreAllMocks() })

  /** Values JavaScript can only write as `[object ...]`, or cannot convert at all. */
  const noForm: Array<[string, unknown]> = [
    ['a plain object', { a: 1 }],
    ['an empty object', {}],
    ['an instance of a class that does not say how it is written', new Plain()],
    ['a Map', new Map()],
    ['an object with no prototype, which cannot be converted at all', Object.create(null)]
  ]

  /** Values that do say how they are written, and the string that is. */
  const withForm: Array<[string, unknown, string]> = [
    ['a number', 12, '12'],
    ['an array', ['a', 'b'], 'a,b'],
    ['a URL', new URL('https://stone.test/a?b=1'), 'https://stone.test/a?b=1'],
    ['a Date', new Date('2026-01-02T03:04:05Z'), String(new Date('2026-01-02T03:04:05Z'))],
    ['an instance of a class that defines toString', new Named(), 'named'],
    ['an object that converts itself to a primitive', withPrimitive, 'primitive']
  ]

  const meta = (content: unknown): any => ({ metas: [{ name: 'x', content }] })
  const script = (content: unknown): any => ({ scripts: [{ type: 'application/x-test', content }] })
  const style = (content: unknown): any => ({ styles: [{ content }] })

  describe.each(noForm)('%s', (_label, value) => {
    // Development says that a value was left out; what is left of it is what these assert.
    beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}) })

    it('leaves the attribute out on the server', () => {
      expect(serializeHead(meta(value))).toBe('<meta name="x">')
    })

    it('leaves the attribute out in the live document, as the server does', () => {
      const doc = newDocument()
      applyHeadToDocument(doc, meta(value))

      expect(doc.head.querySelector('meta[name="x"]')?.hasAttribute('content')).toBe(false)
    })

    it('removes an attribute an earlier head wrote, as a head without that field does', () => {
      const doc = newDocument()
      applyHeadToDocument(doc, meta('kept'))
      applyHeadToDocument(doc, meta(value))

      expect(doc.head.querySelector('meta[name="x"]')?.hasAttribute('content')).toBe(false)
    })

    it('is no text for a script or a style, on the server and in the live document', () => {
      expect(serializeHead(script(value))).toBe('<script type="application/x-test"></script>')
      expect(serializeHead(style(value))).toBe('<style></style>')

      const doc = newDocument()
      applyHeadToDocument(doc, { ...script(value), ...style(value) })

      expect(doc.head.querySelector('script')?.textContent).toBe('')
      expect(doc.head.querySelector('style')?.textContent).toBe('')
    })
  })

  describe.each(withForm)('%s', (_label, value, written) => {
    it('is written as its own string on the server', () => {
      expect(serializeHead(meta(value))).toBe(`<meta name="x" content="${written}">`)
    })

    it('is written as the same string in the live document', () => {
      const doc = newDocument()
      applyHeadToDocument(doc, meta(value))

      expect(doc.head.querySelector('meta[name="x"]')?.getAttribute('content')).toBe(written)
    })

    it('is the text of a script or a style, on the server and in the live document', () => {
      expect(serializeHead(script(value))).toBe(`<script type="application/x-test">${written}</script>`)

      const doc = newDocument()
      applyHeadToDocument(doc, { ...script(value), ...style(value) })

      expect(doc.head.querySelector('script')?.textContent).toBe(written)
      expect(doc.head.querySelector('style')?.textContent).toBe(written)
    })
  })

  it('does not apply the same head twice when the text is an object the page left out', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const doc = newDocument()
    const head = script({ a: 1 })
    applyHeadToDocument(doc, head)

    const el = doc.head.querySelector('script') as HTMLScriptElement
    expect(mutationsOf(el, () => applyHeadToDocument(doc, head))).toBe(0)
    expect(doc.head.querySelectorAll('script')).toHaveLength(1)
  })
})

describe('a function is never written as its source code', () => {
  // What a page must never publish: the text of a function, with whatever it names inside.
  const leaky = (): string => 'process.env.SECRET_KEY'
  const meta = (content: unknown): any => ({ metas: [{ name: 'x', content }] })
  const script = (content: unknown): any => ({ scripts: [{ type: 'application/x-test', content }] })
  const style = (content: unknown): any => ({ styles: [{ content }] })

  let warn: ReturnType<typeof vi.spyOn>

  beforeEach(() => { warn = vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); warn.mockRestore() })

  it('leaves the attribute out on the server', () => {
    const html = serializeHead(meta(leaky))

    expect(html).toBe('<meta name="x">')
    expect(html).not.toContain('SECRET_KEY')
  })

  it('leaves the attribute out in the live document, as the server does', () => {
    const doc = newDocument()
    applyHeadToDocument(doc, meta(leaky))

    expect(doc.head.querySelector('meta[name="x"]')?.hasAttribute('content')).toBe(false)
    expect(doc.head.innerHTML).not.toContain('SECRET_KEY')
  })

  it('writes no text for a script or a style, on the server and in the live document', () => {
    expect(serializeHead(script(leaky))).toBe('<script type="application/x-test"></script>')
    expect(serializeHead(style(leaky))).toBe('<style></style>')

    const doc = newDocument()
    applyHeadToDocument(doc, { ...script(leaky), ...style(leaky) })

    expect(doc.head.innerHTML).not.toContain('SECRET_KEY')
  })

  it('leaves out a class as it does a function: its source is no value either', () => {
    class Handler {}

    expect(serializeHead(meta(Handler))).toBe('<meta name="x">')
  })

  it('says so in development, naming the function, and still renders the page', () => {
    vi.stubEnv('NODE_ENV', 'development')

    expect(serializeHead(meta(leaky))).toBe('<meta name="x">')

    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('leaky')
    expect(String(warn.mock.calls[0][0])).toContain('left out')
    expect(String(warn.mock.calls[0][0])).not.toContain('SECRET_KEY')
  })

  it('names an anonymous function as such', () => {
    vi.stubEnv('NODE_ENV', 'development')
    serializeHead(meta([() => 1][0]))

    expect(String(warn.mock.calls[0][0])).toContain('anonymous')
  })

  it('says so for an object that has no string form, which is left out as well', () => {
    vi.stubEnv('NODE_ENV', 'development')

    expect(serializeHead(meta({ a: 1 }))).toBe('<meta name="x">')
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0][0])).toContain('left out')
  })

  it('says nothing in production', () => {
    vi.stubEnv('NODE_ENV', 'production')

    serializeHead(meta(leaky))
    serializeHead(meta({ a: 1 }))

    expect(warn).not.toHaveBeenCalled()
  })

  it('says nothing, and does not fail, where there is no process to ask (a browser no bundler configured)', () => {
    vi.stubGlobal('process', undefined)

    expect(serializeHead(meta(leaky))).toBe('<meta name="x">')
    expect(warn).not.toHaveBeenCalled()
  })

  it('does not warn for a value that is written: a string, a number, a URL', () => {
    vi.stubEnv('NODE_ENV', 'development')

    serializeHead({ metas: [{ name: 'a', content: 'text' }, { name: 'b', content: 12 }, { name: 'c', content: new URL('https://stone.test/') }] as any })

    expect(warn).not.toHaveBeenCalled()
  })
})
