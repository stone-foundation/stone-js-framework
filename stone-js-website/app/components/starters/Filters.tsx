import { JSX, ReactNode } from 'react'

export interface SegmentedControlProps<T extends string> {
  options: Array<{ id: T, label: string }>
  /** The id of the selected option. */
  value: T
  onChange: (id: T) => void
}

/** A row of mutually exclusive buttons, one of them active. */
export function SegmentedControl<T extends string> ({ options, value, onChange }: SegmentedControlProps<T>): JSX.Element {
  return (
    <div className='st-fgroup'>
      {options.map((option) => (
        <button key={option.id} className={`st-fbtn ${value === option.id ? 'active' : ''}`} onClick={() => onChange(option.id)}>{option.label}</button>
      ))}
    </div>
  )
}

/** The bar that holds a catalogue's filters. */
export function FilterBar ({ label, children }: { label: string, children: ReactNode }): JSX.Element {
  return <div className='st-filters' role='group' aria-label={label}>{children}</div>
}
