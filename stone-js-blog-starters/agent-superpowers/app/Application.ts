import { Mcp } from '@stone-js/mcp'
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

/**
 * Application
 *
 * An ordinary REST API, plus one module: `@Mcp()` adds a `/mcp` endpoint, and a route becomes a tool
 * for an agent only when it says so (see `TaskController`).
 *
 * `@stone-js/mcp-dev`, the module that serves the agent that BUILDS this app, is not declared here.
 * It is development tooling: installing it adds the `stone mcp` command and configuring it happens
 * in `stone.config.mjs`. A production build carries none of it.
 */
@Mcp({ instructions: 'Manage tasks. List them before you add one.' })
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'agent-superpowers' })
export class Application {}
