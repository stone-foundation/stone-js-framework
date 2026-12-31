// @vitest-environment jsdom

import { applyHeadToDocument, applyHeadToHtml, STONE_HEAD_ATTR } from '../src/dom'

const createTestDocument = (): Document => {
  return globalThis.document.implementation.createHTMLDocument('TestDoc')
}

describe('dom head application', () => {
  let doc: Document

  beforeEach(() => {
    doc = createTestDocument()
  })

  describe('applyHeadToDocument (CSR)', () => {
    it('sets title and description meta', () => {
      applyHeadToDocument(doc, { title: 'My Title', description: 'My desc' })

      expect(doc.title).toBe('My Title')
      const meta = doc.head.querySelector('meta[name="description"]')
      expect(meta?.getAttribute('content')).toBe('My desc')
      expect(meta?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
    })

    it('applies a title template', () => {
      applyHeadToDocument(doc, { title: 'Home', titleTemplate: '%s — Stone.js' })
      expect(doc.title).toBe('Home — Stone.js')
    })

    it('applies meta and updates content if different', () => {
      applyHeadToDocument(doc, { metas: [{ name: 'viewport', content: 'initial-scale=1.0' }] })
      const el: any = doc.head.querySelector('meta[name="viewport"]')
      expect(el?.content).toBe('initial-scale=1.0')

      applyHeadToDocument(doc, { metas: [{ name: 'viewport', content: 'width=device-width' }] })
      expect(el?.content).toBe('width=device-width')
    })

    it('applies <link> tag and updates if needed', () => {
      applyHeadToDocument(doc, { links: [{ rel: 'stylesheet', href: '/style.css' }] })
      const el = doc.head.querySelector('link[rel="stylesheet"]')
      expect(el?.getAttribute('href')).toBe('/style.css')
      expect(el?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
    })

    it('updates existing link tag when attribute changes', () => {
      applyHeadToDocument(doc, { links: [{ rel: 'icon', href: '/favicon.ico', type: 'image/png' }] })
      const el = doc.head.querySelector('link[href="/favicon.ico"]')
      expect(el?.getAttribute('type')).toBe('image/png')

      applyHeadToDocument(doc, { links: [{ rel: 'icon', href: '/favicon.ico', type: 'image/svg+xml' }] })
      expect(el?.getAttribute('type')).toBe('image/svg+xml')
    })

    it('applies <script> tag with boolean attributes', () => {
      applyHeadToDocument(doc, { scripts: [{ src: '/app.js', async: true }] })
      const el = doc.head.querySelector('script[src="/app.js"]')
      expect(el?.hasAttribute('async')).toBe(true)
      expect(el?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
    })

    it('updates script attributes (string + boolean toggled off)', () => {
      applyHeadToDocument(doc, { scripts: [{ src: '/a.js', async: true }] })
      const el = doc.head.querySelector('script[src="/a.js"]')
      expect(el?.hasAttribute('async')).toBe(true)

      applyHeadToDocument(doc, { scripts: [{ src: '/a.js', async: false, type: 'module' }] })
      expect(el?.hasAttribute('async')).toBe(false)
      expect(el?.getAttribute('type')).toBe('module')
    })

    it('adds a missing boolean script attribute on re-apply', () => {
      applyHeadToDocument(doc, { scripts: [{ src: '/test.js' }] })
      const el = doc.head.querySelector('script[src="/test.js"]')
      expect(el?.hasAttribute('async')).toBe(false)

      applyHeadToDocument(doc, { scripts: [{ src: '/test.js', async: true }] })
      expect(el?.hasAttribute('async')).toBe(true)
    })

    it('applies an inline <script> without src', () => {
      applyHeadToDocument(doc, { scripts: [{ type: 'module', defer: true }] })
      const el = doc.head.querySelector('script[defer]')
      expect(el?.getAttribute('type')).toBe('module')
      expect(el?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
    })

    it('applies <style> tag with type and media attributes', () => {
      applyHeadToDocument(doc, {
        styles: [{ content: 'body { background: white; }', type: 'text/css', media: 'screen' }]
      })
      const el = doc.head.querySelector('style')
      expect(el?.textContent).toContain('background: white')
      expect(el?.getAttribute('type')).toBe('text/css')
      expect(el?.getAttribute('media')).toBe('screen')
      expect(el?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
    })

    it('applies meta tag using property instead of name', () => {
      applyHeadToDocument(doc, { metas: [{ property: 'og:title', content: 'OpenGraph Title' }] })
      const el = doc.head.querySelector('meta[property="og:title"]')
      expect(el?.getAttribute('content')).toBe('OpenGraph Title')
      expect(el?.hasAttribute(STONE_HEAD_ATTR)).toBe(true)
    })

    it('applies JSON-LD and html/body attributes', () => {
      applyHeadToDocument(doc, {
        jsonLd: [{ '@type': 'Article', headline: 'Hi' }],
        htmlAttributes: { lang: 'en' },
        bodyAttributes: { class: 'app' }
      })
      const script = doc.head.querySelector('script[type="application/ld+json"]')
      expect(script?.textContent).toContain('"headline":"Hi"')
      expect(doc.documentElement.getAttribute('lang')).toBe('en')
      expect(doc.body.getAttribute('class')).toBe('app')
    })

    it('returns early if neither name nor property is defined', () => {
      applyHeadToDocument(doc, { metas: [{ content: 'empty-meta' } as any] })
      expect(doc.head.querySelectorAll('meta').length).toBe(0)
    })

    it('leaves a link untouched when re-applied unchanged', () => {
      applyHeadToDocument(doc, { links: [{ rel: 'stylesheet', href: '/a.css', media: 'print' }] })
      const link = doc.head.querySelector('link[rel="stylesheet"]') as HTMLLinkElement
      const setAttribute = vi.spyOn(link, 'setAttribute')

      applyHeadToDocument(doc, { links: [{ rel: 'stylesheet', href: '/a.css', media: 'print' }] })

      expect(setAttribute).not.toHaveBeenCalled()
      expect(doc.head.querySelectorAll('link[rel="stylesheet"]')).toHaveLength(1)
    })

    it('leaves a script untouched when re-applied unchanged', () => {
      applyHeadToDocument(doc, { scripts: [{ src: '/a.js', defer: true }] })
      const script = doc.head.querySelector('script[src="/a.js"]') as HTMLScriptElement
      const setAttribute = vi.spyOn(script, 'setAttribute')

      applyHeadToDocument(doc, { scripts: [{ src: '/a.js', defer: true }] })

      expect(setAttribute).not.toHaveBeenCalled()
      expect(doc.head.querySelectorAll('script[src="/a.js"]')).toHaveLength(1)
    })

    it('does not duplicate an inline style that is already there, and needs neither type nor media', () => {
      applyHeadToDocument(doc, { styles: [{ content: 'body { margin: 0 }' }] })
      applyHeadToDocument(doc, { styles: [{ content: 'body { margin: 0 }' }] })

      const styles = doc.head.querySelectorAll('style')
      expect(styles).toHaveLength(1)
      expect(styles[0].hasAttribute('type')).toBe(false)
      expect(styles[0].hasAttribute('media')).toBe(false)
    })

    it('applies the head of a document that has no body yet, leaving body attributes out', () => {
      doc.documentElement.removeChild(doc.body)

      applyHeadToDocument(doc, { title: 'No body', bodyAttributes: { class: 'app' }, htmlAttributes: { lang: 'en' } })

      expect(doc.title).toBe('No body')
      expect(doc.documentElement.getAttribute('lang')).toBe('en')
    })

    it('does not rewrite meta content if already matching', () => {
      applyHeadToDocument(doc, { metas: [{ name: 'keywords', content: 'a,b,c' }] })
      const el = doc.head.querySelector('meta[name="keywords"]')
      const spy = vi.spyOn(el as Element, 'setAttribute')

      applyHeadToDocument(doc, { metas: [{ name: 'keywords', content: 'a,b,c' }] })
      expect(spy).not.toHaveBeenCalledWith('content', 'a,b,c')
    })
  })

  describe('applyHeadToHtml (SSR)', () => {
    it('produces valid HTML string with escaped head context', () => {
      const html = '<html><head><title>Old</title><!--app-head--></head></html>'
      const result = applyHeadToHtml({
        title: 'New <Title>',
        metas: [{ name: 'viewport', content: 'width=device-width' }],
        links: [{ rel: 'icon', href: '/favicon.ico' }],
        scripts: [{ src: '/main.js', async: true }],
        styles: [{ content: 'body{margin:0}', type: 'text/css' }]
      }, html)

      expect(result).toContain('<title>New &lt;Title&gt;</title>')
      expect(result).toContain('<meta name="viewport" content="width=device-width">')
      expect(result).toContain('<link rel="icon" href="/favicon.ico">')
      expect(result).toContain('<script src="/main.js" async></script>')
      expect(result).toContain('<style type="text/css">body{margin:0}</style>')
    })

    it('merges html/body attributes', () => {
      const html = '<html><head><!--app-head--></head><body></body></html>'
      const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' }, bodyAttributes: { class: 'x' } }, html)
      expect(result).toContain('<html lang="fr">')
      expect(result).toContain('<body class="x">')
    })

    it('returns original HTML if context or html is empty', () => {
      const html = '<html><head><!--app-head--></head></html>'
      expect(applyHeadToHtml({}, html)).toBe(html)
      expect(applyHeadToHtml(undefined as any, html)).toBe(html)
      expect(applyHeadToHtml({ title: 'ok' }, '')).toBe('')
    })

    it('omits script boolean attributes that are false', () => {
      const html = '<html><head><!--app-head--></head></html>'
      const result = applyHeadToHtml({ scripts: [{ src: '/skip.js', async: false }] }, html)
      expect(result).toContain('src="/skip.js"')
      expect(result).not.toContain('async')
    })

    it('inserts a title containing $ replacement patterns literally', () => {
      const html = '<html><head><title>Old</title><!--app-head--></head></html>'
      const result = applyHeadToHtml({ title: 'Price $5 & up' }, html)
      expect(result).toContain('<title>Price $5 &amp; up</title>')
    })

    describe('merging <html> / <body> attributes with the template', () => {
      const withHtml = (open: string, bodyOpen = '<body>'): string =>
        `<!doctype html>${open}<head><!--app-head--></head>${bodyOpen}</body></html>`

      /** The attribute names found on the first opening tag of the given element. */
      const attributeNames = (html: string, tag: string): string[] => {
        const open = new RegExp(`<${tag}(\\s[^>]*)?>`, 'i').exec(html)?.[0] ?? ''
        return [...open.matchAll(/\s([\w:-]+)(?==|\s|>|\/)/g)].map(m => m[1])
      }

      it('replaces an attribute the template already carries instead of repeating it', () => {
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml('<html lang="en">'))
        expect(result).toContain('<html lang="fr">')
        expect(result).not.toContain('lang="en"')
        expect(attributeNames(result, 'html')).toEqual(['lang'])
      })

      it('never emits the same attribute twice, whatever the head names', () => {
        const result = applyHeadToHtml(
          { htmlAttributes: { lang: 'fr', dir: 'rtl' }, bodyAttributes: { id: 'page', 'data-x': '1' } },
          withHtml('<html lang="en" dir="ltr" data-keep="yes">', '<body id="old" data-y="2">')
        )
        expect(result).toContain('<html lang="fr" dir="rtl" data-keep="yes">')
        expect(result).toContain('<body id="page" data-y="2" data-x="1">')
        for (const tag of ['html', 'body']) {
          const names = attributeNames(result, tag)
          expect(new Set(names).size).toBe(names.length)
        }
      })

      it('matches attribute names case-insensitively and keeps the head spelling', () => {
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml('<html LANG="en" Data-A="1">'))
        expect(result).toContain('<html lang="fr" Data-A="1">')
      })

      it('keeps attributes only the template has and adds attributes only the head has', () => {
        const result = applyHeadToHtml({ htmlAttributes: { dir: 'rtl' } }, withHtml('<html lang="en" prefix="og: https://ogp.me/ns#">'))
        expect(result).toContain('<html lang="en" prefix="og: https://ogp.me/ns#" dir="rtl">')
      })

      it.each([
        ['double quotes', '<html lang="en" data-a="1">', '<html lang="fr" data-a="1">'],
        ['single quotes', "<html lang='en' data-a='1'>", '<html lang="fr" data-a=\'1\'>'],
        ['no quotes', '<html lang=en data-a=1>', '<html lang="fr" data-a=1>'],
        ['spaces around the equals sign', '<html lang = "en" data-a = "1">', '<html lang="fr" data-a = "1">'],
        ['a valueless attribute', '<html lang data-a>', '<html lang="fr" data-a>'],
        ['line breaks between attributes', '<html\n  lang="en"\n  data-a="1"\n>', '<html\n  lang="fr"\n  data-a="1"\n>']
      ])('replaces the template value with %s', (_label, open, expected) => {
        expect(applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml(open))).toContain(expected)
      })

      it('does not stop at a > inside a quoted template value', () => {
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml('<html data-a="x>y" lang="en">'))
        expect(result).toContain('<html data-a="x>y" lang="fr">')
      })

      it('does not mistake an attribute value for an attribute name', () => {
        const result = applyHeadToHtml({ bodyAttributes: { id: 'page' } }, withHtml('<html>', '<body data-x="id=old" title=\'id="z"\'>'))
        expect(result).toContain('<body data-x="id=old" title=\'id="z"\' id="page">')
      })

      it('replaces the first of several duplicate template attributes and drops the others', () => {
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml('<html lang="en" data-a="1" lang="de">'))
        expect(result).toContain('<html lang="fr" data-a="1">')
      })

      it('escapes the head value written over a template value', () => {
        const result = applyHeadToHtml({ htmlAttributes: { title: 'a "b" <c> & d' } }, withHtml('<html title="x">'))
        expect(result).toContain('<html title="a &quot;b&quot; &lt;c&gt; &amp; d">')
      })

      it('drops an attribute name that is not safe to write, as before', () => {
        const result = applyHeadToHtml({ htmlAttributes: { 'on click="x"': 'y', lang: 'fr' } }, withHtml('<html lang="en">'))
        expect(result).toContain('<html lang="fr" onclickx="y">')
        expect(result).not.toContain('"x"')
      })

      it('writes nothing when no attribute name of the head is safe to write', () => {
        const open = '<html lang="en">'
        const result = applyHeadToHtml({ htmlAttributes: { '"<>"': 'x', '': 'y' }, bodyAttributes: {} }, withHtml(open))
        expect(result).toContain(open)
        expect(result).not.toContain('="x"')
        expect(result).not.toContain('="y"')
      })

      it('renders a non-string head value exactly as serializeAttributes does, a missing one not at all', () => {
        const result = applyHeadToHtml({ htmlAttributes: { 'data-a': false as any, 'data-b': undefined as any, 'data-c': 3 as any } }, withHtml('<html data-a="1">'))
        expect(result).toContain('<html data-a="false" data-c="3">')
      })

      it('merges two spellings of class in one head map, in the order the map lists them', () => {
        const result = applyHeadToHtml({ bodyAttributes: { CLASS: 'x y', class: 'y z' } }, withHtml('<html>', '<body class="a">'))
        expect(result).toContain('<body class="a x y z">')
      })

      it('merges class tokens: template first, then head, without repeating one', () => {
        const result = applyHeadToHtml(
          { bodyAttributes: { class: 'dark  b\tc a' } },
          withHtml('<html>', '<body class="a b" id="app">')
        )
        expect(result).toContain('<body class="a b dark c" id="app">')
      })

      it('merges a class into a template class written with single quotes, no quotes or no value', () => {
        const head = { bodyAttributes: { class: 'x' } }
        expect(applyHeadToHtml(head, withHtml('<html>', "<body class='a'>"))).toContain('<body class="a x">')
        expect(applyHeadToHtml(head, withHtml('<html>', '<body class=a>'))).toContain('<body class="a x">')
        expect(applyHeadToHtml(head, withHtml('<html>', '<body class>'))).toContain('<body class="x">')
        expect(applyHeadToHtml(head, withHtml('<html>', '<body class="">'))).toContain('<body class="x">')
      })

      it('keeps a double quote of a single-quoted template class from breaking out of the attribute', () => {
        const result = applyHeadToHtml({ bodyAttributes: { class: 'x' } }, withHtml('<html>', `<body class='a"b'>`))
        expect(result).toContain('<body class="a&quot;b x">')
      })

      it('escapes head class tokens', () => {
        const result = applyHeadToHtml({ bodyAttributes: { class: 'a"b <c>' } }, withHtml('<html>', '<body class="z">'))
        expect(result).toContain('<body class="z a&quot;b &lt;c&gt;">')
      })

      it('leaves a template class untouched when the head adds no new token', () => {
        const open = "<body class='a  b' id=x>"
        expect(applyHeadToHtml({ bodyAttributes: { class: 'b a' } }, withHtml('<html>', open))).toContain(open)
        expect(applyHeadToHtml({ bodyAttributes: { class: '' } }, withHtml('<html>', open))).toContain(open)
      })

      it('matches the CLASS attribute name case-insensitively', () => {
        const result = applyHeadToHtml({ bodyAttributes: { class: 'x' } }, withHtml('<html>', '<body CLASS="a">'))
        expect(result).toContain('<body CLASS="a x">')
      })

      it('appends exactly as before when no attribute clashes', () => {
        const html = '<!doctype html><html data-a="1" ><head><!--app-head--></head><body id=\'b\' ></body></html>'
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr', dir: 'ltr' }, bodyAttributes: { class: 'x' } }, html)
        expect(result).toContain('<html data-a="1"  lang="fr" dir="ltr">')
        expect(result).toContain('<body id=\'b\'  class="x">')
      })

      it('keeps tag-like text of other elements out of the way', () => {
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml('<html-ish></html-ish><html lang="en">'))
        expect(result).toContain('<html-ish></html-ish><html lang="fr">')
      })

      it('does not read <html> / <body> text injected by the head as the document tags', () => {
        const head = {
          scripts: [{ content: "document.write('<html lang=\"x\"><body class=\"z\">')" }],
          htmlAttributes: { lang: 'fr' },
          bodyAttributes: { class: 'dark' }
        }
        const result = applyHeadToHtml(head, withHtml('<html lang="en">', '<body class="a">'))
        expect(result).toContain("document.write('<html lang=\"x\"><body class=\"z\">')")
        expect(result).toContain('<html lang="fr">')
        expect(result).toContain('<body class="a dark">')
      })

      it('does nothing when the template has no such element', () => {
        const html = '<div><!--app-head--></div>'
        expect(applyHeadToHtml({ htmlAttributes: { lang: 'fr' }, bodyAttributes: { class: 'x' } }, html)).not.toMatch(/lang|class/)
      })

      it('leaves the document alone when the opening tag never closes', () => {
        const html = '<html lang="en><head><!--app-head--></head><body></body></html>'
        expect(applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, html)).not.toContain('fr')
      })

      it('handles an opening tag cut off at the end of the document', () => {
        expect(applyHeadToHtml({ htmlAttributes: { lang: 'fr' }, title: 't' }, '<!--app-head--><html lang')).toContain('<html lang')
        expect(applyHeadToHtml({ htmlAttributes: { lang: 'fr' }, title: 't' }, '<!--app-head--><html lang=')).toContain('<html lang=')
      })

      it('reads an attribute whose name starts with an equals sign as one attribute', () => {
        const result = applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, withHtml('<html =x="1" lang="en">'))
        expect(result).toContain('<html =x="1" lang="fr">')
      })

      it('merges a template that is large and adversarial in linear time', () => {
        const attrs = (n: number): string => Array.from({ length: n }, (_v, i) => ` data-${i}="${i}"`).join('')
        const hostile = [
          `<html ${'" \''.repeat(50_000)}`, // a hundred thousand quote-led attribute names
          `<html lang="${'x'.repeat(200_000)}`, // a quote that never closes
          '<html a="'.repeat(30_000), // many tag starts, each with a quote
          `<html ${'lang="en" '.repeat(20_000)}`, // one name repeated twenty thousand times
          `<html${' '.repeat(200_000)}lang="en"`, // endless whitespace
          `<html lang=${'='.repeat(200_000)}`, // endless equals signs
          `<html${'/'.repeat(200_000)}`, // endless slashes
          `<html${attrs(20_000)} lang="en"` // very many attributes (the tag never closes)
        ]
        const tail = '><head><!--app-head--></head><body></body></html>'
        const started = performance.now()

        for (const open of hostile) {
          applyHeadToHtml({ htmlAttributes: { lang: 'fr' }, bodyAttributes: { class: 'x' } }, open + tail)
          applyHeadToHtml({ htmlAttributes: { lang: 'fr' } }, open) // the tag never closes at all
        }
        const many = applyHeadToHtml(
          { htmlAttributes: Object.fromEntries(Array.from({ length: 20_000 }, (_v, i) => [`data-${i}`, 'new'])) },
          `<html${attrs(20_000)}${tail}`
        )

        expect(many).toContain('<html data-0="new" data-1="new"')
        // What is measured is the SHAPE of the cost, not the speed of the machine: all of this runs in
        // about 0.15 s here and took 3.05 s on a CI runner busy with a dozen other packages, which a
        // ceiling of 3 s turned into a failure. A scan that is quadratic on 200 000 characters took 25 s
        // here for a single input (6 s on 100 000), so a ceiling of 15 s still fails a parser that is.
        expect(performance.now() - started).toBeLessThan(15_000)
      }, 30_000)
    })
  })
})
