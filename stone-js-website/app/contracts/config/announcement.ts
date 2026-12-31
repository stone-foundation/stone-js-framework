import type { Stability } from './stability'

/** The announcement bar the pages share (`app.announcement`). */
export interface AnnouncementSettings {
  /** Whether the bar is shown, on every page. */
  enabled: boolean
  /** What this announcement is. A visitor who dismissed it does not see it again; the next one has another id and does show. */
  id: string
  /** Where "read more" leads: a route of the site (routed) or an address (opened in a new tab). */
  href: string
  /** The state of the API the bar speaks about: its words are the `announcement.<state>` keys of the `chrome` catalog. */
  stability: Stability
}
