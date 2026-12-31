import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { InternalLink } from '../common/Tx'
import { ErrorPanel } from '../../components/layout/ErrorPanel'

/** The status this view stands for. */
const NOT_FOUND = 404

/** What a visitor sees at an address that leads nowhere: what happened, and the ways back into the site. The words come from the `errors` catalog. */
export function NotFoundView (): JSX.Element {
  const t = useT('errors')
  return (
    <ErrorPanel
      code={NOT_FOUND}
      eyebrow={t('notFound.eyebrow')}
      title={t('notFound.title')}
      lede={t('notFound.lede')}
      actions={(
        <>
          <InternalLink to='/' className='btn btn-primary'>{t('notFound.actions.home')}</InternalLink>
          <InternalLink to='/docs' className='btn btn-ghost'>{t('notFound.actions.docs')}</InternalLink>
          <InternalLink to='/ecosystem' className='btn btn-ghost'>{t('notFound.actions.modules')}</InternalLink>
          <InternalLink to='/blog' className='btn btn-ghost'>{t('notFound.actions.blog')}</InternalLink>
        </>
      )}
    />
  )
}
