import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { useDialog } from '../../hooks/useDialog'
import { Dialog } from '../../components/starters/Dialog'
import { StarterDetail } from '../../components/starters/StarterDetail'
import { CommandLine } from '../../components/starters/CommandLine'
import { ExternalLink } from '../../components/starters/CardLinks'
import { StarterBadges } from './StarterBadges'
import { StarterCopyButton } from './StarterCopyButton'
import { useStarterCopy } from '../../hooks/useStarterCopy'
import type { Starter } from '../../contracts/data/starters'

/** The About dialog of a starter. Escape closes it, and focus stays inside it while it is open. */
export function StarterAbout ({ starter, onClose }: { starter: Starter, onClose: () => void }): JSX.Element {
  const t = useT('starters')
  const copyOf = useStarterCopy()
  const dialog = useDialog<HTMLDivElement>(onClose)
  const copy = copyOf(starter)
  const values = { author: starter.author }
  return (
    <Dialog label={copy.title} closeLabel={t('dialog.close')} onClose={onClose} dialogRef={dialog}>
      <StarterDetail
        badges={<StarterBadges starter={starter} />}
        title={copy.title}
        about={copy.about}
        meta={starter.blogSlug !== undefined ? t('dialog.bylineFeatured', values) : t('dialog.byline', values)}
        command={<CommandLine command={starter.command}><StarterCopyButton command={starter.command} /></CommandLine>}
        actions={<ExternalLink href={starter.repo}>{t('card.source')}</ExternalLink>}
      />
    </Dialog>
  )
}
