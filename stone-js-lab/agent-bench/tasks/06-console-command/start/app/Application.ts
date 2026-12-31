import { StoneApp } from '@stone-js/core'
import { NodeConsole } from '@stone-js/node-cli-adapter'

@NodeConsole({ default: true })
@StoneApp({ name: 'tools' })
export class Application {}
