import { JSX } from 'react'
import { CodeBlock } from './CodeBlock'
import { Tabs } from './Tabs'

export interface CodeFile {
  id: string
  /** The file's path, shown on its tab. */
  name: string
  /** The small word after the name (which side of the app the file belongs to). */
  tag: string
}

export interface CodeCardProps {
  /** The accessible name of the file tabs. */
  tabsLabel: string
  /** The folder the files sit in, shown above the tabs. */
  root: string
  files: readonly CodeFile[]
  /** The id of the file on show. */
  active: string
  onSelect: (id: string) => void
  /** The listing of the file on show. */
  source: string
  /** The sentence under the listing. */
  note: string
}

/** A code browser: files as tabs on the left, the listing of the one on show on the right, and a sentence that says what it does. */
export function CodeCard ({ tabsLabel, root, files, active, onSelect, source, note }: CodeCardProps): JSX.Element {
  return (
    <div className='codecard dk' style={{ marginTop: '48px' }}>
      <Tabs
        label={tabsLabel}
        tabs={files.map((file) => ({ id: file.id, content: <>{file.name}<small>{file.tag}</small></> }))}
        active={active}
        onSelect={onSelect}
        tabClassName='ft'
        className='cc-tabs'
        style={{ flex: '0 0 250px', padding: '14px 0', borderRight: '1px solid var(--trait)', background: 'var(--fonte2)' }}
      >
        <p className='m' style={{ margin: '6px 18px 10px', fontSize: '10.5px', letterSpacing: '.18em', textTransform: 'uppercase', color: 'var(--gres)' }}>{root}</p>
      </Tabs>
      <div className='cc-body' style={{ flex: '1 1 520px', minWidth: '0', padding: '22px 26px', minHeight: '410px', display: 'flex', flexDirection: 'column' }}>
        <CodeBlock source={source} className='m' style={{ margin: '0', fontSize: '13px', lineHeight: '1.75', overflowX: 'auto' }} />
        <p className='m' style={{ margin: 'auto 0 0', paddingTop: '18px', fontSize: '12.5px', color: 'var(--gres)' }}>
          <span style={{ color: 'var(--braise)' }}>→</span>
          {' '}
          {note}
        </p>
      </div>
    </div>
  )
}
