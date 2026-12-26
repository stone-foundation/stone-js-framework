import { JSX } from 'react'
import { Code, CodeTabs } from '../../components/Code'
import { siblings } from '../../nav'
import { HeadContext, IPage, Page, ReactIncomingEvent } from '@stone-js/use-react'
import { ArticleTop, Lead, H2, H3, Callout, Principle, Aphorism, PropsTable, SeeAlso, Pager } from '../../components/content'

const PATH = '/docs/extensions/authorization'

const DECL = `
import { EventHandler, Delete } from '@stone-js/router'
import { authorize } from '@stone-js/authz'

@EventHandler('/tasks')
export class TaskController {
  @Delete('/:id', { middleware: [authorize('delete', 'Task')] })
  remove (event) { return this.tasks.remove(event.getParam('id')) }
}
`

const IMP = `
import { defineEventHandler, defineRoutes } from '@stone-js/router'
import { authorize } from '@stone-js/authz'

export const routes = defineRoutes([
  [defineEventHandler(TaskController, 'remove'),
    { path: '/tasks/:id', method: 'DELETE', middleware: [authorize('delete', 'Task')] }]
])
`

const ABILITY_DECL = `
import { Authz } from '@stone-js/authz'
import { StoneApp } from '@stone-js/core'
import { abilityFor } from './abilities'

@Authz({ resolveAbility: abilityFor })
@StoneApp({ name: 'my-app' })
export class Application {}
`

const ABILITY_IMP = `
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { authzBlueprint } from '@stone-js/authz'
import { abilityFor } from './abilities'

export const Application = defineStoneApp({ name: 'my-app' }, [authzBlueprint])

export const AppConfig = defineConfig((blueprint) => {
  blueprint.set('stone.authz.resolveAbility', abilityFor)
})
`

/**
 * Extensions: authorization.
 */
@Page(PATH, { layout: 'docs' })
export class Authorization implements IPage<ReactIncomingEvent> {
  head (): HeadContext {
    return {
      title: 'Authorization',
      description: 'Isomorphic RBAC and ABAC: declare abilities once, enforce them on the API and reuse the exact same rules to shape the UI.'
    }
  }

