import { JSX } from 'react'

export type Paradigm = 'declarative' | 'imperative'

export interface ParadigmSwitchProps {
  value: Paradigm
  onChange: (paradigm: Paradigm) => void
  labels: { group: string, title: string, declarative: string, imperative: string }
}

/**
 * The paradigm switch. Controlled by the shell, so one source of truth drives every instance (the header bar and the
 * overflow menu stay in sync).
 */
export function ParadigmSwitch ({ value, onChange, labels }: ParadigmSwitchProps): JSX.Element {
  return (
    <div className='paradigm-switch' role='group' aria-label={labels.group}>
      <span className='ps-label'>{labels.title}</span>
      <div className='ps-track'>
        <button className='ps-btn' aria-pressed={value === 'declarative'} onClick={() => onChange('declarative')}>{labels.declarative}</button>
        <button className='ps-btn' aria-pressed={value === 'imperative'} onClick={() => onChange('imperative')}>{labels.imperative}</button>
      </div>
    </div>
  )
}
