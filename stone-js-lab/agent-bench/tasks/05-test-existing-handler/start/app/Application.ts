import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { NodeHttp } from '@stone-js/node-http-adapter'

@Routing()
@NodeHttp({ default: true })
@StoneApp({ name: 'discounts' })
export class Application {}