  render (): JSX.Element {
    return (
      <>
        <ArticleTop eyebrow='Extensions' title='Authorization' />
        <Lead>
          Authorization asks the second question: what may the caller do. <code>@stone-js/authz</code>
          answers it with rules that run on both sides, so the server guard and the UI that hides a
          button are the same logic, and can never disagree.
        </Lead>

        <H2>Install</H2>
        <Code file='terminal' lang='bash'>{`npm i @stone-js/authz`}</Code>

        <H2>Enabling it</H2>
        <p>
          Enabled the way every Stone.js module is, with its decorator or with its blueprint. Either
          one registers the authorization provider and the kernel middleware that builds the caller's abilities for each request.
        </p>
        <CodeTabs
          file='app/Application.ts'
          decl={`import { Authz } from '@stone-js/authz'
import { StoneApp } from '@stone-js/core'

@Authz()
@StoneApp({ name: 'my-app' })
export class Application {}`}
          imp={`import { defineStoneApp } from '@stone-js/core'
import { authzBlueprint } from '@stone-js/authz'

export const Application = defineStoneApp({ name: 'my-app' }, [authzBlueprint])`}
        />

        <H2>Declare abilities once</H2>
        <Principle
          principle={
            <p>
              When the rule that guards an action lives in one place and the rule that shows its button
              lives in another, they drift, and the UI eventually offers what the API refuses. Declare
              the rule once and evaluate it in both places.
            </p>
          }
          incarnation={
            <p>
              <code>defineAbility</code> declares what a user can do, combining role checks (RBAC) and
              attribute checks (ABAC). <code>authorize(action, subject)</code> enforces it as route
              middleware; the same ability object answers <code>can(...)</code> in the UI.
            </p>
          }
        />
        <p>
          Under the hood it is <a href='https://casl.js.org' target='_blank' rel='noopener noreferrer'>CASL</a>,
          so you get RBAC (action + subject type), ABAC (conditions on a subject instance) and
          field-level rules from one declaration, and the same ability runs on the server and in the
          browser.
        </p>
        <Code file='app/abilities.ts'>{`import { defineAbility } from '@stone-js/authz'

export const abilityFor = (user) => defineAbility((can, cannot) => {
  can('read', 'Task')                                              // RBAC: anyone reads
  can('update', 'Task', ['title', 'done'], { ownerId: user?.id })  // ABAC + field-level: your own, these fields
  if (user?.role === 'admin') can('manage', 'Task')                // 'manage' = every action
  cannot('delete', 'Task', { locked: true })                       // an explicit exception
})`}</Code>
        <p>
          That function is how an ability gets built for the caller of each request. Hand it over with
          {' '}<code>resolveAbility</code>: it receives the principal, what <code>event.getUser()</code>{' '}
          answers, which is <code>undefined</code> for an anonymous caller (hence the
          {' '}<code>user?.</code> above), and answers the ability. Without one, nobody may do anything.
        </p>
        <CodeTabs file='app/Application.ts' decl={ABILITY_DECL} imp={ABILITY_IMP} />

        <H3>RBAC, ABAC, fields, aliases</H3>
        <PropsTable nameHeader='Capability' rows={[
          { name: "can('delete', 'Task')", type: 'RBAC', desc: 'Allow an action on a subject type.' },
          { name: "can('update', 'Task', { ownerId })", type: 'ABAC', desc: 'Allow only when the subject instance matches the conditions.' },
          { name: "can('update', 'Task', ['title'])", type: 'field-level', desc: 'Restrict an action to specific fields.' },
          { name: "can('manage', subject)", type: 'action alias', desc: "'manage' matches every action; define your own aliases with createAliasResolver." },
          { name: "cannot('delete', 'Task', {...})", type: 'exception', desc: 'Carve out a denial that overrides a broader allow.' }
        ]} />

        <H2>Enforce on the API</H2>
        <p>
          <code>authorize(action, subject, field?)</code> guards a route and throws an
          {' '}<code>AuthorizationError</code> (403) when the ability says no. For checks inside a
          handler, inject the <code>Authorizer</code>: it exposes <code>can</code>/<code>cannot</code>{' '}
          and an <code>authorize</code> that throws the same error. <code>AuthorizationError</code> is
          exported by <code>@stone-js/authz</code>; it is neither the <code>ForbiddenError</code> that
          package re-exports from CASL nor the one of <code>@stone-js/http-core</code>.
        </p>
        <CodeTabs file='app/Tasks.ts' decl={DECL} imp={IMP} />
        <Code file='app/Tasks.ts'>{`update (event: IncomingHttpEvent) {
  const task = this.tasks.find(event.getParam('id'))
  // Check against a concrete instance (ABAC) with subject() typing.
  this.authorizer.authorize(event.getUser(), 'update', subject('Task', task))
  return this.tasks.update(task, event.getBody())
}`}</Code>

        <p>
          A route can also say it declaratively: <code>authz: 'post.update'</code> on the route names
          a policy, and <code>@Can('delete', 'Task')</code> on the handler names an ability. These
          declarations are read by a router middleware: without a router, <code>@Can</code> is
          recorded and nothing else happens, so the handler is reached whatever the caller may do.
        </p>

        <H3>Group policies, composed</H3>
        <p>
          A gate on a group holds for every child, on top of the child's own. Declare the parent's
          policy on the handler and the child's on the route: the request passes both, parent first,
          because the group encloses its routes, exactly the order group middleware runs in.
        </p>
        <CodeTabs
          file='app/AdminController.ts'
          decl={`import { EventHandler, Get } from '@stone-js/router'

@EventHandler('/', { authz: 'policy.parent' })
export class AdminController {
  @Get('/name', { authz: 'platform.operate' })
  name () { return 'name' }        // enforced: policy.parent, then platform.operate
}`}
          imp={`import { defineEventHandler, defineRoutes } from '@stone-js/router'

const name = () => 'name'

export const routes = defineRoutes([{
  path: '/',
  authz: 'policy.parent',
  children: [
    // enforced: policy.parent, then platform.operate
    { path: '/name', method: 'GET', authz: 'platform.operate', handler: defineEventHandler(name) }
  ]
}])`}
        />
        <p>
          <code>authz</code> also takes an array outright, so a route composes its own chain:
          {' '}<code>{"authz: ['policy.parent', 'platform.operate']"}</code>. A chain is a conjunction:
          the first gate that says no answers, names itself, and the later gates never run, since a
          child policy has no business running for a caller the group already refused.
        </p>
        <p>
          A chain is also a set. Each policy runs <strong>once</strong> per request, in the order it
          first appears, however many <code>@Policy</code> classes the application declares, and a
          policy that the group and a route inside it both name runs once.
        </p>
        <Callout kind='note' title='How the router composes without knowing authz'>
          The router carries module props without naming them, and its default merge is child-wins,
          which is right for most: a child's <code>contract</code> is its contract. A module whose prop
          is a gate declares it composable through its blueprint
          (<code>stone.router.composableProps</code>), and the router then flattens parent and child
          values in order. <code>@stone-js/authz</code> declares <code>authz</code>; the router still
          names no module.
        </Callout>

        <H3>A policy reads its own event, and holds its own services</H3>
        <p>
          A policy answers what <em>this</em> caller may do to <em>this</em> record, so it usually needs
          both the event and whatever loads the record. It says which event it reads, and the container
          builds it like any other class:
        </p>
        <CodeTabs
          file='app/policies/PostPolicy.ts'
          decl={`@Policy('post.update')
export class PostPolicy implements IPolicy<IncomingHttpEvent> {
  constructor ({ posts, router }) {                     // resolved, like any service
    this.posts = posts
    this.router = router
  }

  async authorize (event: IncomingHttpEvent): Promise<boolean> {
    const post = await this.posts.find(await this.router.findParam(event, 'id'))
    return post.authorId === event.getUser<Actor>()?.id
  }
}

// and on a route: @Put('/posts/:id', { authz: 'post.update' })`}
          imp={`import { defineConfig } from '@stone-js/core'
import { definePolicy } from '@stone-js/authz'

export const postPolicy = definePolicy(({ posts, router }) => async (event) => {   // resolved, like any service
  const post = await posts.find(await router.findParam(event, 'id'))
  return post.authorId === event.getUser()?.id
})

export const AppConfig = defineConfig((blueprint) => {
  blueprint.add('stone.authz.policies', { 'post.update': postPolicy })   // registered by hand
})

// and on a route: [update, { path: '/posts/:id', method: 'PUT', isFactory: true, authz: 'post.update' }]`}
        />
        <p>
          Registered by hand, a policy is one of three things: what <code>definePolicy</code> returns,
          a class with an <code>authorize</code> method, or an object that already has one. The
          container builds the first two the way it builds a <code>@Policy</code> class, so{' '}
          <code>definePolicy(({'{'} posts {'}'}) =&gt; ...)</code> receives what{' '}
          <code>constructor ({'{'} posts {'}'})</code> would. Register with <code>blueprint.add</code>,
          which merges with what the <code>@Policy</code> classes declared:{' '}
          <code>blueprint.set(&apos;stone.authz.policies&apos;, ...)</code> replaces the whole registry,
          and a route that names a <code>@Policy</code> class then answers 403. A registered value that
          is none of the three answers 403 as well, and the error says that it is not a policy.
        </p>
        <p>
          A policy runs as route middleware, before the router hands the event to the handler, and
          the route parameter it needs is the one the router knows: ask the router for it.
          {' '}<code>router.findParam(event, 'id')</code> finds the route of the event and answers from
          any layer, whether or not the router has dispatched the route yet. It answers what the URL
          carried and looks nothing up. With a model binding (<code>/accounts/:account@id</code>) a
          policy reads the raw <code>'42'</code>, the lookup runs once, after the policies, and the
          handler receives the model through <code>event.getParam('account')</code>.
        </p>
        <p>
          The type parameter is what makes <code>implements</code> usable at all: without it, narrowing
          the parameter is rejected under a strict configuration and the clause has to be dropped. It
          defaults to the agnostic <code>IncomingEvent</code>, so a policy that reads nothing
          platform-specific writes nothing. <code>IAuthorizer&lt;User&gt;</code> does the same for a
          custom authorizer that reasons about your own user type.
        </p>
        <Callout kind='note' title='A declaration is a service'>
          <code>@Policy</code> declares three things at once: the class is a singleton service (so that
          constructor works), it is bound under the prefixed alias <code>policy:post.update</code>, and
          it activates the module. Prefixed on purpose: a policy named after a domain concept must not
          compete with your own binding for that word. <code>@ValidationSchema</code>,
          {' '}<code>@ApiResource</code> and <code>@HealthCheck</code> follow the same three rules.
        </Callout>

        <H3>Reuse in the UI</H3>
        <p>
          Because the ability is a value, the frontend asks the same question before rendering a
          control, so the UI never offers an action the API would reject, down to individual fields.
        </p>
        <Code file='app/pages/TaskRow.tsx' lang='tsx'>{`{ability.can('delete', task) && <button onClick={remove}>Delete</button>}
<input disabled={ability.cannot('update', task, 'title')} />`}</Code>
        <Aphorism>One rule set. It guards the route, the field, and the button. They can never disagree.</Aphorism>

        <Callout kind='future' title='Guards that follow the domain to the edge'>
          Abilities are plain evaluations with no server-bound store, so the same rules hold on Node,
          on a Worker, and in an agent call. Authorization travels with the domain.
        </Callout>

        <SeeAlso links={[
          { title: 'Auth', path: '/docs/extensions/auth' },
          { title: 'Route middleware', path: '/docs/routing/middleware' },
          { title: 'Resources', path: '/docs/extensions/resources' }
        ]} />
        <Pager {...siblings(PATH)} />
      </>
    )
  }
}
