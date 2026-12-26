import { JSX } from 'react'

/** The name set as the brand sets it: the first dot of `Stone.js` in the accent colour. */
export function Wordmark ({ name }: { name: string }): JSX.Element {
  const dot = name.indexOf('.')
  if (dot < 0) return <>{name}</>
  return <>{name.slice(0, dot)}<span className='dot'>.</span>{name.slice(dot + 1)}</>
}
