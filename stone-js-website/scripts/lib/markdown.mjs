// Turns a document of the site (a docs page, a blog article) into Markdown, from the same blocks the site draws.
//
// Pure on purpose: no file is read here. `scripts/build-markdown.mjs` hands over the document, its listings and the words it needs
// (the catalogs the site's own blocks read), so what a reader of the Markdown twin sees is what a visitor of the page sees, and the
// tests run it on small documents.
//
// A block becomes what Markdown has for it: headings, paragraphs, lists, tables, a blockquote for a callout, a fenced block for code
// with its language (and its file name as `title="..."`). A block that shows two paradigms (a `codetabs`, a prompt) emits BOTH, each
// under a short heading, because the twin has no switch and an agent that reads it must see both. The inline markup of a string
// (`<code>`, `<link to>`...) is the closed set `RichText` knows, and each tag has its Markdown.

/** Fill the `{{name}}` of a template, as the site's catalogs write them. A name with no value is left as it is. */
export const format = (template, values) => template.replace(/\{\{(\w+)\}\}/g, (whole, name) => (values[name] === undefined ? whole : String(values[name])))

const ENTITIES = { '&lt;': '<', '&gt;': '>', '&amp;': '&' }
const decode = (text) => text.replace(/&(?:lt|gt|amp);/g, (entity) => ENTITIES[entity])

/**
 * A pipe ends a table cell, so each one inside a cell is escaped. Backslashes stay as they are on
 * purpose: a table only unescapes `\|`, so doubling a backslash would show up in a code span.
 */
const escapePipes = (text) => text.split('|').join('\\|')

