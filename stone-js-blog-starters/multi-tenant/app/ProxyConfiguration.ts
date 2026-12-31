import { getString } from '@stone-js/env'
import { Configuration, IBlueprint, IConfiguration } from '@stone-js/core'

/**
 * ProxyConfiguration
 *
 * The tenant comes from the host, so the host must be one a client cannot choose freely. The adapter
 * builds it from the `Host` header and believes an `X-Forwarded-Host` header only when the connection
 * comes from an address listed under `stone.http.proxies.trustedIp`, which is empty by default.
 *
 * Behind a load balancer, list its address range in `TRUSTED_PROXY_IPS` (comma separated, for example
 * `10.0.0.0/8`). Left empty, no forwarded header is believed.
 */
@Configuration()
export class ProxyConfiguration implements IConfiguration {
  configure (blueprint: IBlueprint): void {
    const trustedIp = getString('TRUSTED_PROXY_IPS', '')
      .split(',')
      .map((range) => range.trim())
      .filter((range) => range !== '')

    blueprint.set('stone.http.proxies.trustedIp', trustedIp)
  }
}
