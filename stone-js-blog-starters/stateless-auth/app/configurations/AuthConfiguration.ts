import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

/**
 * AuthConfiguration
 *
 * Tells `@stone-js/auth` how to verify a token: the key, and what the token must claim.
 *
 * There is no default secret, on purpose. `getString('JWT_SECRET')` throws when the variable is
 * unset, so an app without a secret does not boot; a default would be a published key that lets
 * anyone forge a token. Use a long random value (`openssl rand -hex 32`).
 *
 * To trust tokens issued by another service, replace `secret` with `publicKey` (a PEM) or
 * `jwksUri`, and set `issuer`, `audience` and `algorithms` to what that service puts in its tokens.
 * A check that is not configured is not made.
 */
@Configuration()
export class AuthConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    blueprint
      .set('stone.auth.secret', getString('JWT_SECRET'))
      .set('stone.auth.issuer', 'https://issuer.example') // reject tokens from any other issuer
      .set('stone.auth.audience', 'tasks-api') // reject tokens meant for another API
      .set('stone.auth.algorithms', ['HS256']) // accept only this algorithm
  }
}
