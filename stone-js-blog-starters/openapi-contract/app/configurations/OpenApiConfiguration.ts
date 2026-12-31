import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

/**
 * OpenApiConfiguration
 *
 * Declares the server URL the contract advertises.
 *
 * Left alone, the document names the host that answered the request, and the Node adapter does not
 * pass the port on: a document fetched from `http://localhost:3000` would advertise
 * `http://localhost`. Naming the server removes the guess, and it is also what a client behind a proxy
 * or a gateway needs, since the address people call is not the address the process listens on.
 *
 * `PUBLIC_URL` is the address clients call. Without it, the document advertises `localhost` on the
 * port the process was told to listen on (`PORT`, or 8080 when nobody said).
 *
 * A configuration configures; it does not enable. The module itself is enabled by `@OpenApi()` on the
 * application.
 */
@Configuration()
export class OpenApiConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    const url = getString('PUBLIC_URL', `http://localhost:${getString('PORT', '8080')}`)

    blueprint.set('stone.openapi.servers', [{ url, description: 'Where clients call this API' }])
  }
}
