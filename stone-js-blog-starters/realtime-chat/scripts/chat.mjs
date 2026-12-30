import { createInterface } from 'node:readline'
import WebSocket from 'ws'

/**
 * A tiny terminal client for the chat room, to try the starter without writing a front end.
 *
 *   npm run chat -- ana
 *
 * It speaks the wire protocol directly: one JSON frame to join the room, one per message.
 * Set CHAT_URL to reach a server that is not on ws://localhost:8080.
 */
const room = 'room:general'
const name = process.argv[2] ?? 'anonymous'
const url = process.env.CHAT_URL ?? 'ws://localhost:8080'

const socket = new WebSocket(url)

socket.on('error', (error) => {
  console.error(`Cannot reach ${url}: ${error.message}`)
  process.exit(1)
})

socket.on('open', () => {
  socket.send(JSON.stringify({ type: 'subscribe', channel: room }))
})

socket.on('message', (data) => {
  const { event, payload } = JSON.parse(String(data))

  if (event === 'message') console.log(`${payload.from}: ${payload.text}`)
  if (event === 'presence' && payload.joined !== undefined) console.log(`* ${payload.joined} joined, ${payload.online} online`)
  if (event === 'presence' && payload.left !== undefined) console.log(`* ${payload.left} left, ${payload.online} online`)
})

socket.on('close', () => { process.exit(0) })

createInterface({ input: process.stdin }).on('line', (text) => {
  if (text.trim() === '') return
  socket.send(JSON.stringify({ channel: room, event: 'message', payload: { from: name, text } }))
}).on('close', () => { socket.close() })
