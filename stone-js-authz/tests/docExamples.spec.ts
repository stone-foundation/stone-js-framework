import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'
import { Authenticator, authBlueprint } from '@stone-js/auth'
import { BindingValue, defineConfig, defineStoneApp, StoneApp } from '@stone-js/core'
import { httpCoreBlueprint } from '@stone-js/http-core'
import { defineRoutes, routerBlueprint } from '@stone-js/router'
import { defineAbility } from '../src/casl'
import { Authz } from '../src/decorators/Authz'
import { Policy } from '../src/decorators/Policy'
import { definePolicy } from '../src/policy'

/**
 * The code samples in the documentation, run as they are written.
 *
 * A sample that was never executed is a promise nobody kept. These ones were wrong for as long as
 * they were comments, and each read fine to a reader. Every block below is a sample, copied as it
 * is written, mounted on a real application and called by real requests, so a sample that stops
 * working fails here instead of in somebody's first policy.
 */

const SECRET = 'a-shared-secret-long-enough-for-hs256-signing-0123456789'

/** Who is calling, as a request header: a real token, verified by the real authenticator. */
const bearer = async (sub: string): Promise<Record<string, string>> =>
  ({ Authorization: `Bearer ${await Authenticator.create({ secret: SECRET }).sign({ sub })}` })

/** The platform every sample runs on: HTTP, a router and authentication, and nothing else. */
const Platform = defineStoneApp({ name: 'DocExamples' }, [httpCoreBlueprint, routerBlueprint, authBlueprint])

/** The key the authentication module verifies tokens with. */
const Secret = defineConfig((blueprint: any) => blueprint.set('stone.auth.secret', SECRET))

/** A route guarded by whatever `authz` names, and a handler that says it was reached. */
const guarded = (authz: unknown): unknown => defineRoutes([
  [() => ({ reached: true }), { path: '/posts/:id', method: 'PATCH', name: 'posts.update', authz }]
])

/** What one caller is answered for one request, on an application made of these modules. */
const boot = async (modules: unknown[], bindings: Record<string, BindingValue> = {}): Promise<
(url: string, sub: string) => Promise<number>
> => {
  const app = await createTestApp({ modules: [Platform, Secret, ...modules] as any, bindings, envFile: false })

  return async (url, sub) => {
    const response = await app.send(makeIncomingHttpEvent({ method: 'PATCH', url, headers: await bearer(sub) }))

    return response.statusCode ?? 200
  }
}

/** Authorization on, the way the documentation turns it on. */
const authorization = (): unknown => {
  @Authz()
  @StoneApp({ name: 'DocExamplesAuthz' })
  class Enabled {}

  return Enabled
}

/** `PostService`, the service the samples call: who wrote which post. Ann wrote 1, Bob wrote the rest. */
const posts = { find: async (id: string) => ({ authorId: id === '1' ? 'ann' : 'bob' }) }

/** The same four requests for both forms of the same policy: the author is in, the others are out. */
const expectOnlyTheAuthorIsLetIn = async (send: (url: string, sub: string) => Promise<number>): Promise<void> => {
  expect.soft(await send('/posts/1', 'ann'), 'the author of post 1').toBe(200)
  expect.soft(await send('/posts/1', 'bob'), 'someone else, on post 1').toBe(403)
  expect.soft(await send('/posts/2', 'bob'), 'the author of post 2').toBe(200)
  expect.soft(await send('/posts/2', 'ann'), 'someone else, on post 2').toBe(403)
}

describe('policy.ts, a policy class', () => {
  @Policy('post.update')
  class UpdatePostPolicy {
    private readonly posts: any
    constructor ({ posts }: { posts: any }) { this.posts = posts }
    async authorize (event: any): Promise<boolean> {
      const post = await this.posts.find(event.get('id'))
      return post.authorId === event.getMetadataValue('auth')?.sub
    }
  }

  it('is given the post this request is about, so the author is let in and nobody else', async () => {
    const send = await boot([guarded('post.update'), authorization(), UpdatePostPolicy], { posts })

    await expectOnlyTheAuthorIsLetIn(send)
  })
})

describe('policy.ts, definePolicy', () => {
  const updatePostPolicy = definePolicy(({ posts }: any) => async (event: any) => {
    const post = await posts.find(event.get('id'))
    return post.authorId === event.getMetadataValue('auth')?.sub
  })

  /**
   * What builds it: the policy registry takes a class or an instance, so the factory is handed its
   * services by a class the container builds, which is the one place services exist.
   */
  @Policy('post.update')
  class FromTheFactory {
    private readonly policy: any
    constructor (services: any) { this.policy = updatePostPolicy(services) }
    async authorize (event: any): Promise<boolean> { return await this.policy.authorize(event) }
  }

  it('is given the post this request is about, so the author is let in and nobody else', async () => {
    const send = await boot([guarded('post.update'), authorization(), FromTheFactory], { posts })

    await expectOnlyTheAuthorIsLetIn(send)
  })
})

describe('Policy.ts, the decorator', () => {
  interface TeamRepository { isModerator: (id: string) => boolean }
  const teams: TeamRepository = { isModerator: (id) => id === 'ann' }

  @Policy('post')
  class PostPolicy {
    constructor (private readonly teams: TeamRepository) {}
    update (user: { id: string }, post: { authorId: string }): boolean { return post.authorId === user.id }
  }

  it('is consulted when a route names it', async () => {
    const consulted = vi.spyOn(PostPolicy.prototype, 'update')
    const send = await boot([guarded('post'), authorization(), PostPolicy], { teams })

    await send('/posts/1', 'ann')

    expect(consulted).toHaveBeenCalled()
  })
})

describe('Authz.ts, the decorator', () => {
  const buildAbilityFor = (user: any): any => defineAbility((can) => { if (user?.sub === 'ann') { can('update', 'Post') } })

  it('builds the ability from the user the request carries', async () => {
    @Authz({ resolveAbility: ({ user }: any) => buildAbilityFor(user) })
    @StoneApp({ name: 'my-app' })
    class Application {}

    const send = await boot([guarded({ action: 'update', subject: 'Post' }), Application])

    expect.soft(await send('/posts/1', 'ann'), 'a user who may update posts').toBe(200)
    expect.soft(await send('/posts/1', 'bob'), 'a user who may not').toBe(403)
  })

  it('hands the authorization service to whatever asks for it as `authz`', async () => {
    let received: unknown

    @Policy('who')
    class Who {
      constructor ({ authz }: any) { received = authz }
      authorize (): boolean { return true }
    }

    const send = await boot([guarded('who'), authorization(), Who])
    await send('/posts/1', 'ann')

    expect(received).toBeDefined()
  })
})
