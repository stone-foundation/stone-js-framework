import { Config } from '@stone-js/config'
import { S3Client } from '@aws-sdk/client-s3'
import { StorageManager } from '@stone-js/filesystem'
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { cloudFileBlueprint } from '../src/options/CloudFileBlueprint'
import { CloudFileServiceProvider } from '../src/CloudFileServiceProvider'

/**
 * The README's configuration snippets, line for line, and what they promise: the module is enabled by
 * its blueprint, configured through `stone.cloudFile`, and the disks they name are the ones the
 * container serves.
 */

/** Apply a README-style configuration to the app's manifest, and register the provider against it. */
async function bootWith (configure: (blueprint: any) => unknown): Promise<{ blueprint: any, bindings: Map<string, any> }> {
  const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])
  const AppConfig = defineConfig(configure as any)

  // Setup: the manifest, then the configuration applied to it.
  const blueprint = Config.create(App as any)
  await (new AppConfig() as any).configure(blueprint)

  // Integration: the provider registers the disks; the default one is handed to a service as `cloudFile`.
  const bindings = new Map<string, any>()
  const container: any = {
    make: vi.fn(() => blueprint),
    instanceIf: vi.fn((_key: unknown, value: unknown) => { bindings.set('cloudFileManager', value); return container }),
    alias: vi.fn(() => container),
    singletonIf: vi.fn((key: string, factory: () => unknown) => { bindings.set(key, factory); return container })
  }
  new CloudFileServiceProvider(container).register()

  return { blueprint, bindings }
}

describe('README: multi-disk, imperative', () => {
  it('enables the module and registers every disk it names', async () => {
    // The snippet:
    //
    //   export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])
    //   export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.cloudFile', {
    //     default: 's3',
    //     disks: [
    //       { name: 's3', driver: 's3', bucket: 'uploads', region: 'eu-west-3' },
    //       { name: 'r2', driver: 's3', bucket: 'assets', endpoint: 'https://<acct>.r2.cloudflarestorage.com' }
    //     ]
    //   }))
    const { blueprint, bindings } = await bootWith((bp) => bp.set('stone.cloudFile', {
      default: 's3',
      disks: [
        { name: 's3', driver: 's3', bucket: 'uploads', region: 'eu-west-3' },
        { name: 'r2', driver: 's3', bucket: 'assets', endpoint: 'https://<acct>.r2.cloudflarestorage.com' }
      ]
    }))

    const storage: StorageManager = bindings.get('cloudFileManager')
    expect(blueprint.get('stone.providers')).toContain(CloudFileServiceProvider)
    expect(storage.has('s3') && storage.has('r2')).toBe(true)
    expect(bindings.get('cloudFile')().name).toBe('s3')
    expect(await storage.disk('r2').url('logo.png')).toBe('https://<acct>.r2.cloudflarestorage.com/logo.png')
  })
})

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
    // The snippet:
    //
    //   // 'WHEN_REQUIRED' keeps signed upload URLs free of a checksum that S3 would refuse (see below)
    //   const s3 = new S3Client({ region: 'eu-west-3', requestChecksumCalculation: 'WHEN_REQUIRED' })
    //
    //   export const App = defineStoneApp({ name: 'app' }, [cloudFileBlueprint])
    //   export const AppConfig = defineConfig((blueprint) => blueprint.set('stone.cloudFile', {
    //     default: 's3',
    //     disks: [{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }]
    //   }))
    const s3 = new S3Client({ region: 'eu-west-3', requestChecksumCalculation: 'WHEN_REQUIRED' })
    const stored = new Map<string, unknown>()
    // The one thing replaced: the network call a real client would make.
    const send = vi.spyOn(s3, 'send').mockImplementation((async (command: any) => {
      stored.set(command.input.Key, command.input.Body)
      return {}
    }) as any)

    const { blueprint, bindings } = await bootWith((bp) => bp.set('stone.cloudFile', {
      default: 's3',
      disks: [{ name: 's3', driver: 's3', bucket: 'uploads', client: s3 }]
    }))

    // The disk reaches the provider with the very client the application built.
    expect(blueprint.get('stone.cloudFile.disks')[0].client).toBe(s3)

    const cloudFile = bindings.get('cloudFile')()
    await cloudFile.put('avatars/1.png', Buffer.from('png-bytes'))

    expect(bindings.get('cloudFileManager')).toBeInstanceOf(StorageManager)
    expect(send).toHaveBeenCalledTimes(1)
    expect(send.mock.calls[0][0].constructor.name).toBe('PutObjectCommand')
    expect([...stored.keys()]).toEqual(['avatars/1.png'])

    // And the claim made about signed uploads: the URL a client is handed promises no checksum.
    const { url } = await cloudFile.temporaryUploadUrl('avatars/2.png', { contentType: 'image/png', contentLength: 5 })
    expect([...new URL(url).searchParams.keys()].filter((name) => /checksum/i.test(name))).toEqual([])
  })
})
