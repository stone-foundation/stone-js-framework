import { JSX } from 'react'
import { CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/frontend/error-pages'

const DECL = `
import { ErrorPage, IErrorPage, ReactIncomingEvent, ErrorPageRenderContext } from '@stone-js/use-react'

@ErrorPage({ error: ['RouteNotFoundError', 'NotFoundError'] })
export class NotFoundPage implements IErrorPage<ReactIncomingEvent> {
  render ({ error, statusCode }: ErrorPageRenderContext<Error>) {
    return (
      <section className='error'>
        <h1>{statusCode}</h1>
        <p>{error.message}</p>
        <a href='/'>Take me home</a>
      </section>
    )
  }
}
`

const IMP = `
import { defineErrorPage } from '@stone-js/use-react'

const NotFoundPage = () => ({
  render: ({ error, statusCode }) => (
    <section className='error'>
      <h1>{statusCode}</h1>
      <p>{error.message}</p>
      <a href='/'>Take me home</a>
    </section>
  )
})

// An error page is a factory unless you say it is a class (isClass: true).
// One export per page: the build collects each export, not the contents of an array.
export const notFoundPage = defineErrorPage(NotFoundPage, { error: ['RouteNotFoundError', 'NotFoundError'] })
`

/**
 * Frontend: error pages.
 */
@Page(PATH, { layout: 'docs' })
export class ErrorPages implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Error pages',
      description: 'Render a view for an error instead of a raw payload. Map error types to pages; handle adapter-level failures separately.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Frontend' title='Error pages' />
        <Lead>
          On a React context, an error should become a page, not a stack trace. The same error-mapping
          you saw on the backend renders a component here: a not-found page, a forbidden page, a
          friendly fallback, chosen by the type of error thrown.
        </Lead>

        <H2>Mapping an error to a page</H2>
        <p>
          Mark a component with <code>@ErrorPage({'{'} error {'}'})</code> (or register a
          <code> defineErrorPage</code>). When a matching error propagates, its <code>render</code>
          receives the error and a status code and returns the view.
        </p>
        <CodeTabs file='app/errors/NotFoundPage.tsx' decl={DECL} imp={IMP} />
        <p>
          <code>error</code> is the <strong>name</strong> of the error, or a list of names, and it is
          compared as it is: a page declared for <code>RuntimeError</code> is not shown for an error
          named <code>RouteNotFoundError</code>, even though that one extends it. The two names above
          are the two ways a 404 comes about: <code>RouteNotFoundError</code> is what the router
          raises when no route matches, and <code>NotFoundError</code> (from{' '}
          <code>@stone-js/http-core</code>) is what a loader or a handler throws when the thing asked
          for does not exist. An error with no page of its own renders the framework's plain error page.
        </p>

        <H3>The error render context</H3>
        <p>
          An error page's <code>render</code> extends the page render context with the
          <code> error</code> and a <code>statusCode</code>, so it can show a tailored message and the
          status the response carries. The page does not choose that status, the error does: 404 for
          {' '}<code>RouteNotFoundError</code> and <code>NotFoundError</code>, 405 for{' '}
          <code>MethodNotAllowedError</code>, the <code>statusCode</code> an error declares on itself,
          and 500 for one that declares none. A custom page changes the body of the answer, never its
          status.
        </p>

        <H2>Adapter error pages</H2>
        <p>
          Some failures happen before the kernel even runs, at the adapter boundary. An
          <code> @AdapterErrorPage</code> handles those integration-level errors, so even a failure in
          the plumbing renders something human instead of a blank 500.
        </p>

        <Callout kind='note' title='Same mechanism as the backend'>
          Error pages are the frontend face of the error handling you already know: throw a meaningful
          error in a page loader or component, and the matching error page renders. On an API context
          the same throw becomes a JSON error instead. One model, two faces.
        </Callout>

        <SeeAlso links={[
          { title: 'Error handling', path: '/docs/essentials/errors' },
          { title: 'Pages', path: '/docs/frontend/pages' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
