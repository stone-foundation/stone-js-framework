import { JSX } from 'react'
import { useService } from '@stone-js/use-react'
import { useT } from '../../hooks/useT'
import { fill, joinLines } from '../../lib/prompts'
import { Prompt } from '../../components/content/Prompt'
import type { PromptService } from '../../services/PromptService'

/**
 * The prompt a slot shows, in the visitor's language, or nothing when no prompt is allowed there yet (the release that provides
 * what it relies on is not out). The words are in the `prompts` catalog under `items.<id>`: a `lines` list when the prompt reads
 * the same in both paradigms, or a `declarative` and an `imperative` list when it does not.
 */
export function PromptView ({ slot, module }: { slot: string, module?: string }): JSX.Element | null {
  const t = useT('prompts')
  const prompts = useService<PromptService>('prompts')
  const chosen = prompts.choose(slot, { module })
  if (chosen === undefined) return null

  const { id, values } = chosen
  const shared = t.items<string>(`items.${id}.lines`)
  const text = (style: 'declarative' | 'imperative'): string => fill(joinLines(shared.length > 0 ? shared : t.items<string>(`items.${id}.${style}`)), values)

  return (
    <Prompt
      title={t(`items.${id}.title`, { ...values })}
      summary={t(`items.${id}.summary`, { ...values })}
      declarative={text('declarative')}
      imperative={text('imperative')}
      labels={{
        kind: t('kind'),
        declarative: t('style.declarative'),
        imperative: t('style.imperative'),
        copy: t('copy.text'),
        copied: t('copy.done'),
        copiedStatus: t('copy.status'),
        failedStatus: t('copy.failed'),
        note: t('note')
      }}
    />
  )
}
