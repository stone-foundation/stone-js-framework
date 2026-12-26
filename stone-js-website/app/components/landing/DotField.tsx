import { JSX } from 'react'

const FADE = 'radial-gradient(70% 60% at 50% 40%, #000, transparent 100%)'

/** A field of small dots that fades out toward its edges. A decorative layer that fills its section. */
export function DotField (): JSX.Element {
  return (
    <div aria-hidden='true' style={{ position: 'absolute', inset: '0', backgroundImage: 'radial-gradient(var(--trait) 1.2px, transparent 1.2px)', backgroundSize: '26px 26px', opacity: '.8', WebkitMaskImage: FADE, maskImage: FADE }} />
  )
}
