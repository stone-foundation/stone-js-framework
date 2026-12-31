// Load a pure component of the app (`.tsx`) from a test, with the modules it imports by a relative path, so a test can render it with
// `react-dom/server` and read the markup a visitor gets. The files are compiled with the TypeScript compiler (a dependency of the
// site) into a temporary folder that keeps their layout and shares the site's `node_modules`, so `react` resolves as it does in the app.
// Only for components that import `react` and other pure files: a hook or a view that needs the container cannot be rendered this way.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import ts from 'typescript'
import { ROOT } from './content.mjs'

const APP = path.join(ROOT, 'app')
const EXTENSIONS = ['.tsx', '.ts', '/index.tsx', '/index.ts']

/** Compile `entry` and what it imports by a relative path; returns the module namespace of the entry and a function that cleans up. */
export async function loadComponent (entry) {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-site-tsx-'))
  fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(out, 'node_modules'), 'dir')
  const done = new Set()

  const emit = (file) => {
    if (done.has(file)) return
    done.add(file)
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
      fileName: file
    })
    const text = outputText.replace(/(from\s+|import\s*\()'(\.{1,2}\/[^']+)'/g, (whole, lead, spec) => {
      const ext = EXTENSIONS.find((candidate) => fs.existsSync(path.resolve(path.dirname(file), spec + candidate)))
      if (ext === undefined) throw new Error(`${file} imports ${spec}, which is not a .ts or .tsx file of the app`)
      emit(path.resolve(path.dirname(file), spec + ext))
      return `${lead}'${spec}${ext.replace(/\.tsx?$/, '')}.mjs'`
    })
    const dest = path.join(out, path.relative(APP, file)).replace(/\.tsx?$/, '.mjs')
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, text)
  }

  emit(path.resolve(entry))
  const module = await import(pathToFileURL(path.join(out, path.relative(APP, path.resolve(entry))).replace(/\.tsx?$/, '.mjs')).href)
  return { module, clean: () => fs.rmSync(out, { recursive: true, force: true }) }
}
