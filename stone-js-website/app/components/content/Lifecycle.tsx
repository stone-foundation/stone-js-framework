import { JSX } from 'react'
import type { DocStage } from '../../contracts/content/docs'

export interface LifecycleProps {
  stages: DocStage[]
  caption?: string
  /** The tag on the stage where the contextual collapse happens. */
  collapseLabel: string
}

/**
 * A vertical lifecycle timeline: a spine, one node per stage, the dimension as an eyebrow, and the hooks that fire as
 * pills. The run-time collapse is highlighted. Theme-aware and responsive by construction (a single column).
 */
export function Lifecycle ({ stages, caption, collapseLabel }: LifecycleProps): JSX.Element {
  return (
    <figure className='lifecycle'>
      <ol className='lc-track'>
        {stages.map((s, i) => (
          <li key={i} className={`lc-stage ${s.collapse === true ? 'is-collapse' : ''}`}>
            <span className='lc-rail'><span className='lc-node' aria-hidden='true' /></span>
            <div className='lc-body'>
              <p className='lc-phase'>
                {s.phase}
                {s.collapse === true && <span className='lc-tag'>{collapseLabel}</span>}
              </p>
              <h3 className='lc-title'>{s.title}</h3>
              <p className='lc-detail'>{s.detail}</p>
              {s.hooks !== undefined && s.hooks.length > 0 && (
                <div className='lc-hooks'>
                  {s.hooks.map((h) => <code key={h} className='lc-hook'>{h}</code>)}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      {caption !== undefined && <figcaption className='lc-caption'>{caption}</figcaption>}
    </figure>
  )
}
