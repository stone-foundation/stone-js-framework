/**
 * The joints between the sections of the landing page. A joint sits on the boundary between two sections: the one above is
 * a flat sheet laid over the next one, its corners rounded a little more at every step as the page descends.
 *
 * `above` and `below` are the colour classes of the two sections (`a-*` and `b-*` in `landing.css`). Each joint is named
 * after the section it opens, so the composition reads `JOINTS.stack` between the marquee and the stack.
 */
export interface JointSpec {
  above: string
  below: string
  /** The rounding of the sheet's corners, in design pixels (scaled by the page's `--k`). */
  radius: number
  /** The vein of the geological record keeps going through this joint. */
  vein?: boolean
}

export const JOINTS = {
  stack: { above: 'a-dk', below: 'b-lt', radius: 28 },
  core: { above: 'a-lt', below: 'b-dk', radius: 31 },
  agents: { above: 'a-dk', below: 'b-lt', radius: 35 },
  principle: { above: 'a-lt', below: 'b-dk', radius: 38 },
  record: { above: 'a-dk', below: 'b-lt', radius: 42 },
  paradigms: { above: 'a-rec lt', below: 'b-dk', radius: 45, vein: true },
  starters: { above: 'a-dk', below: 'b-lt', radius: 49 },
  proof: { above: 'a-lt', below: 'b-dk', radius: 52 },
  production: { above: 'a-dk', below: 'b-lt', radius: 56 },
  blog: { above: 'a-lt', below: 'b-dk', radius: 59 },
  faq: { above: 'a-dk', below: 'b-lt2', radius: 63 },
  manifesto: { above: 'a-lt2', below: 'b-dk', radius: 66 },
  sponsors: { above: 'a-dk', below: 'b-lt', radius: 70 }
} as const satisfies Record<string, JointSpec>

/** The last joint closes into the doorway of the mark: a dark dome rising into the light. */
export const DOORWAY = { above: 'a-lt', below: 'b-dk', height: 80 } as const
