import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { useCopy } from '../../hooks/useCopy'
import { CopyButton } from '../../components/starters/CommandLine'

/** The copy button of a command: it copies, then says so for a moment. */
export function StarterCopyButton ({ command }: { command: string }): JSX.Element {
  const t = useT('starters')
  const { copied, copy } = useCopy(command)
  return <CopyButton label={copied ? t('copy.done') : t('copy.label')} onCopy={copy}>{copied ? t('copy.done') : t('copy.text')}</CopyButton>
}
