import { getString } from '@stone-js/env'
import { AWS_APIGW_WS_PLATFORM } from '../constants'
import { awsApiGatewayWsAdapterResolver } from '../resolvers'
import { AwsApiGatewayWsErrorHandler } from '../AwsApiGatewayWsErrorHandler'
import { AwsApiGatewayWsEvent, RawWsResponse, LambdaContext } from '../declarations'
import { metaAdapterBlueprintMiddleware } from '../middleware/BlueprintMiddleware'
import { MetaIncomingEventMiddleware } from '../middleware/IncomingEventMiddleware'
import { AdapterConfig, defaultKernelResolver, IncomingEvent, IncomingEventOptions, isNotEmpty, OutgoingResponse, StoneBlueprint } from '@stone-js/core'

/**
 * Configuration for the API Gateway WebSocket adapter.
 */
export interface AwsApiGatewayWsAdapterEntryConfig extends AdapterConfig<
AwsApiGatewayWsEvent,
RawWsResponse,
LambdaContext,
IncomingEvent,
IncomingEventOptions,
OutgoingResponse
> {}

/**
 * Blueprint for the API Gateway WebSocket adapter.
 */
export interface AwsApiGatewayWsAdapterBlueprint extends StoneBlueprint {}

/**
 * Default blueprint for the API Gateway WebSocket adapter.
 *
 * Registers the adapter under the `aws_apigw_ws` platform. It becomes the default adapter when
 * running inside AWS Lambda (`AWS_LAMBDA_FUNCTION_NAME` is set).
 */
export const awsApiGatewayWsAdapterBlueprint: AwsApiGatewayWsAdapterBlueprint = {
  stone: {
    blueprint: {
      middleware: metaAdapterBlueprintMiddleware
    },
    adapters: [
      {
        current: false,
        variant: 'server',
        platform: AWS_APIGW_WS_PLATFORM,
        middleware: [
          MetaIncomingEventMiddleware
        ],
        resolver: awsApiGatewayWsAdapterResolver,
        eventHandlerResolver: defaultKernelResolver,
        errorHandlers: {
          default: { module: AwsApiGatewayWsErrorHandler, isClass: true }
        },
        default: isNotEmpty(getString('AWS_LAMBDA_FUNCTION_NAME', ''))
      }
    ]
  }
}
