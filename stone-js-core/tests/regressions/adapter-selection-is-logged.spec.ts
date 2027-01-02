import { describe, it, expect } from 'vitest'
import { StoneApp } from '../../src/decorators/StoneApp'
import { StoneFactory } from '../../src/StoneFactory'
import { Configuration } from '../../src/decorators/Configuration'

/**
 * Which adapter was kept, and why, is written down when the application starts.
 *
 * An explicit `default: true` wins over everything but a request that names another adapter (a `current`
 * flag, an alias or a platform), and it wins in every runtime: it does not give way to the runtime the
 * code happens to be in. That is the rule, and a developer who finds the wrong adapter running has
 * nothing to read: the selection used to leave no trace. It is one line at the `info` level, which the
 * default level (`error`) keeps quiet.
 *
 * Everything here runs the real `StoneFactory`, the real blueprint builder and the real selection. The
 * logger is the one an application would install, a resolver under `stone.logger.resolver`.
 */

/** The smallest adapter that is still one: `run()` answers with its own name. */
const adapter = (platform: string, extra: object = {}): object => ({
  platform,
  resolver: () => ({ run: async () => platform }),
  ...extra
})

/** Runs an application that registers these adapters and asks for these settings, and returns what it logged. */
const run = async (adapters: object[], requested: Record<string, string> = {}): Promise<{ chosen: unknown, lines: string[] }> => {
  const lines: string[] = []
  const logger = {
    info: (message: string) => lines.push(message),
    debug: () => {},
    warn: () => {},
    error: () => {}
  }

  @Configuration()
  class Settings {
    configure (blueprint: any): void {
      blueprint.set('stone.logger.resolver', () => logger)
      Object.entries(requested).forEach(([key, value]) => blueprint.set(`stone.adapter.${key}`, value))
    }
  }

  @StoneApp({ name: 'selection' })
  class Application { handle (): string { return 'handled' } }

  const chosen = await StoneFactory.create({ modules: [Application, Settings, { stone: { adapters } }] }).run()

  return { chosen, lines: lines.filter((line) => line.startsWith('Adapter')) }
}

describe('the adapter a run selects', () => {
  it('is not explained when it is the only one registered, because there was no choice to make', async () => {
    const { chosen, lines } = await run([adapter('node_http')])

    expect(chosen).toBe('node_http')
    expect(lines).toEqual([])
  })

  it('is named with its `default: true` when nothing asked for another one', async () => {
    const { chosen, lines } = await run([adapter('cli'), adapter('node_http', { default: true })])

    expect(chosen).toBe('node_http')
    expect(lines).toEqual(['Adapter selected: node_http, it is marked `default: true` and no adapter was requested.'])
  })

  it('says that the default won over a request no adapter could answer', async () => {
    // The runtime asked for a platform nothing registered: the explicit default is kept, it does not
    // give way to where the code happens to run, and the line says what was asked for.
    const { chosen, lines } = await run([adapter('node_http', { default: true }), adapter('cli')], { platform: 'aws_lambda' })

    expect(chosen).toBe('node_http')
    expect(lines).toEqual([
      'Adapter selected: node_http, it is marked `default: true` and the requested platform "aws_lambda" matches no adapter.'
    ])
  })

  it('says that the default won over an alias no adapter carries', async () => {
    const { chosen, lines } = await run([adapter('node_http', { default: true }), adapter('cli', { alias: 'console' })], { alias: 'web' })

    expect(chosen).toBe('node_http')
    expect(lines).toEqual([
      'Adapter selected: node_http, it is marked `default: true` and the requested alias "web" matches no adapter.'
    ])
  })

  it('names the alias, not the platform, when both were asked for and neither matched', async () => {
    const { chosen, lines } = await run([adapter('node_http', { default: true }), adapter('cli')], { alias: 'web', platform: 'aws_lambda' })

    expect(chosen).toBe('node_http')
    expect(lines).toEqual([
      'Adapter selected: node_http, it is marked `default: true` and the requested alias "web" matches no adapter.'
    ])
  })

  it('is named with the platform that matched, over the default', async () => {
    const { chosen, lines } = await run([adapter('node_http', { default: true }), adapter('aws_lambda')], { platform: 'aws_lambda' })

    expect(chosen).toBe('aws_lambda')
    expect(lines).toEqual(['Adapter selected: aws_lambda, its platform matches the requested one.'])
  })

  it('is named with the alias that matched', async () => {
    const { chosen, lines } = await run([adapter('node_http', { alias: 'web' }), adapter('cli', { alias: 'console' })], { alias: 'console' })

    expect(chosen).toBe('cli')
    expect(lines).toEqual(['Adapter selected: console, its alias matches the requested one.'])
  })

  it('is named with the `current` flag that chose it', async () => {
    const { chosen, lines } = await run([adapter('node_http', { default: true }), adapter('cli', { current: true })])

    expect(chosen).toBe('cli')
    expect(lines).toEqual(['Adapter selected: cli, it is marked `current: true`.'])
  })

  it('writes nothing at the default level, which is `error`', async () => {
    // The line is for whoever asks to see it: the default console logger keeps `info` quiet.
    const written: string[] = []
    const original = console.info
    console.info = (...parts: unknown[]) => { written.push(parts.join(' ')) }

    try {
      @StoneApp({ name: 'quiet' })
      class Application { handle (): string { return 'handled' } }

      await StoneFactory.create({
        modules: [Application, { stone: { adapters: [adapter('cli'), adapter('node_http', { default: true })] } }]
      }).run()
    } finally {
      console.info = original
    }

    expect(written.filter((line) => line.includes('Adapter selected'))).toEqual([])
  })
})
