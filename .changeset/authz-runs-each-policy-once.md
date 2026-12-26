---
"@stone-js/authz": patch
---

fix(authz): each policy of a chain runs once per request, and a `definePolicy` factory can be registered

Two defects, both in how a route's `authz` is enforced.

**A group policy ran once per declaration.** The Authorization page teaches a group policy composed with a route policy (`@EventHandler('/', { authz: 'policy.parent' })` with `@Get('/name', { authz: 'platform.operate' })`). The router composes the two once for every entry of `stone.router.composableProps`, and the module blueprint, which carries that entry, is merged once for every `@Policy` class, and once more beside `@Authz()` or `authzBlueprint`. Arrays concatenate, so with two `@Policy` classes an authorized request ran `["policy.parent", "policy.parent", "platform.operate"]`, with three the group policy ran three times, and so on. A refused request ran the group policy as many times before the refusal. Naming the same policy on a group and on a route inside it ran it twice as well.

The chain is now enforced as a set: each gate runs once, in the order it first appeared, whatever the number of declarations. The first gate that refuses still answers and the later ones still never run. The cause of the repetition itself, the composition loop in `@stone-js/router`, is untouched.

**A policy built with `definePolicy` could not be registered.** `definePolicy(...)` builds a factory, and `stone.authz.policies` accepted only a policy object or a class with an `authorize` method on its prototype. A factory registered there was never called and every request it guarded answered a bare "denied this request" (403). The container now builds a registered function the way it builds a class, handing it its services, so `definePolicy(({ posts }) => ...)` receives what `constructor ({ posts })` would. Register it with `blueprint.add('stone.authz.policies', { name: policy })`, which merges with what `@Policy` declared (`set` replaces the whole registry).

A registered value that is not, and cannot be built into, a policy still denies the request, and the error now says so instead of reporting a refusal by a policy that never ran.

An application that guards routes with a group policy plus a route policy, or that registers policies built with `definePolicy`, should update. No type changes.

The new tests boot a real application (the kernel, the router, real `@Policy` classes) and count what each request ran. To run them, this package now has `@stone-js/testing` as a development dependency.
