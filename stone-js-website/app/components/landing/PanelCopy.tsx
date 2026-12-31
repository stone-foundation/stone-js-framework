import { Fragment, JSX, ReactNode } from 'react'

/** The paragraph that opens a panel. */
export function PanelText ({ children }: { children: ReactNode }): JSX.Element {
  return <p style={{ margin: '0', fontSize: '17px', color: 'var(--gres)' }}>{children}</p>
}

/** The small caption above a snippet. */
export function SnippetLabel ({ children }: { children: ReactNode }): JSX.Element {
  return <p className='snl'>{children}</p>
}

/** Names in the code face, lit in ember and set on one line of text, separated by dots. */
export function NameList ({ names }: { names: readonly string[] }): JSX.Element {
  return (
    <p className='m' style={{ margin: '10px 0 0', fontSize: '12.5px', lineHeight: '2', color: 'var(--gres)' }}>
      {names.map((name, i) => (
        <Fragment key={name}>
          {i > 0 && ' · '}
          <span style={{ color: 'var(--braiset)' }}>{name}</span>
        </Fragment>
      ))}
    </p>
  )
}
