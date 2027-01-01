import { IBlueprint } from '@stone-js/core'
import { NodeConsoleAdapter } from '../src/NodeConsoleAdapter'
import { nodeConsoleAdapterResolver } from '../src/resolvers'

const mockBlueprint = {
  get: vi.fn().mockReturnValue(() => ({}))
} as unknown as IBlueprint

describe('NodeConsoleAdapter Resolvers', () => {
  describe('nodeConsoleAdapterResolver', () => {
    it('should create an adapter instance with the correct configuration', () => {
      const adapter = nodeConsoleAdapterResolver(mockBlueprint)
      expect(adapter).toBeInstanceOf(NodeConsoleAdapter)
    })
  })
})
