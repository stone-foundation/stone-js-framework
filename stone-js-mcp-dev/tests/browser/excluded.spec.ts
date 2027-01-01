import { builder, removeModuleImports } from '@stone-js/cli'
import { generatedModule } from '../../src/cli'

/**
 * The browser build of `@stone-js/use-react` removes the imports of `stone.builder.browser.excludedModules`
 * from the files of the project, and the module the CLI plugin generates is one of them: it lives under
 * `.stone`, not in `node_modules`.
 *
 * The package has a browser entry of its own, so a build that keeps the import still runs. This is the
 * other half: a development tool has no business in a page at all, so the default list names it and the
 * import is gone before a bundler sees it.
 */
describe('the default exclusions of the browser build', () => {
  const excluded = builder.browser?.excludedModules ?? []

  it('name the package, which is a tool for development', () => {
    expect(excluded).toContain('@stone-js/mcp-dev')
  })

  it('remove the import of the module the plugin generates, and nothing else of it', () => {
    const source = removeModuleImports(generatedModule(), 'mcp-dev-context.mjs', (specifier) => excluded.includes(specifier))

    expect(source).toBeDefined()
    expect(source).not.toMatch(/\bimport\b[^\n]*['"]@stone-js\/mcp-dev['"]/)
    expect(source).toContain('export const mcpDevContextBlueprint')
    expect(source).toContain('onStart:')
  })
})
