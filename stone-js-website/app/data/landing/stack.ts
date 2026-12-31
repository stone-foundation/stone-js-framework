import { listing } from './listing'
import schema from '../snippets/landing/stack.schema.txt?raw'
import api from '../snippets/landing/stack.api.txt?raw'
import web from '../snippets/landing/stack.web.txt?raw'
import mobile from '../snippets/landing/stack.mobile.txt?raw'

/**
 * The four files of the "one stack" card: which files, in which order, and their listings (text files, not code: no tool
 * that reads source text rewrites them). The word on a tab and the sentence under a listing are copy, in the
 * `landing-stack` catalog, keyed by `key`.
 */
export type StackFileKey = 'schema' | 'api' | 'web' | 'mobile'

export interface StackFile {
  key: StackFileKey
  /** The file's path, as it appears on its tab. */
  name: string
  source: string
}

/** The folder the files sit in. */
export const STACK_ROOT = 'app/'

export const STACK_FILES: readonly StackFile[] = [
  { key: 'schema', name: 'schemas/NewTask.ts', source: listing(schema) },
  { key: 'api', name: 'TasksHandler.ts', source: listing(api) },
  { key: 'web', name: 'NewTaskPage.tsx', source: listing(web) },
  { key: 'mobile', name: 'NewTaskScreen.tsx', source: listing(mobile) }
]
