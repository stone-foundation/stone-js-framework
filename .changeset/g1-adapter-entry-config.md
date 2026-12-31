---
"@stone-js/alibaba-fc-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
"@stone-js/aws-apigw-ws-adapter": patch
"@stone-js/aws-lambda-adapter": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/azure-functions-adapter": patch
"@stone-js/azure-functions-http-adapter": patch
"@stone-js/browser-adapter": patch
"@stone-js/fetch-adapter": patch
"@stone-js/gcp-cloud-functions-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/node-cli-adapter": patch
"@stone-js/node-http-adapter": patch
"@stone-js/node-ws-adapter": patch
"@stone-js/react-native-adapter": patch
"@stone-js/tencent-scf-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
---

refactor(adapters): `*AdapterAdapterConfig` is `*AdapterEntryConfig`, and the API Gateway WebSocket adapter is `AwsApiGatewayWs*`

Seventeen adapters exported an interface whose name repeated a word (`NodeHttpAdapterAdapterConfig`): it described one entry of `stone.adapters`, so it is now named for that. The WebSocket adapter for API Gateway is the only AWS adapter without the `Aws` prefix; it now has it, like `AwsLambdaAdapter` and `AwsLambdaHttpAdapter`.

The WebSocket route-key constants `CONNECT`, `DISCONNECT` and `MESSAGE` were exported from the package with names too generic to say where they come from; they are prefixed.

### Breaking

- Before: `NodeHttpAdapterAdapterConfig`, `AwsLambdaAdapterAdapterConfig`, `FetchAdapterAdapterConfig`, ... (all seventeen). After: `NodeHttpAdapterEntryConfig`, `AwsLambdaAdapterEntryConfig`, `FetchAdapterEntryConfig`, ... : same suffix change in each adapter (`NodeConsoleAdapterAdapterConfig` is now `NodeConsoleAdapterEntryConfig`).
- Before: `ApiGatewayWsAdapter`, `ApiGatewayWsAdapterError` (its `name` too), `ApiGatewayWsBroadcaster`, `ApiGatewayWsErrorHandler`, `ApiGatewayWsEvent`, the decorator `@ApiGatewayWs`, `apiGatewayWsAdapterBlueprint`, `apiGatewayWsAdapterResolver`, `SetApiGatewayWsResponseResolverMiddleware` and every `ApiGatewayWs*` interface and type. After: the same names with `AwsApiGatewayWs`. An error handler registered under `ApiGatewayWsAdapterError` must use `AwsApiGatewayWsAdapterError`.
- Before: `CONNECT`, `DISCONNECT`, `MESSAGE`. After: `APIGW_WS_CONNECT`, `APIGW_WS_DISCONNECT`, `APIGW_WS_MESSAGE` (same values).
