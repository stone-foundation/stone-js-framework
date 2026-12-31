import { ElementType, ReactNode } from 'react'

/**
 * How a component draws an internal link. A view passes the router's link (`StoneLink`), so the components
 * stay free of the router and still navigate without a page load. A plain anchor when none is given.
 */
export type LinkComponent = ElementType<{ to: string, className?: string, children?: ReactNode, onClick?: () => void }>
