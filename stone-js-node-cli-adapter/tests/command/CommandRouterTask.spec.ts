import { Config } from '@stone-js/config'
import { IncomingEvent } from '@stone-js/core'
import { COMMAND_NOT_FOUND_CODE } from '../../src/constants'
import { CommandRouterEventHandler } from '../../src/command/CommandRouterEventHandler'

/**
 * The router answers real events, built the way the adapter builds them: the task is the first word
 * after the program name, and it is missing when the user typed none.
 */

const eventFor = (task?: string): IncomingEvent => IncomingEvent.create({
  source: {} as any,
  metadata: task === undefined ? {} : { _task: task }
})

const command = (name: string, options: Record<string, unknown> = {}): any => ({
  options: { name, ...options },
  module: () => `ran:${name}`
})

const routerOver = (commands: any[]): CommandRouterEventHandler => {
  const blueprint = Config.create({ stone: { adapter: { commands } } } as any)
  return CommandRouterEventHandler.create({ blueprint, container: {} as any })
}

describe('CommandRouterEventHandler, which command answers which task', () => {
  it('does not let a command with no alias answer an event that carries no task', async () => {
    const router = routerOver([command('list'), command('deploy', { alias: 'd' })])

    const response: any = await router.handle(eventFor())

    expect(response.statusCode).toBe(COMMAND_NOT_FOUND_CODE)
  })

  it('hands an event with no task to the wildcard command, whatever the others have as alias', async () => {
    const router = routerOver([command('list'), command('*')])

    expect(await router.handle(eventFor())).toBe('ran:*')
  })

  it('still answers a task by its name, its alias, or one alias of several', async () => {
    const router = routerOver([command('list'), command('deploy', { alias: 'd' }), command('build', { alias: ['b', 'bundle'] })])

    expect(await router.handle(eventFor('list'))).toBe('ran:list')
    expect(await router.handle(eventFor('d'))).toBe('ran:deploy')
    expect(await router.handle(eventFor('bundle'))).toBe('ran:build')
  })

  it('does not answer a task nobody knows', async () => {
    const router = routerOver([command('list'), command('deploy', { alias: 'd' })])

    const response: any = await router.handle(eventFor('nope'))

    expect(response.statusCode).toBe(COMMAND_NOT_FOUND_CODE)
  })
})
