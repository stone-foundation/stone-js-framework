import { Pipeline } from '../src/Pipeline'
import { PipelineError } from '../src/PipelineError'

/**
 * The examples of the README, run as they are written there, with the output they announce.
 *
 * Three of them did not do what they said: `.through([...])` with an array threw, `.pipe(v => v + 1)`
 * answered 2 instead of 10 (a pipe receives `(value, next)` and hands its result to `next`), and the
 * factory and class example answered 5 instead of 9. The README says what the code does now, and
 * this keeps it that way.
 */

/** A pipe as the README writes it, `(value, next) => next(...)`, typed loosely like the JavaScript examples. */
const pipe = (fn: (v: any, next: (v: any) => any) => any): any => fn

describe('README examples', () => {
  it('Quick Start', () => {
    const addOne = (v: number, next: (v: any) => any): any => next(v + 1)
    const timesTwo = (v: number, next: (v: any) => any): number => next(v * 2)

    const result = Pipeline.create<number>().send(1).through(addOne, timesTwo).sync().thenReturn()

    expect(result).toBe(4)
  })

  it('Synchronous Pipeline: the pipes are separate arguments', () => {
    const result = Pipeline.create<number>()
      .send(2)
      .through(
        pipe((v, next) => next(v + 3)),
        pipe((v, next) => next(v * 2))
      )
      .sync()
      .thenReturn()

    expect(result).toBe(10)
  })

  it('does not take the pipes as an array, which the README does not do either', () => {
    expect(() => Pipeline.create<number>()
      .send(2)
      .through([(v: number, next: (v: any) => any) => next(v + 3)] as any)
      .sync()
      .thenReturn()).toThrow(PipelineError)
  })

  it('Asynchronous Pipeline', async () => {
    const mockFetch = async (v: number): Promise<number> => await new Promise((resolve) => setTimeout(() => resolve(v * 10), 5))
    const fetch = async (v: number, next: (v: any) => any): Promise<number> => await next(await mockFetch(v))

    const result = await Pipeline.create<number>().send(5).through(fetch).thenReturn()

    expect(result).toBe(50)
  })

  it('Using .pipe() incrementally', () => {
    const result = Pipeline.create<number>()
      .send(1)
      .pipe(pipe((v, next) => next(v + 1)))
      .pipe(pipe((v, next) => next(v * 5)))
      .sync()
      .thenReturn()

    expect(result).toBe(10)
  })

  it('Resolver for Dependency Injection', () => {
    class MyPipe {
      handle (v: string, next: (v: any) => any): string { return next(`Resolved: ${v}`) }
    }
    const resolver = (): MyPipe => new MyPipe()

    const result = Pipeline.create<string>({ resolver } as any)
      .send('value')
      .through({ module: MyPipe, isClass: true })
      .sync()
      .thenReturn()

    expect(result).toBe('Resolved: value')
  })

  it('Hooking Into Lifecycle', () => {
    const seen: string[] = []

    const result = Pipeline.create<number>()
      .on('onProcessingPipe', ({ passable }) => { seen.push(`Processing ${String(passable)}`) })
      .on('onPipeProcessed', ({ passable }) => { seen.push(`Processed ${String(passable)}`) })
      .send(3)
      .through(pipe((v, next) => next(v + 2)))
      .sync()
      .thenReturn()

    expect(result).toBe(5)
    expect(seen).toEqual(['Processing 3', 'Processed 3'])
  })

  it('Factory and Class-Based Pipes: pipes that share a priority run in the order they are given', () => {
    const factoryPipe = (): ((v: number, next: (v: any) => any) => number) => (v, next) => next(v + 2)
    class CustomPipe {
      handle (v: number, next: (v: any) => any): number { return next(v * 3) }
    }

    const result = Pipeline.create<number>()
      .send(1)
      .through(
        { module: factoryPipe, isFactory: true },
        { module: CustomPipe, isClass: true }
      )
      .sync()
      .thenReturn()

    expect(result).toBe(9)
  })

  it('Using .via() to Customize Method Name', () => {
    class Pipe {
      transform (value: string, next: (v: any) => any): string { return next(value + '!') }
    }

    const result = Pipeline.create<string>().send('Wow').through({ module: Pipe, isClass: true }).via('transform').sync().thenReturn()

    expect(result).toBe('Wow!')
  })

  it('Priority-based Execution: the lower number runs first', () => {
    const p1 = { module: (v: number, next: (v: any) => any) => next(v + 1), priority: 10 }
    const p2 = { module: (v: number, next: (v: any) => any) => next(v * 2), priority: 20 }

    const inOrder = Pipeline.create<number>().send(1).through(p1, p2).sync().thenReturn()
    const swapped = Pipeline.create<number>().send(1).through({ ...p1, priority: 20 }, { ...p2, priority: 10 }).sync().thenReturn()

    expect(inOrder).toBe(4)
    expect(swapped).toBe(3)
  })

  it('a pipe with no priority has the default one, 10', () => {
    const plain = (v: number, next: (v: any) => any): any => next(v + 1)
    const later = { module: (v: number, next: (v: any) => any) => next(v * 2), priority: 11 }
    const earlier = { module: (v: number, next: (v: any) => any) => next(v * 2), priority: 9 }

    // 9 runs before the default 10, and 11 after it, whatever the order the pipes are given in.
    expect(Pipeline.create<number>().send(1).through(later, plain).sync().thenReturn()).toBe(4)
    expect(Pipeline.create<number>().send(1).through(plain, later).sync().thenReturn()).toBe(4)
    expect(Pipeline.create<number>().send(1).through(earlier, plain).sync().thenReturn()).toBe(3)
    expect(Pipeline.create<number>().send(1).through(plain, earlier).sync().thenReturn()).toBe(3)
  })
})
