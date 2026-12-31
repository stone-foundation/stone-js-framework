import { JSX } from 'react'
import { IPage, Page, ReactIncomingEvent, HeadContext } from '@stone-js/use-react'

/**
 * HomePage, routed at `/`: rendered on the server, hydrated in the browser.
 */
@Page('/')
export class HomePage implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Home · Stone.js Lab',
      description: 'Pages and routes in one Stone.js application.'
    }
  }

  render (): JSX.Element {
    return (
      <section className='container'>
        <h1 className='h1 text-center mt-64'>Pages and routes, one application</h1>
        <p className='text-center'>The tasks this page's server also serves are at /tasks.</p>
      </section>
    )
  }
}
