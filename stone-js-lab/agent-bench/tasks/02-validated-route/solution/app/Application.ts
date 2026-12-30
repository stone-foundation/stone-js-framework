import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Validation } from '@stone-js/validation'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Validation()
@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'tasks' })
export class Application {}
