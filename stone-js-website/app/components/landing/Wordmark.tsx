import { JSX } from 'react'

/** A name whose dot is lit in ember ("Stone.js"). A name without a dot is drawn as it is. */
export function Wordmark ({ name }: { name: string }): JSX.Element {
  const dot = name.indexOf('.')
  if (dot < 0) return <>{name}</>
  return (
    <>
      {name.slice(0, dot)}
      <span style={{ color: 'var(--braise)' }}>.</span>
      {name.slice(dot + 1)}
    </>
  )
}
