import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { useCopy } from '../../hooks/useCopy'
import { useDialog } from '../../hooks/useDialog'
import { Dialog } from '../../components/ui/Dialog'
import { CopyButton } from '../../components/starters/CommandLine'
import { SponsorContact } from '../../components/landing/SponsorContact'
import { HELP_WAYS, SPONSOR_EMAIL } from '../../data/landing/sponsors'

/**
 * The answer to "Become a sponsor" while sponsorship is not open online: how to write to us, and how to help today. Mounted only
 * while it is open, so its keyboard behaviour (focus in, Tab kept inside, Escape closes, focus back on the button) lives exactly as
 * long as the dialog does, and nothing here touches `window` while the page is rendered.
 */
export function SponsorDialog ({ onClose }: { onClose: () => void }): JSX.Element {
  const t = useT('landing-sponsors')
  const dialog = useDialog<HTMLDivElement>(onClose)
  const { copied, copy } = useCopy(SPONSOR_EMAIL)
  const subject = encodeURIComponent(t('dialog.mailSubject'))
  return (
    <Dialog label={t('dialog.title')} closeLabel={t('dialog.close')} onClose={onClose} dialogRef={dialog}>
      <SponsorContact
        title={t('dialog.title')}
        lead={t('dialog.lead')}
        sponsor={{
          title: t('dialog.sponsor.title'),
          text: t('dialog.sponsor.text'),
          email: SPONSOR_EMAIL,
          mail: { href: `mailto:${SPONSOR_EMAIL}?subject=${subject}`, label: t('dialog.sponsor.mail') },
          copy: <CopyButton label={copied ? t('dialog.sponsor.copied') : t('dialog.sponsor.copyLabel')} onCopy={copy}>{copied ? t('dialog.sponsor.copied') : t('dialog.sponsor.copy')}</CopyButton>
        }}
        help={{
          title: t('dialog.help.title'),
          ways: HELP_WAYS.map((way) => ({ ...way, title: t(`dialog.help.ways.${way.id}.title`), text: t(`dialog.help.ways.${way.id}.text`) }))
        }}
      />
    </Dialog>
  )
}
