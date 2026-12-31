/** The three surfaces of the product that runs on Stone.js. What each one is is a word (`surfaces.<id>` in the catalog). */
export const PRODUCTION_SURFACES = ['backend', 'frontend', 'mobile'] as const
export type ProductionSurface = typeof PRODUCTION_SURFACES[number]

/** How the product's address is written in the card (where it leads is `LANDING_LINKS.noowow`). */
export const NOOWOW_ADDRESS = 'noowow.com/pro'
