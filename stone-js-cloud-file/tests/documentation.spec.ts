import { Config } from '@stone-js/config'
import { S3Client } from '@aws-sdk/client-s3'
import { StorageManager } from '@stone-js/filesystem'
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '../src/options/CloudFileBlueprint'
import { CloudFileServiceProvider } from '../src/CloudFileServiceProvider'

/**
 * The README's "Use a client you already built" snippet, line for line, and what it promises: the
 * module is enabled by its blueprint, configured through `stone.filesystem`, and a disk that names a
 * `client` talks through that client.
 *
 * The snippet:
 *
 *   const s3 = new S3Client({ region: 'eu-west-3' })
 *
 *   export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])
 *   export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.filesystem', {
 *     default: 's3',
 *     disks: [{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }]
 *   }))
 */
describe('README: use a client you already built', () => {
  // A safety net, not part of the scenario: a client the driver builds for itself, which is what
  // this test exists to catch, must have nowhere to go but a closed local port, and no credentials
  // of the machine it runs on to go there with.
  beforeAll(() => {
    vi.stubEnv('AWS_ENDPOINT_URL', 'http://127.0.0.1:9')
    vi.stubEnv('AWS_ACCESS_KEY_ID', 'test')
    vi.stubEnv('AWS_SECRET_ACCESS_KEY', 'test')
  })

  afterAll(() => { vi.unstubAllEnvs() })

  it('enables the module by its blueprint and configures the disk with the application client', async () => {
    const s3 = new S3Client({ region: 'eu-west-3' })
    const stored = new Map<string, unknown>()
    // The one thing replaced: the network call a real client would make.
    const send = vi.spyOn(s3, 'send').mockImplementation((async (command: any) => {
      stored.set(command.input.Key, command.input.Body)
      return {}
    }) as any)

    const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])
    const AppConfig = defineConfig((blueprint) => blueprint.set('stone.filesystem', {
      default: 's3',
      disks: [{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }]
    }))

    // Setup: the manifest, then the configuration applied to it.
    const blueprint = Config.create(App as any)
    await new AppConfig().configure(blueprint as any)
    expect(blueprint.get<unknown[]>('stone.providers')).toContain(CloudFileServiceProvider)

    // The disk reaches the provider with the very client the application built.
    expect(blueprint.get<any[]>('stone.filesystem.disks')[0].client).toBe(s3)

    // Integration: the provider registers it; the default disk is what a service is handed as `fileSystem`.
    const bindings = new Map<string, any>()
    const container: any = {
      make: vi.fn(() => blueprint),
      instanceIf: vi.fn((_key: unknown, value: unknown) => { bindings.set('storage', value); return container }),
      alias: vi.fn(() => container),
      singletonIf: vi.fn((key: string, factory: () => unknown) => { bindings.set(key, factory); return container })
    }
    new CloudFileServiceProvider(container).register()

    const fileSystem = bindings.get('fileSystem')()
    await fileSystem.put('avatars/1.png', Buffer.from('png-bytes'))

    expect(bindings.get('storage')).toBeInstanceOf(StorageManager)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0].constructor.name).toBe('PutObjectCommand')
    expect([...stored.keys()]).toEqual(['avatars/1.png'])
  })
})
