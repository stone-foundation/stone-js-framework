/**
 * The platform identifier for the AWS API Gateway WebSocket adapter.
 */
export const AWS_APIGW_WS_PLATFORM = 'aws_apigw_ws'

/** API Gateway WebSocket lifecycle event types (`requestContext.eventType`). */
export const APIGW_WS_CONNECT = 'CONNECT'
export const APIGW_WS_DISCONNECT = 'DISCONNECT'
export const APIGW_WS_MESSAGE = 'MESSAGE'
