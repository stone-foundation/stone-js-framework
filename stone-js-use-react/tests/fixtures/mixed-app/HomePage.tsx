import { JSX } from 'react'
import { Page } from '@stone-js/use-react-core'

@Page('/')
export class HomePage {
  render (): JSX.Element {
    return <main><h1>Home</h1></main>
  }
}
