import { StoneFactory } from '@stone-js/core'
import { RouterError } from '../src/errors/RouterError'
import { defineRoutes } from '../src/blueprint/KernelUtils'
import { routerBlueprint } from '../src/options/RouterBlueprint'

/**
 * A routing mistake carries a stable `code` and a docs pointer, so a tool (an assistant, a CI log
 * parser, `stone check`) recognises it by what it is and not by how it is worded. These boot the
 * application for real: the only thing replaced is the adapter, which would otherwise bind a port.
 */

class TasksController { list (): any { return {} } }
class ArchiveController { index (): any { return {} } }

const on = (module: any, action: string, path: string, options: Record<string, unknown> = {}): any => ({
  path, method: 'GET', handler: { module, action, isClass: true }, ...options
})

const adapter = { stone: { adapter: { resolver: () => ({ run: async () => 'serving' }) } } }

/** Boot the application and return the error it stops with. */
const failure = async (...definitions: any[]): Promise<RouterError> => {
  try {
    await StoneFactory.create({ modules: [adapter, routerBlueprint, defineRoutes(definitions)] }).run()
  } catch (error) {
    return error as RouterError
  }
  throw new Error('the application started, and it should not have')
}

describe('the errors a routing mistake stops the application with', () => {
  it('names a duplicate route by code, and says which route and which two handlers', async () => {
    const error = await failure(on(TasksController, 'list', '/tasks'), on(ArchiveController, 'index', '/tasks'))

    expect(error).toBeInstanceOf(RouterError)
    expect(error.code).toBe('STONE_ROUTER_DUPLICATE_ROUTE')
    expect(error.metadata).toEqual({
      docs: '/docs/routing/definitions',
      where: 'GET /tasks',
      declaredBy: ['TasksController@list', 'ArchiveController@index']
    })
  })

  it('names a route that has nothing to run, and says what to give it', async () => {
    const error = await failure({ path: '/orphan', method: 'GET' })

    expect(error.code).toBe('STONE_ROUTER_NO_HANDLER')
    expect(error.message).toContain('The route /orphan declares neither')
    expect(error.message).toContain('give it a handler')
    expect(error.metadata).toEqual({ docs: '/docs/routing/definitions', where: '/orphan' })
  })

  it('names a route that answers a verb HTTP does not have', async () => {
    const error = await failure({ path: '/odd', method: 'FETCH', handler: () => 'x' })

    expect(error.code).toBe('STONE_ROUTER_INVALID_METHOD')
    expect(error.message).toContain('Invalid method(FETCH)')
    expect(error.metadata).toEqual({ docs: '/docs/routing/definitions', where: '/odd' })
  })
})
