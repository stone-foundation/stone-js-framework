import { AdapterResolver, IBlueprint } from '@stone-js/core'
import { AwsApiGatewayWsAdapter } from './AwsApiGatewayWsAdapter'

/**
 * Adapter resolver for the API Gateway WebSocket adapter.
 *
 * @param blueprint - The blueprint providing configuration and dependencies.
 * @returns An `AwsApiGatewayWsAdapter` instance.
 */
export const awsApiGatewayWsAdapterResolver: AdapterResolver = (blueprint: IBlueprint) => {
  return AwsApiGatewayWsAdapter.create(blueprint)
}
