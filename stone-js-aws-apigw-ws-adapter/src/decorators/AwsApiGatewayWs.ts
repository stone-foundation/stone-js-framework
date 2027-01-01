import { cloneValue, deepMerge } from '@stone-js/config'
import { addBlueprint, classDecoratorLegacyWrapper, ClassType } from '@stone-js/core'
import { awsApiGatewayWsAdapterBlueprint, AwsApiGatewayWsAdapterEntryConfig } from '../options/AwsApiGatewayWsAdapterBlueprint'

/**
 * Options for the `@AwsApiGatewayWs` decorator.
 */
export interface AwsApiGatewayWsOptions extends Partial<AwsApiGatewayWsAdapterEntryConfig> {}

/**
 * Class decorator: enable the AWS API Gateway WebSocket adapter for a Stone.js application.
 *
 * Registers the `aws_apigw_ws` adapter. Combine with `@Realtime()` configured to use the
 * `AwsApiGatewayWsBroadcaster` (DynamoDB-backed presence) so gateways, channels and presence work
 * across the ephemeral Lambda invocations of a WebSocket API.
 *
 * @param options - Optional adapter configuration.
 * @returns A class decorator.
 *
 * @example
 * ```typescript
 * import { AwsApiGatewayWs } from '@stone-js/aws-apigw-ws-adapter'
 *
 * @AwsApiGatewayWs()
 * @StoneApp({ name: 'app' })
 * export class Application {}
 * ```
 */
export const AwsApiGatewayWs = <T extends ClassType = ClassType>(options: AwsApiGatewayWsOptions = {}): ClassDecorator => {
  return classDecoratorLegacyWrapper<T>((target: T, context: ClassDecoratorContext<T>): undefined => {
    const blueprint = cloneValue(awsApiGatewayWsAdapterBlueprint)

    if (blueprint.stone?.adapters?.[0] !== undefined) {
      blueprint.stone.adapters[0] = deepMerge(blueprint.stone.adapters[0], options)
    }

    addBlueprint(target, context, blueprint)
  })
}
