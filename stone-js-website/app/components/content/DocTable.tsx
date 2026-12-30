import { JSX, ReactNode } from 'react'

/** A plain table: a header row and rows of cells. */
export function DocTable ({ head, rows }: { head: ReactNode[], rows: ReactNode[][] }): JSX.Element {
  return (
    <div className='table-wrap'>
      <table>
        <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((cells, i) => <tr key={i}>{cells.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  )
}
