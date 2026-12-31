/**
 * One node of a realtime fleet, as a process of its own: a Stone.js application on the Node WebSocket
 * adapter and the realtime module with a Redis connection. It is started by
 * `redisRelayAcrossProcesses.spec.ts`, once per node, and spoken to over stdin and stdout, one JSON
 * object per line.
 *
 * It is written without decorators on purpose (the imperative form of the same blueprints), so that it
 * runs under plain `node` from the built packages, with no transform in between.
 *
 * In:  { "cmd": "broadcast", "channel", "event", "payload" }  publish through the `realtime` broadcaster
 *      { "cmd": "members", "channel" }                          who this node holds on a channel
 * Out: { "ready": <port> }                                      the server accepts sockets
 *      { "id", "result" }                                       the answer to a command
 *
 * Environment: REDIS_URL (required), REDIS_PREFIX, NODE_NAME.
 */
import { createInterface } from 'node:readline'
import { cloneValue } from '@stone-js/config'
import { stoneApp, stoneBlueprint } from '@stone-js/core'
import { RealtimeManager, realtimeBlueprint } from '@stone-js/realtime'
import { nodeWsAdapterBlueprint } from '../../../dist/index.js'

const name = process.env.NODE_NAME ?? 'node'

const adapter = cloneValue(nodeWsAdapterBlueprint)
adapter.stone.adapters[0].url = 'ws://127.0.0.1:0'

const realtime = cloneValue(realtimeBlueprint)
realtime.stone.realtime = {
  default: 'redis',
  connections: [{ name: 'redis', driver: 'redis', url: process.env.REDIS_URL, prefix: process.env.REDIS_PREFIX ?? 'relay-test' }]
}

// The kernel's event handler answers nothing: what a socket is sent here is what a broadcast sends it.
const server = await stoneApp({ modules: [stoneBlueprint, { stone: { name } }, adapter, realtime] }).handle(() => undefined)
if (server.address() === null) { await new Promise((resolve) => server.once('listening', resolve)) }

const out = (value) => { process.stdout.write(`${JSON.stringify(value)}\n`) }
out({ ready: server.address().port })

createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, cmd, channel, event, payload } = JSON.parse(line)
  const broadcaster = RealtimeManager.getInstance()?.connection()

  if (cmd === 'broadcast') {
    broadcaster.broadcast(channel, event, payload).then(() => { out({ id, result: 'sent' }) }, (error) => { out({ id, result: `error: ${error.message}` }) })
  } else if (cmd === 'members') {
    broadcaster.members(channel).then((members) => { out({ id, result: members.length }) })
  }
})
