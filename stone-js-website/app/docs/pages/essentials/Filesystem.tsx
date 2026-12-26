import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/essentials/filesystem'

const STANDALONE = `
import { StorageManager } from '@stone-js/filesystem'

const storage = StorageManager.create()   // a 'local' disk, rooted at the working directory

await storage.disk('local').put('reports/today.txt', 'ready')
const text = await storage.disk('local').getText('reports/today.txt')   // 'ready'
`

const UPLOAD_DECL = `
import { StorageManager } from '@stone-js/filesystem'
import { BadRequestError, IncomingHttpEvent } from '@stone-js/http-core'
import { Post, EventHandler } from '@stone-js/router'

@EventHandler('/')
export class Uploads {
  private readonly storage: StorageManager
  constructor ({ storage }: { storage: StorageManager }) { this.storage = storage }

  @Post('/import')
  async import (event: IncomingHttpEvent) {
    const [file] = event.getFile('csv') ?? []   // the files of one field: UploadedFile[]
    if (file === undefined) throw new BadRequestError('A csv file is required')
    await this.storage.disk('local').put(\`imports/\${file.getClientOriginalName()}\`, file.getContent())
    return { imported: true }
  }
}
`

const UPLOAD_IMP = `
import { StorageManager } from '@stone-js/filesystem'
import { BadRequestError, IncomingHttpEvent } from '@stone-js/http-core'
import { defineRoutes } from '@stone-js/router'

const importCsv = ({ storage }) => async (event: IncomingHttpEvent) => {
  const [file] = event.getFile('csv') ?? []   // the files of one field: UploadedFile[]
  if (file === undefined) throw new BadRequestError('A csv file is required')
  await storage.disk('local').put(\`imports/\${file.getClientOriginalName()}\`, file.getContent())
  return { imported: true }
}

export const routes = defineRoutes([
  [importCsv, { path: '/import', method: 'POST', isFactory: true }]
])
`

const IMPORT_MODULE = `
import { importModule } from '@stone-js/filesystem'

interface Overrides { pageSize: number }

// No file at that path is an answer: undefined, so an optional file can be skipped.
const overrides = await importModule<Overrides>('app/overrides.mjs')
const pageSize = overrides?.pageSize ?? 20

// A file that is there but cannot be loaded is a defect, and it rejects with its own error.
try {
  await importModule('app/broken.mjs')   // a syntax error, a throw, an import that resolves to nothing
} catch (error) {
  console.error('app/broken.mjs is broken:', error)   // report it: it is not an absent file
}
`

/**
 * Essentials: filesystem & storage.
 */
@Page(PATH, { layout: 'docs' })
export class Filesystem implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Filesystem & storage',
      description: 'Read and write files through a storage abstraction, handle uploads, and resolve project paths, without hard-coding the platform’s file layout.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Essentials' title='Filesystem & storage' />
        <Lead>
          <code>@stone-js/filesystem</code> gives file access the same treatment as everything else: an
          abstraction you code against, not a platform's raw <code>fs</code>. You get a storage manager
          with named disks, typed uploaded files, and helpers that resolve project paths so nothing
          hard-codes a directory layout.
        </Lead>

        <H2>Storage disks</H2>
        <p>
          A <code>StorageManager</code> exposes named disks; each disk (like <code>LocalFileSystem</code>)
          implements the same contract. Code against the disk, and swap the driver, local, cloud,
          in-memory, without touching call sites. <code>@stone-js/filesystem</code> ships the manager
          as a class, with a <code>local</code> disk rooted at the working directory; enabling{' '}
          <code>@stone-js/cloud-file</code> is what binds it in the container as <code>storage</code>,
          to inject as below, and adds the cloud disks.
        </p>
        <Code file='app/Reports.ts'>{`constructor ({ storage }) { this.disk = storage.disk('local') }

async save (name: string, contents: string) {
  await this.disk.put(\`reports/\${name}\`, contents)
}

async load (name: string) {
  if (!(await this.disk.exists(\`reports/\${name}\`))) return undefined
  return this.disk.get(\`reports/\${name}\`)
}`}</Code>

        <p>
          On its own, create the manager where you need it:
        </p>
        <Code file='app/reports.ts'>{STANDALONE}</Code>

        <H3>The disk contract</H3>
        <PropsTable nameHeader='Method' rows={[
          { name: 'get(path)', type: '(path) => contents', desc: 'Read a file.' },
          { name: 'put(path, contents)', type: '(path, data) => void', desc: 'Write a file.' },
          { name: 'exists(path)', type: '(path) => boolean', desc: 'Whether a file exists.' },
          { name: 'delete(path)', type: '(path) => void', desc: 'Remove a file.' },
          { name: 'copy / move(from, to)', type: '(from, to) => void', desc: 'Copy or move a file.' },
          { name: 'files(dir)', type: '(dir) => string[]', desc: 'List files in a directory.' },
          { name: 'url(path)', type: '(path) => string', desc: 'A URL for a stored file, where the driver supports it.' }
        ]} />

        <H2>Uploaded files</H2>
        <p>
          A multipart upload arrives as an <code>UploadedFile</code>, read off the event, which you can
          inspect and store through a disk. This is the file side of the incoming event, and it needs
          the adapter's files middleware: without it the request arrives with no files at all. See{' '}
          <a href='/docs/essentials/incoming-event'>Incoming event</a> to register it.
        </p>
        <CodeTabs file='app/Uploads.ts' decl={UPLOAD_DECL} imp={UPLOAD_IMP} />

        <H2>Path helpers</H2>
        <p>
          Resolve project locations without assembling paths by hand. Each helper joins its arguments
          onto a well-known root, so code stays correct wherever the app is built or run.
        </p>
        <PropsTable nameHeader='Helper' rows={[
          { name: 'basePath(...p)', type: '(...string) => string', desc: 'From the project root.' },
          { name: 'appPath(...p)', type: '(...string) => string', desc: 'From the app/ directory.' },
          { name: 'distPath(...p)', type: '(...string) => string', desc: 'From the build output.' },
          { name: 'buildPath(...p)', type: '(...string) => string', desc: 'From the build working directory.' },
          { name: 'tmpPath(...p)', type: '(...string) => string', desc: 'From a temp directory.' },
          { name: 'getFileHash(path)', type: '(path) => string', desc: 'A content hash for a file.' },
          { name: 'importModule(path)', type: '(path) => Promise<mod | undefined>', desc: 'Import a module by path, from the project root. undefined when no file is there; rejects, with the original error, when the file is there but cannot be loaded.' }
        ]} />

        <p>
          <code>importModule</code> tells a module that is absent from one that is broken. A path with no
          file behind it answers <code>undefined</code>, which is what lets you look for an optional file
          and carry on without it. A file that is there but cannot be loaded, a syntax error, an exception
          while it is evaluated, an import inside it that cannot be resolved, rejects with the original
          error, so a broken file is reported and never mistaken for a missing one.
        </p>
        <Code file='app/overrides.ts'>{IMPORT_MODULE}</Code>

        <Callout kind='note' title='Filesystem is a context capability'>
          Disk access is a platform capability, not domain logic. Inject the storage manager and keep
          handlers working with a disk, so a handler that saves a report does not care whether the disk
          is local in dev and cloud in production.
        </Callout>

        <SeeAlso links={[
          { title: 'Incoming event', path: '/docs/essentials/incoming-event' },
          { title: 'Service container & DI', path: '/docs/foundations/container' },
          { title: 'Configuration', path: '/docs/essentials/configuration' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
