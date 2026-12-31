import { JSX } from 'react'
import { useT } from '../../hooks/useT'
import { useCopy } from '../../hooks/useCopy'
import { SHARE_NETWORKS } from '../../data/blog'
import { shareLinks } from '../../lib/share'
import { ShareBar } from '../../components/blog/ShareBar'

/** How long "Copied" stays on the button. */
const CONFIRM_MS = 1600

/**
 * The share bar of an article: the networks' links, a copy-link button and, on a phone, the native share sheet. The clipboard
 * and the share sheet are touched when the visitor clicks, never while rendering.
 */
export function ArticleShare ({ url, title }: { url: string, title: string }): JSX.Element {
  const t = useT('blog')
  const { copied, copy } = useCopy(url, CONFIRM_MS)

  const share = (): void => {
    if (typeof navigator !== 'undefined' && navigator.share !== undefined) void navigator.share({ title, url }).catch(() => {})
    else copy()
  }

  return (
    <ShareBar
      groupLabel={t('article.share.group')}
      label={t('article.share.label')}
      links={shareLinks(SHARE_NETWORKS, url, title)}
      copyLabel={t('article.share.copy')}
      copiedLabel={t('article.share.copied')}
      copied={copied}
      onCopy={copy}
      nativeLabel={t('article.share.native')}
      nativeName={t('article.share.nativeName')}
      onNative={share}
    />
  )
}
