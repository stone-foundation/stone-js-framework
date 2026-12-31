import { NextMiddleware } from '@stone-js/core'
import { NodeConsoleAdapterError } from '../../src/errors/NodeConsoleAdapterError'
import { IncomingEventMiddleware } from '../../src/middleware/IncomingEventMiddleware'
import { NodeConsoleAdapterContext, NodeConsoleAdapterResponseBuilder } from '../../src/declarations'
import { NODE_CONSOLE_PLATFORM } from '../../src/constants'

describe('IncomingEventMiddleware', () => {
  let middleware: IncomingEventMiddleware
  let mockContext: NodeConsoleAdapterContext
  let next: NextMiddleware<NodeConsoleAdapterContext, NodeConsoleAdapterResponseBuilder>

  beforeEach(() => {
    middleware = new IncomingEventMiddleware()

    mockContext = {
      rawEvent: {
        foo: 'bar',
        _extra: ['task']
      },
      rawResponse: {},
      executionContext: {},
      incomingEventBuilder: {
        add: vi.fn().mockReturnThis()
      }
    } as unknown as NodeConsoleAdapterContext

    next = vi.fn()
  })

  it('should throw error if context is missing rawEvent or incomingEventBuilder', async () => {
    // @ts-expect-error
    mockContext.rawEvent = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(NodeConsoleAdapterError)

    // @ts-expect-error
    mockContext.rawEvent = { foo: 'bar' } as any
    // @ts-expect-error
    mockContext.incomingEventBuilder = null

    await expect(middleware.handle(mockContext, next)).rejects.toThrow(NodeConsoleAdapterError)
  })

  it('should call next with the modified context', async () => {
    await middleware.handle(mockContext, next)

    expect(next).toHaveBeenCalledWith(mockContext)
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('metadata', { foo: 'bar', _extra: [], _task: 'task' })
    expect(mockContext.incomingEventBuilder?.add).toHaveBeenCalledWith('source', { platform: NODE_CONSOLE_PLATFORM, rawEvent: mockContext.rawEvent, rawContext: mockContext.executionContext })
  })
})
