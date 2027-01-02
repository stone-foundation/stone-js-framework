import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Fetch } from '@stone-js/fetch-adapter'
import { NodeHttp } from '@stone-js/node-http-adapter'
import { AwsLambdaHttp } from '@stone-js/aws-lambda-http-adapter'

/**
 * Application
 *
 * The manifest lists the runtimes. They stack: declaring three does not start three servers, Stone.js
 * selects exactly one, once, when the app boots (see the README for the order).
 *
 * Leave `default` off. The Node adapter becomes the default when no other adapter claims it, and the
 * Lambda adapter claims it when `AWS_LAMBDA_FUNCTION_NAME` is set, which Lambda does for every
 * function. So this runs as a Node server on a machine and as a Lambda function on Lambda. The Fetch
 * adapter claims nothing: the edge entry (`edge.ts`) selects it.
 */
@Routing()
@NodeHttp() // a Node server
@AwsLambdaHttp() // an AWS Lambda function (API Gateway, Function URL, ALB)
@Fetch() // a Web-standard fetch handler, for the edge
@StoneApp({ name: 'tasks' })
export class Application {}
