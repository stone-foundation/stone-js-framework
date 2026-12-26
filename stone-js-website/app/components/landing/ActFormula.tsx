import { JSX } from 'react'

export interface ActFormulaProps {
  application: string
  domain: string
  context: string
  resolution: string
}

/** The act as an equation: Application = Domain × Context → Resolution. */
export function ActFormula ({ application, domain, context, resolution }: ActFormulaProps): JSX.Element {
  const sign = (symbol: string): JSX.Element => <span style={{ color: 'var(--cuivret)' }}>{symbol}</span>
  const term = (word: string): JSX.Element => <b style={{ color: 'var(--ink)', fontWeight: '500' }}>{word}</b>
  return (
    <p className='m' style={{ margin: '0 0 24px', textAlign: 'center', fontSize: '14px', color: 'var(--gres)' }}>
      {application}
      {' '}
      {sign('=')}
      {' '}
      {term(domain)}
      {' '}
      {sign('×')}
      {' '}
      {term(context)}
      {' '}
      {sign('→')}
      {' '}
      {resolution}
    </p>
  )
}
