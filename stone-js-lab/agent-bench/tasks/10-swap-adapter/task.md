This is a Stone.js service that runs as a Node HTTP server. Its packages, including the AWS Lambda HTTP adapter, are installed.
Make it run as an AWS Lambda function behind an API Gateway HTTP API (payload format 2.0) instead of as a Node HTTP server.
Lambda will call the `stone` export of `dist/server.mjs`, which `npm run build` produces.
The domain does not change: do not edit the handlers or the services.
Make sure `npm test` passes when you are done.
