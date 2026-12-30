import { JSX, ReactNode } from 'react'
import { useT } from '../../hooks/useT'
import type { Translator } from '@stone-js/i18n'
import { plain } from '../../lib/plain'
import { slug } from '../../lib/slug'
import { Rich, InternalLink } from './Tx'
import { Aphorism } from '../../components/content/Aphorism'
import { Callout } from '../../components/content/Callout'
import { Code, CodeGroup, CodeLabels, CodeTabs } from '../../components/content/Code'
import { Define } from '../../components/content/Define'
import { Diagram } from '../../components/content/Diagram'
import { DocTable } from '../../components/content/DocTable'
import { Glossary } from '../../components/content/Glossary'
import { Heading } from '../../components/content/Heading'
import { Lifecycle } from '../../components/content/Lifecycle'
import { ActionLink, ItemList, Paragraph } from '../../components/content/Paragraph'
import { Principle } from '../../components/content/Principle'
import { PropsTable } from '../../components/content/PropsTable'
import { SeeAlso } from '../../components/content/SeeAlso'
import { ModuleCatalogView } from './ModuleCatalogView'
import { PromptView } from './PromptView'
import type { DocBlock, DocBody } from '../../contracts/content/docs'

/** What every block needs to be drawn: the words of the interface and the page's code listings. */
interface Context {
  t: Translator
  labels: CodeLabels
  snippets: Record<string, string>
}

const GLOSSARY = '/docs/reference/glossary'

/** Look a listing up by name. A missing one is a content bug the content check catches, so it is shown, not hidden. */
const listing = (ctx: Context, name: string): string => ctx.snippets[name] ?? `missing snippet ${name}`

/** A body is inline content or blocks. */
function body (value: DocBody, ctx: Context): ReactNode {
  return typeof value === 'string' ? <Rich text={value} /> : blocks(value, ctx)
}

function blocks (list: DocBlock[], ctx: Context): ReactNode[] {
  return list.map((block, i) => <BlockView key={i} block={block} ctx={ctx} />)
}

/** One block of an article, drawn by the matching component. */
function BlockView ({ block, ctx }: { block: DocBlock, ctx: Context }): JSX.Element | null {
  const { t, labels } = ctx
  switch (block.type) {
    case 'h2':
    case 'h3': {
      // An anchored section (the docs) or a plain heading (the blog): the id is what tells them apart.
      if (block.id === undefined) {
        const Tag = block.type
        return <Tag><Rich text={block.text} /></Tag>
      }
      return <Heading level={block.type === 'h2' ? 2 : 3} id={block.id} label={plain(block.text)}><Rich text={block.text} /></Heading>
    }
    case 'p':
      return <Paragraph><Rich text={block.text} /></Paragraph>
    case 'list':
      return <ItemList ordered={block.ordered} items={block.items.map((item, i) => <Rich key={i} text={item} />)} />
    case 'code':
      return <Code code={listing(ctx, block.snippet)} file={block.file} lang={block.lang} labels={labels} />
    case 'codetabs':
      return <CodeTabs decl={listing(ctx, block.decl)} imp={listing(ctx, block.imp)} file={block.file} lang={block.lang} labels={labels} />
    case 'codegroup':
      return (
        <CodeGroup
          labels={labels}
          files={block.files.map((f) => ({
            name: f.name,
            lang: f.lang,
            code: f.code !== undefined ? listing(ctx, f.code) : undefined,
            decl: f.decl !== undefined ? listing(ctx, f.decl) : undefined,
            imp: f.imp !== undefined ? listing(ctx, f.imp) : undefined
          }))}
        />
      )
    case 'callout': {
      const kind = block.kind ?? 'note'
      return <Callout kind={kind} label={block.title ?? t(`callout.${kind}`)}>{body(block.body, ctx)}</Callout>
    }
    case 'principle':
      return (
        <Principle
          principleLabel={t('principle.principle')}
          incarnationLabel={t('principle.incarnation')}
          principle={body(block.principle, ctx)}
          incarnation={body(block.incarnation, ctx)}
        />
      )
    case 'define':
      return (
        <Define term={block.term} tag={t('define.tag')} moreLabel={t('define.more')} moreHref={`${GLOSSARY}#${block.glossary ?? slug(block.term)}`} link={InternalLink}>
          {body(block.body, ctx)}
        </Define>
      )
    case 'aphorism':
      return <Aphorism cite={block.cite}><Rich text={block.text} /></Aphorism>
    case 'props':
      return (
        <PropsTable
          headers={{ name: block.nameHeader ?? t('props.name'), type: t('props.type'), default: t('props.default'), description: t('props.description') }}
          requiredLabel={t('props.required')}
          rows={block.rows.map((r) => ({ name: r.name, type: r.type, default: r.default, required: r.required, desc: <Rich text={r.desc} /> }))}
        />
      )
    case 'table':
      return <DocTable head={block.head.map((h, i) => <Rich key={i} text={h} />)} rows={block.rows.map((row) => row.map((cell, i) => <Rich key={i} text={cell} />))} />
    case 'seealso':
      return <SeeAlso title={t('seeAlso')} links={block.links} link={InternalLink} />
    case 'glossary':
      return (
        <Glossary
          entries={block.terms.map((term) => ({
            id: slug(term.term),
            term: term.term,
            tag: term.dim !== undefined ? t('glossary.dimension', { name: term.dim }) : undefined,
            definition: <Rich text={term.def} />
          }))}
        />
      )
    case 'button':
      return <ActionLink href={block.href}><Rich text={block.text} /></ActionLink>
    case 'lifecycle':
      return <Lifecycle stages={block.stages} caption={block.caption} collapseLabel={t('lifecycle.runTime')} />
    case 'diagram':
      return <Diagram layout={block.layout} height={block.height} caption={block.caption} nodes={block.nodes} edges={block.edges} />
    case 'catalog':
      return <ModuleCatalogView />
    case 'prompt':
      return <PromptView slot={block.slot} module={block.module} />
    default:
      return null
  }
}

/**
 * The blocks of an article (a docs page or a blog post), each drawn by its component. The words of the interface (the labels of a callout, of the
 * copy button, of a table) come from the `docs` catalog; the words of the article are in the blocks themselves.
 */
export function BlocksView ({ blocks: list, snippets }: { blocks: DocBlock[], snippets: Record<string, string> }): JSX.Element {
  const t = useT('blocks')
  const labels: CodeLabels = {
    copy: t('code.copy'),
    copied: t('code.copied'),
    copyCode: t('code.copyCode'),
    declarative: t('code.declarative'),
    imperative: t('code.imperative')
  }
  return <>{blocks(list, { t, labels, snippets })}</>
}
