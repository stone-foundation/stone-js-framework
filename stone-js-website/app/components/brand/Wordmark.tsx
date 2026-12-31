import { JSX } from 'react'

/**
 * The name set as the brand sets it: the first dot of `Stone.js` in the accent colour. It is one element, never loose text: the
 * brand link is a flex row with a gap, which would otherwise pull `Stone`, `.` and `js` apart.
 */
export function Wordmark ({ name }: { name: string }): JSX.Element {
  const dot = name.indexOf('.')
  if (dot < 0) return <span>{name}</span>
  return <span>{name.slice(0, dot)}<span className='dot'>.</span>{name.slice(dot + 1)}</span>
}
