import { RawResponseWrapper } from '../src/RawResponseWrapper'

describe('RawResponseWrapper', () => {
  it('answers what a synchronous render returned', async () => {
    const wrapper = RawResponseWrapper.create({ render: () => 'screen' })

    await expect(wrapper.respond()).resolves.toBe('screen')
  })

  it('waits for an asynchronous render and answers its result', async () => {
    const wrapper = RawResponseWrapper.create({ render: async () => await Promise.resolve('screen') })

    await expect(wrapper.respond()).resolves.toBe('screen')
  })

  it('answers nothing when the view layer deferred no render (the headless case)', async () => {
    const wrapper = RawResponseWrapper.create({})

    await expect(wrapper.respond()).resolves.toBeUndefined()
  })

  it('reports a render that throws as a rejection, never as a synchronous throw', async () => {
    const wrapper = RawResponseWrapper.create({ render: () => { throw new Error('render failed') } })

    const pending = wrapper.respond()

    expect(pending).toBeInstanceOf(Promise)
    await expect(pending).rejects.toThrow('render failed')
  })
})
