/**
 * Curated re-exports of the CASL essentials, so applications get one import surface from
 * `@stone-js/authz` and can define abilities without depending on CASL directly. Full CASL power
 * (conditions, field-level rules, subject detection) remains available.
 *
 * CASL's `ForbiddenError` is exported as `AbilityForbiddenError`: `@stone-js/http-core` has a
 * `ForbiddenError` of its own, and a name is exported by one thing only. The class is CASL's and
 * keeps its own `name` (`'ForbiddenError'`), which is what the HTTP error handlers answer `403` by.
 */
export {
  Ability,
  PureAbility,
  AbilityBuilder,
  ForbiddenError as AbilityForbiddenError,
  defineAbility,
  createMongoAbility,
  createAliasResolver,
  subject
} from '@casl/ability'

export type { MongoAbility, MongoQuery, RawRuleOf } from '@casl/ability'
