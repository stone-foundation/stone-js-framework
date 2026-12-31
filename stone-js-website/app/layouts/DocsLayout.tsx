import { ReactNode } from 'react'
import { DocShellView } from '../views/docs/DocShellView'
import { IPageLayout, PageLayout, PageLayoutRenderContext } from '@stone-js/use-react'

/** The frame of the documentation. Pages opt in with `@Page(path, { layout: 'docs' })`. A layout only picks the view. */
@PageLayout({ name: 'docs' })
export class DocsLayout implements IPageLayout {
  render ({ children }: PageLayoutRenderContext): ReactNode {
    return <DocShellView>{children}</DocShellView>
  }
}