/** A code span: a backtick inside the code needs a longer fence around it. */
function codeSpan (code) {
  const longest = Math.max(0, ...[...code.matchAll(/`+/g)].map((m) => m[0].length))
  const fence = '`'.repeat(longest + 1)
  return longest > 0 ? `${fence} ${code} ${fence}` : `${fence}${code}${fence}`
}

/** The Markdown of an inline string. `site` is the origin; `pages` knows which paths have a twin (`docs`, `blog`). */
export function inline (text, ctx, { cell = false } = {}) {
  const spans = []
  const hold = (markdown) => { spans.push(markdown); return `\u0000${spans.length - 1}\u0000` }
  let out = text
    .replace(/<(?:code|kbd)>([\s\S]*?)<\/(?:code|kbd)>/g, (_, code) => hold(codeSpan(decode(code))))
    .replace(/<br\s*\/?>/g, cell ? '<br>' : '  \n')
    .replace(/<link\s+to="([^"]*)"\s*>([\s\S]*?)<\/link>/g, (_, to, label) => `[${label}](${internalUrl(to, ctx)})`)
    .replace(/<a\s+href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, label) => `[${label}](${href})`)
    .replace(/<strong>([\s\S]*?)<\/strong>/g, '**$1**')
    .replace(/<em>([\s\S]*?)<\/em>/g, '*$1*')
  out = decode(out).replace(/\u0000(\d+)\u0000/g, (_, i) => spans[Number(i)])
  return cell ? escapePipes(out).replace(/\n/g, '<br>') : out
}

/**
 * An address of the site, absolute. A page that has a Markdown twin is linked to its twin, since a reader of Markdown follows a
 * link to read, and an agent that follows one wants the page in the same form; anything else (the starters, the API reference)
 * is linked as it is.
 */
export function internalUrl (to, ctx) {
  const [route, hash] = to.split('#')
  const suffix = hash === undefined ? '' : `#${hash}`
  const path = route.length > 1 ? route.replace(/\/+$/, '') : route
  if (ctx.twinned(path)) return `${ctx.site}${path}.md${suffix}`
  return `${ctx.site}${to.startsWith('/') ? to : `/${to}`}`
}

const quote = (markdown) => markdown.split('\n').map((line) => (line === '' ? '>' : `> ${line}`)).join('\n')

/** The paradigm the two variants of a block stand for, and the heading each gets. */
const STYLES = ['declarative', 'imperative']

/**
 * Render a list of blocks.
 *
 * @param blocks - The blocks of the document.
 * @param ctx - `site`, `twinned(path)`, `snippets` (a Map of name to `{ code }`), `labels` (the site's catalogs), `words` (the
 *   twin's own words), `prompt(block)` (what a prompt block says, or `undefined`), and `level`: the depth of the heading the
 *   blocks sit under, which sets the depth of the headings they add.
 * @returns The Markdown, blocks separated by a blank line.
 */
export function renderBlocks (blocks, ctx) {
  const state = { depth: ctx.level }
  const out = []
  const push = (markdown) => { if (markdown !== undefined && markdown !== '') out.push(markdown) }
  for (const block of blocks) push(renderBlock(block, ctx, state))
  return out.join('\n\n')
}

/** The body of a callout, a principle or a definition: inline text, or blocks. */
const body = (value, ctx, state) => (typeof value === 'string' ? inline(value, ctx) : renderBlocks(value, { ...ctx, level: state.depth }))

const heading = (depth, text) => `${'#'.repeat(Math.min(depth, 6))} ${text}`

/** A fenced block: the language, and the file name when the block has one. */
function fence (code, lang, file) {
  const longest = Math.max(2, ...[...code.matchAll(/`{3,}/g)].map((m) => m[0].length))
  const ticks = '`'.repeat(longest + 1)
  const info = [lang ?? 'ts', file === undefined ? undefined : `title="${file}"`].filter(Boolean).join(' ')
  return `${ticks}${info}\n${code}\n${ticks}`
}

const listing = (ctx, name) => ctx.snippets.get(name)?.code ?? `missing snippet ${name}`

/** Both paradigms of one listing, each under a heading one level below the section the block sits in. */
function paradigms (decl, imp, lang, file, ctx, state) {
  const level = state.depth + 1
  return [
    heading(level, ctx.labels.docs.paradigm.declarative), fence(decl, lang, file),
    heading(level, ctx.labels.docs.paradigm.imperative), fence(imp, { ts: 'js', tsx: 'jsx', undefined: 'js' }[lang] ?? lang, file)
  ].join('\n\n')
}

function renderBlock (block, ctx, state) {
  const { labels, words } = ctx
  switch (block.type) {
    case 'h2':
      state.depth = ctx.level + 1
      return heading(state.depth, inline(block.text, ctx))
    case 'h3':
      state.depth = ctx.level + 2
      return heading(state.depth, inline(block.text, ctx))
    case 'p':
      return inline(block.text, ctx)
    case 'list':
      return block.items.map((item, i) => `${block.ordered === true ? `${i + 1}.` : '-'} ${inline(item, ctx).replace(/\n/g, '\n   ')}`).join('\n')
    case 'code':
      return fence(listing(ctx, block.snippet), block.lang, block.file)
    case 'codetabs':
      return paradigms(listing(ctx, block.decl), listing(ctx, block.imp), block.lang, block.file, ctx, state)
    case 'codegroup':
      return block.files.map((file) => (file.code !== undefined
        ? fence(listing(ctx, file.code), file.lang, file.name)
        : paradigms(listing(ctx, file.decl), listing(ctx, file.imp), file.lang, file.name, ctx, state))).join('\n\n')
    case 'callout': {
      const kind = block.kind ?? 'note'
      const title = block.title ?? labels.blocks.callout[kind]
      return quote(`**${inline(title, ctx)}**\n\n${body(block.body, ctx, state)}`)
    }
    case 'principle':
      return `**${labels.blocks.principle.principle}**\n\n${body(block.principle, ctx, state)}\n\n**${labels.blocks.principle.incarnation}**\n\n${body(block.incarnation, ctx, state)}`
    case 'define': {
      const head = `**${block.term}** (${labels.blocks.define.tag})`
      return typeof block.body === 'string' ? `${head}: ${inline(block.body, ctx)}` : `${head}\n\n${body(block.body, ctx, state)}`
    }
    case 'aphorism':
      return quote(block.cite === undefined ? inline(block.text, ctx) : `${inline(block.text, ctx)}\n\n${block.cite}`)
    case 'props': {
      const hasDefault = block.rows.some((row) => row.default !== undefined)
      const head = [block.nameHeader ?? labels.blocks.props.name, labels.blocks.props.type, ...(hasDefault ? [labels.blocks.props.default] : []), labels.blocks.props.description]
      const rows = block.rows.map((row) => [
        `${codeSpan(row.name)}${row.required === true ? ` (${labels.blocks.props.required})` : ''}`,
        escapePipes(codeSpan(row.type)),
        ...(hasDefault ? [row.default === undefined ? '' : escapePipes(codeSpan(row.default))] : []),
        inline(row.desc, ctx, { cell: true })
      ])
      return table(head, rows)
    }
    case 'table':
      return table(block.head.map((cell) => inline(cell, ctx, { cell: true })), block.rows.map((row) => row.map((cell) => inline(cell, ctx, { cell: true }))))
    case 'seealso':
      return `**${labels.blocks.seeAlso}**\n\n${block.links.map((link) => `- [${link.title}](${internalUrl(link.path, ctx)})`).join('\n')}`
    case 'glossary':
      return block.terms.map((term) => `- **${term.term}**${term.dim === undefined ? '' : ` (${format(labels.blocks.glossary.dimension, { name: term.dim })})`}: ${inline(term.def, ctx)}`).join('\n')
    case 'button':
      return `[${inline(block.text, ctx)}](${block.href.startsWith('/') ? internalUrl(block.href, ctx) : block.href})`
    case 'lifecycle':
      return [
        block.caption === undefined ? undefined : `*${inline(block.caption, ctx)}*`,
        block.stages.map((stage, i) => `${i + 1}. **${stage.title}** (${stage.phase}${stage.collapse === true ? `, ${labels.blocks.lifecycle.runTime}` : ''}): ${inline(stage.detail, ctx)}${stage.hooks === undefined || stage.hooks.length === 0 ? '' : ` ${words.hooks}: ${stage.hooks.map((hook) => codeSpan(hook)).join(', ')}.`}`).join('\n')
      ].filter(Boolean).join('\n\n')
    case 'diagram': {
      const name = (i) => { const node = block.nodes[i]; return node.sub === undefined ? node.label : `${node.label} (${node.sub})` }
      const arrow = { to: '->', both: '<->', none: '--' }
      const edges = (block.edges ?? []).map((edge) => `- ${name(edge.from)} ${arrow[edge.dir ?? 'to']} ${name(edge.to)}${edge.label === undefined ? '' : `: ${edge.label}`}`)
      const nodes = edges.length > 0 ? [] : block.nodes.map((node, i) => `- ${name(i)}`)
      return [`*${words.diagram}: ${block.caption}*`, [...edges, ...nodes].join('\n')].filter((part) => part !== '').join('\n\n')
    }
    case 'catalog':
      return ctx.catalog === undefined ? undefined : ctx.catalog(ctx, state)
    case 'prompt':
      return renderPrompt(block, ctx, state)
    default:
      return undefined
  }
}

/** A Markdown table. */
function table (head, rows) {
  return [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((row) => `| ${row.join(' | ')} |`)].join('\n')
}

/**
 * A prompt block: the prompt the site shows in this slot, filled, once per style (the page has a switch, the twin has both).
 * Nothing is emitted when no prompt is allowed there yet (`ctx.prompt` answers `undefined`): a prompt that relies on an unreleased
 * command is hidden on the page and hidden here.
 */
function renderPrompt (block, ctx, state) {
  const chosen = ctx.prompt?.(block)
  if (chosen === undefined) return undefined
  const level = state.depth + 1
  return [
    `**${chosen.kind}: ${chosen.title}**`,
    chosen.summary,
    ...STYLES.flatMap((style) => [heading(level, chosen.styles[style]), fence(chosen.text[style], 'text')]),
    chosen.note
  ].filter((part) => part !== undefined && part !== '').join('\n\n')
}

/**
 * A whole document: its title, where it lives, its lead and its blocks.
 *
 * @param entry - `{ title, url, lead, blocks, lines }`: `lines` are the lines under the title (canonical URL, version...).
 * @param ctx - See `renderBlocks`; `level` is the depth of the title (1 for a twin, 2 for a page inside `llms-full.txt`).
 */
export function renderDocument (entry, ctx) {
  const head = [heading(ctx.level, entry.title), entry.lines.join('\n')]
  const blocks = renderBlocks(entry.blocks, ctx)
  return [...head, inline(entry.lead, ctx), blocks].filter((part) => part !== '').join('\n\n') + '\n'
}
