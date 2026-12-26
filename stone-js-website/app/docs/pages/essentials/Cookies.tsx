import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/cookies'

const GLOBAL_DECL = `
import { CookieSameSite } from '@stone-js/http-core'
import { Configuration, IBlueprint } from '@stone-js/core'

@Configuration()
export class CookieConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint.set('stone.http.cookie.options', { path: '/', httpOnly: true, sameSite: CookieSameSite.Strict })
  }
}
`

const GLOBAL_IMP = `
import { CookieSameSite } from '@stone-js/http-core'
import { defineConfig } from '@stone-js/core'

export const CookieConfiguration = defineConfig((blueprint) => {
  blueprint.set('stone.http.cookie.options', { path: '/', httpOnly: true, sameSite: CookieSameSite.Strict })
})
`

/**
 * Essentials: cookies.
 */
@Page(PATH, { layout: 'docs' })
export class Cookies implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Cookies',
      description: 'Read cookies from the event and set them on the response, with the security options that matter.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Cookies' />
        <Lead>
          Cookies are read from the incoming event and written on the outgoing response, both through
          a small, uniform API. As with everything else, your handler works with values, not with raw
          header strings.
        </Lead>

        <H2>Reading cookies</H2>
        <Code file='app/Session.ts'>{`show (event: IncomingHttpEvent) {
  const theme = event.cookies.getValue('theme', 'light')   // name, default value
  const seen = event.cookies.has('seen')
  return { theme, seen }
}`}</Code>

        <H2>Setting cookies</H2>
        <p>
          Set a cookie on a response, with the options a cookie should have in production: an expiry,
          <code> httpOnly</code>, <code>secure</code>, and a <code>sameSite</code> policy.
        </p>
        <Code file='app/Session.ts'>{`import { CookieSameSite, jsonHttpResponse } from '@stone-js/http-core'

export function setTheme () {
  const response = jsonHttpResponse({ ok: true })
  response.setCookie('theme', 'dark', {
    maxAge: 60 * 60 * 24 * 365,   // one year, in seconds
    httpOnly: true,
    secure: true,
    sameSite: CookieSameSite.Lax
  })
  return response
}`}</Code>

        <H2>Cookie options</H2>
        <PropsTable rows={[
          { name: 'maxAge', type: 'number', desc: 'Lifetime in seconds.' },
          { name: 'expires', type: 'Date', desc: 'Absolute expiry (alternative to maxAge).' },
          { name: 'httpOnly', type: 'boolean', default: 'false', desc: 'Hide the cookie from client-side JavaScript.' },
          { name: 'secure', type: 'boolean', default: 'false', desc: 'Send only over HTTPS.' },
          { name: 'sameSite', type: 'CookieSameSite', default: 'not sent', desc: 'Cross-site sending policy: CookieSameSite.Strict, .Lax or .None. Nothing is sent unless you set it, and the browser then applies its own default.' },
          { name: 'path', type: 'string', default: 'not sent', desc: 'The paths the cookie applies to. Nothing is sent unless you set it, and the browser then scopes the cookie to the path of the response.' },
          { name: 'domain', type: 'string', desc: 'The host the cookie is scoped to.' }
        ]} />

        <H3>Options for every cookie</H3>
        <p>
          <code>stone.http.cookie.options</code> holds options applied to every cookie of every
          response, in the same shape as the table above. Empty by default, which is why nothing is
          sent unless you ask for it.
        </p>
        <CodeTabs file='app/CookieConfiguration.ts' decl={GLOBAL_DECL} imp={GLOBAL_IMP} />
        <p>
          It is not a default that a single cookie can refine: it wins over the options you pass to
          {' '}<code>setCookie</code>. With the setting above, a cookie set with
          {' '}<code>{'{ path: \'/app\', httpOnly: false }'}</code> still goes out with <code>Path=/</code> and
          {' '}<code>HttpOnly</code>, and the <code>sameSite: CookieSameSite.Lax</code> of the example
          above goes out as <code>Strict</code>. Put in it only what must hold for all your cookies.
        </p>

        <Callout kind='important' title='Secure defaults for anything sensitive'>
          For session or auth cookies, set <code>httpOnly</code>, <code>secure</code> and a strict
          <code> sameSite</code>. Better still, prefer stateless tokens (see Auth) so there is no
          server-side session to protect at all.
        </Callout>

        <SeeAlso links={[
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' },
          { title: 'Outgoing response', path: '/docs/essentials/outgoing-response' },
          { title: 'Auth & authorization', path: '/docs/extensions/auth' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
