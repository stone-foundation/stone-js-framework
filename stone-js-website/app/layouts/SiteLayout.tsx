import { ReactNode } from 'react'
import { SiteShellView } from '../views/chrome/SiteShellView'
import { IPageLayout, PageLayout, PageLayoutRenderContext } from '@stone-js/use-react'

/**
 * The frame of the marketing and content pages. Pages opt in with `@Page(path, { layout: 'site' })`.
 * A layout, like a page, only picks the view: the shell is `SiteShellView`.
 */
@PageLayout({ name: 'site' })
export class SiteLayout implements IPageLayout {
  render ({ children }: PageLayoutRenderContext): ReactNode {
    return <SiteShellView>{children}</SiteShellView>
  }
}
