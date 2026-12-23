import { JSX } from 'react'
import { Page } from '@stone-js/use-react-core'

/** A page whose loader fails: the failure belongs to a page route, not to a controller. */
@Page('/page-broken')
export class BrokenPage {
  handle (): never {
    throw new Error('page loader failed')
  }

  render (): JSX.Element {
    return <main><h1>Never rendered</h1></main>
  }
}
