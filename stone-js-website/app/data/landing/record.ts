/**
 * The geological record's facts: the layers, newest first, and when each was laid down. What a layer was (its name,
 * its note) is copy, in the `landing-record` catalog, keyed by `id`.
 */
export interface Era {
  id: 'agents' | 'edge' | 'serverless' | 'containers' | 'node' | 'lamp' | 'cgi'
  year: string
}

/** From the newest layer, on top, to the oldest. */
export const ERAS: readonly Era[] = [
  { id: 'agents', year: '2025 →' },
  { id: 'edge', year: '2020' },
  { id: 'serverless', year: '2015' },
  { id: 'containers', year: '2013' },
  { id: 'node', year: '2009' },
  { id: 'lamp', year: '2004' },
  { id: 'cgi', year: '1995' }
]
