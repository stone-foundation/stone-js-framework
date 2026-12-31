import { JSX, useState } from 'react'
import { highlight } from '../../lib/highlight'
import { CheckIcon, CopyIcon } from '../icons/Icons'

/** The words of a code block's controls. */
export interface CodeLabels {
  copy: string
  copied: string
  /** The accessible name of the copy button. */
  copyCode: string
  declarative: string
  imperative: string
}

/** A copy-to-clipboard button that confirms briefly once the text is copied. */
function CopyButton ({ getText, labels }: { getText: () => string, labels: CodeLabels }): JSX.Element {
  const [copied, setCopied] = useState(false)

  const copy = (): void => {
    const text = getText()
    const done = (): void => { setCopied(true); setTimeout(() => setCopied(false), 1600) }
    if (navigator.clipboard?.writeText !== undefined) {
      void navigator.clipboard.writeText(text).then(done, () => {})
    } else {
      const ta = document.createElement('textarea')
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'
      document.body.appendChild(ta); ta.select()
      try { document.execCommand('copy'); done() } catch {}
      document.body.removeChild(ta)
    }
  }

  return (
    <button className={`copy-btn ${copied ? 'copied' : ''}`} onClick={copy} aria-label={copied ? labels.copied : labels.copyCode}>
      {copied ? <><CheckIcon />{labels.copied}</> : <><CopyIcon />{labels.copy}</>}
    </button>
  )
}

/** A highlighted block with an aligned line-number gutter. */
function Block ({ code, lang }: { code: string, lang: string }): JSX.Element {
  const count = code.split('\n').length
  return (
    <div className='code-scroll'>
      <span className='code-gutter' aria-hidden='true'>
        {Array.from({ length: count }, (_, i) => <span key={i}>{i + 1}</span>)}
      </span>
      <pre className={`language-${lang}`}><code dangerouslySetInnerHTML={{ __html: highlight(code, lang) }} /></pre>
    </div>
  )
}

/** The paradigm the visitor chose, read when the copy button is pressed (never while rendering). */
function imperativeChosen (): boolean {
  return typeof document !== 'undefined' && document.documentElement.getAttribute('data-paradigm') === 'imperative'
}

/** The two paradigm names, shown in the bar of a listing that has both variants (CSS reveals the chosen one). */
function ParadigmTags ({ labels }: { labels: CodeLabels }): JSX.Element {
  return (
    <span className='code-para'>
      <span className='cp cp-decl'>{labels.declarative}</span>
      <span className='cp cp-imp'>{labels.imperative}</span>
    </span>
  )
}

export interface CodeProps {
  code: string
  file?: string
  lang?: string
  labels: CodeLabels
}

/** A single code block: highlighted (the same on the server and in the browser), numbered, with a copy button. */
export function Code ({ code, file, lang = 'ts', labels }: CodeProps): JSX.Element {
  return (
    <div className='doc-code'>
      {file !== undefined ? <div className='code-bar'><span className='code-file'>{file}</span><span className='code-lang'>{lang}</span></div> : null}
      <div className='code-body'>
        <CopyButton getText={() => code} labels={labels} />
        <Block code={code} lang={lang} />
      </div>
    </div>
  )
}

export interface CodeTabsProps {
  /** The declarative (decorators) and imperative (`define*`) versions of the same code. */
  decl: string
  imp: string
  file?: string
  lang?: string
  labels: CodeLabels
}

/** Paradigm-aware code: both variants are rendered, the paradigm switch reveals one through CSS. Copy copies the one shown. */
export function CodeTabs ({ decl, imp, file, lang = 'ts', labels }: CodeTabsProps): JSX.Element {
  return (
    <div className='doc-code codetabs'>
      {file !== undefined ? <div className='code-bar'><span className='code-file'>{file}</span><ParadigmTags labels={labels} /></div> : null}
      <div className='code-body'>
        <CopyButton getText={() => (imperativeChosen() ? imp : decl)} labels={labels} />
        <div className='p-decl'><Block code={decl} lang={lang} /></div>
        <div className='p-imp'><Block code={imp} lang={lang} /></div>
      </div>
    </div>
  )
}

/** One file of a {@link CodeGroup}: a single `code`, or a `decl` and `imp` pair. */
export interface CodeFile {
  name: string
  lang?: string
  code?: string
  decl?: string
  imp?: string
}

/** The visible code of a file, honouring the chosen paradigm. */
function fileText (f: CodeFile): string {
  if (f.code !== undefined) return f.code
  return (imperativeChosen() ? f.imp : f.decl) ?? f.decl ?? f.imp ?? ''
}

/**
 * A file's body. A file toggles between declarative and imperative only when it carries both; a file with a single
 * variant is common to both paradigms and stays visible whichever is chosen, so nothing blanks out.
 */
function FileBody ({ f }: { f: CodeFile }): JSX.Element {
  const lang = f.lang ?? 'ts'
  if (f.code !== undefined) return <Block code={f.code} lang={lang} />
  if (f.decl !== undefined && f.imp !== undefined) {
    return (
      <>
        <div className='p-decl'><Block code={f.decl} lang={lang} /></div>
        <div className='p-imp'><Block code={f.imp} lang={lang} /></div>
      </>
    )
  }
  return <Block code={f.decl ?? f.imp ?? ''} lang={lang} />
}

/** A multi-file listing with a tab per file. Each file can carry both paradigms. */
export function CodeGroup ({ files, labels }: { files: CodeFile[], labels: CodeLabels }): JSX.Element {
  const [active, setActive] = useState(0)
  const current = files[active] ?? files[0]

  return (
    <div className='doc-code codegroup'>
      <div className='code-tabs' role='tablist'>
        {files.map((f, i) => (
          <button key={f.name} role='tab' aria-selected={i === active} className={`code-tab ${i === active ? 'active' : ''}`} onClick={() => setActive(i)}>
            {f.name}
          </button>
        ))}
        {files.some((f) => f.decl !== undefined && f.imp !== undefined) && <ParadigmTags labels={labels} />}
      </div>
      <div className='code-body'>
        <CopyButton getText={() => fileText(current)} labels={labels} />
        {files.map((f, i) => (
          <div key={f.name} style={{ display: i === active ? undefined : 'none' }}>
            <FileBody f={f} />
          </div>
        ))}
      </div>
    </div>
  )
}
