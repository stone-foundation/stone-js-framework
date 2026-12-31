import { JSX, ReactNode } from 'react'

/** The opening paragraph of an article, set larger. */
export function Lead ({ children }: { children: ReactNode }): JSX.Element {
  return <p className='doc-lead'>{children}</p>
}
