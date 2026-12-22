import * as view from '../src/index'

describe('the public entry point', () => {
  it('exposes the head builder, the serializers, the DOM helpers, the loaders and the providers', () => {
    expect(view).toEqual(expect.objectContaining({
      createHead: expect.any(Function),
      defineHead: expect.any(Function),
      serializeHead: expect.any(Function),
      applyHeadToDocument: expect.any(Function),
      applyHeadToHtml: expect.any(Function),
      runServerLoader: expect.any(Function),
      defineServerLoader: expect.any(Function),
      defineViewProvider: expect.any(Function),
      composeProviders: expect.any(Function)
    }))
  })
})
