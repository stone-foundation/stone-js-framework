import { JSX, ReactNode } from 'react'

export interface PropsTableRow {
  name: string
  type: string
  default?: string
  required?: boolean
  desc: ReactNode
}

export interface PropsTableProps {
  /** The column titles. */
  headers: { name: string, type: string, default: string, description: string }
  /** The accessible name of the "required" star. */
  requiredLabel: string
  rows: PropsTableRow[]
}

/** An options table: a name, a type, an optional default and a description, the same on every reference page. */
export function PropsTable ({ headers, requiredLabel, rows }: PropsTableProps): JSX.Element {
  const showDefault = rows.some((r) => r.default !== undefined)
  return (
    <div className='table-wrap'>
      <table>
        <thead>
          <tr>
            <th>{headers.name}</th>
            <th>{headers.type}</th>
            {showDefault && <th>{headers.default}</th>}
            <th>{headers.description}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <td>{r.name}{r.required === true && <span className='req' title={requiredLabel}>*</span>}</td>
              <td><code>{r.type}</code></td>
              {showDefault && <td>{r.default !== undefined ? <code>{r.default}</code> : <span className='muted'>·</span>}</td>}
              <td>{r.desc}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
