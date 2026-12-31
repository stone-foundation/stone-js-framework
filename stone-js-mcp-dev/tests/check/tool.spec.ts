import { readFileSync } from 'node:fs'
import { stoneApp } from '@stone-js/core'
import type { IBlueprint } from '@stone-js/core'
import { publishAppContext } from '../../src/appContext'
import { bootForCheck } from '../../src/check/boot'
import { CHECK_TOOL_NAME, createCheckTool } from '../../src/check/tool'
import { declarative, imperative } from './support/apps'
import { validate } from './support/jsonSchema'
import { makeProject, removeProjects } from './support/project'

const schema = JSON.parse(readFileSync(new URL('../../check.schema.json', import.meta.url), 'utf-8'))

/** What `stone dev` leaves in a project: the application's configuration, published by its own hook. */
async function publishedProject (modules: unknown[], files: Record<string, string | Record<string, unknown>> = {}): Promise<string> {
  let blueprint: IBlueprint | undefined
  await bootForCheck({ stoneApp: stoneApp as any, modules, configure: (current) => { blueprint = current } })

  const root = makeProject({ 'package.json': { scripts: { test: 'stone test' } }, ...files })
  publishAppContext(blueprint as IBlueprint, root)

  return root
}

afterEach(removeProjects)

describe('the stone_check tool', () => {
  it('is named stone_check, says what it does, and takes no argument', () => {
    const tool = createCheckTool('/nowhere')

    expect(tool.name).toBe(CHECK_TOOL_NAME)
    expect(tool.name).toBe('stone_check')
    expect(tool.description).toContain('stone check --json')
    expect(tool.inputSchema).toBeUndefined()
  })

  it.each([['declarative', declarative], ['imperative', imperative]])('answers with the same document as `stone check --json`, for a %s application', async (_flavour, apps) => {
    const root = await publishedProject(apps().noAdapter)
    const report: any = createCheckTool(root).handler({})

    expect(validate(report, schema)).toEqual([])
    expect(report).toMatchObject({ ran: true, ok: false, strict: false, app: { name: 'NoAdapter' } })
    expect(report.findings.map((finding: any) => finding.code)).toEqual(['STONE_CHECK_NO_ADAPTER'])
  })

  it('finds nothing in an application that is in order, and judges the project beside it', async () => {
    const root = await publishedProject(declarative().passing)

    expect((createCheckTool(root).handler({}) as any)).toMatchObject({ ran: true, ok: true, summary: { errors: 0, warnings: 0, infos: 0 } })

    const noTests = await publishedProject(declarative().passing, { 'package.json': { scripts: {} } })
    const report: any = createCheckTool(noTests).handler({})

    expect(report.findings.map((finding: any) => finding.code)).toEqual(['STONE_CHECK_NO_TEST_SCRIPT'])
  })

  it('says what to run when no application has published its configuration, instead of guessing', () => {
    const report: any = createCheckTool(makeProject({})).handler({})

    expect(validate(report, schema)).toEqual([])
    expect(report.ran).toBe(false)
    expect(report.error.message).toContain('.stone/app-context.json does not exist')
    expect(report.error.fix).toContain('`stone check --json`')
    expect(report.error.fix).toContain('`stone dev`')
  })

  it('reads the working directory when it is not told which project to read', async () => {
    const root = await publishedProject(declarative().noAdapter)
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root)

    try {
      expect((createCheckTool().handler({}) as any).findings[0].code).toBe('STONE_CHECK_NO_ADAPTER')
    } finally {
      cwd.mockRestore()
    }
  })
})
