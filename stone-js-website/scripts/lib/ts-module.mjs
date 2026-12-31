// Load one of the app's TypeScript modules as it is, from a build script.
//
// Some of the app's data and helpers are pure (`app/data/ecosystem.ts`, `app/lib/prompts.ts`): they import nothing but types. The
// scripts that must say what the app says read them through this rather than copy them, so the script and the site cannot
// disagree. The types are removed with the TypeScript compiler (a dependency of the site), so it works on any Node, and a module
// that grows a runtime import fails here, loudly, instead of reading a stale copy.
import fs from 'node:fs'
import ts from 'typescript'

/** Import a self-contained `.ts` file. */
export async function importTs (file) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: file
  })
  if (/^\s*(?:import|export)\s[^;]*\sfrom\s+['"]\.{1,2}\//m.test(outputText)) throw new Error(`${file} imports another module at runtime: it cannot be read on its own`)
  return await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}
