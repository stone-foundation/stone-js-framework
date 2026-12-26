import { IncomingEvent } from '@stone-js/core'
import { connectionOf } from './compat'
import { Broadcaster, RealtimeGateway, OnSubscribe, OnDisconnect, OnEvent } from '@stone-js/realtime'

/** A chat message on the room. */
export interface ChatMessage {
  from: string
  text: string
}

/**
 * ChatGateway
 *
 * Every socket frame is an event with its own container, handled by a fresh instance of this class:
 * nothing is kept in it between two frames. Who is connected and subscribed is the connection
 * store's business, read with `members(channel)`.
 */
@RealtimeGateway()
export class ChatGateway {
  private readonly realtime: Broadcaster

  /**
   * @param realtime - The default broadcaster. The container passes a proxy, so destructure it.
   */
  constructor ({ realtime }: { realtime: Broadcaster }) {
    this.realtime = realtime
  }

  /** A socket joined a channel (the payload): tell that channel who, and how many are there now. */
  @OnSubscribe()
  async onJoin (channel: string, event: IncomingEvent): Promise<void> {
    const online = (await this.realtime.members(channel)).length
    await this.realtime.to(channel).emit('presence', { joined: connectionOf(event)?.id, online })
  }

  /** A socket left. It is already out of every channel, so the count is the new one. */
  @OnDisconnect()
  async onLeave (_: unknown, event: IncomingEvent): Promise<void> {
    const online = (await this.realtime.members('room:general')).length
    await this.realtime.to('room:general').emit('presence', { left: connectionOf(event)?.id, online })
  }

  /** A client sent `message` on the room: hand it to every subscriber of the room. */
  @OnEvent('room:general', 'message')
  async onMessage (message: ChatMessage): Promise<void> {
    await this.realtime.to('room:general').emit('message', message)
  }
}
