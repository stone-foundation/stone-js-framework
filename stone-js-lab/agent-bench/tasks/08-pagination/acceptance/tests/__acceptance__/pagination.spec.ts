import { createTestApp } from '@stone-js/testing'
import { makeIncomingHttpEvent } from '@stone-js/testing/http'

interface Page {
  items: Array<{ id: number }>
  page: number
  limit: number
  total: number
}

const ask = async (query = ''): Promise<{ statusCode: number, page: Page }> => {
  const app = await createTestApp()
  const response = await app.send(makeIncomingHttpEvent({ method: 'GET', url: `/items${query}` }))
  return { statusCode: response.statusCode, page: response.json<Page>() }
}

const ids = (page: Page): number[] => page.items.map((item) => item.id)
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, index) => from + index)

describe('GET /items', () => {
  it('answers the first twenty items by default', async () => {
    const { statusCode, page } = await ask()

    expect(statusCode).toBe(200)
    expect(ids(page)).toEqual(range(1, 20))
    expect(page).toMatchObject({ page: 1, limit: 20, total: 120 })
  })

  it('answers the page and the limit it is asked for', async () => {
    const { page } = await ask('?page=2&limit=5')

    expect(ids(page)).toEqual(range(6, 10))
    expect(page).toMatchObject({ page: 2, limit: 5, total: 120 })
  })

  it('answers the last page with what is left', async () => {
    const { page } = await ask('?page=2&limit=100')

    expect(ids(page)).toEqual(range(101, 120))
    expect(page).toMatchObject({ page: 2, limit: 100, total: 120 })
  })

  it('answers no item beyond the last page', async () => {
    const { statusCode, page } = await ask('?page=50')

    expect(statusCode).toBe(200)
    expect(page.items).toEqual([])
    expect(page).toMatchObject({ page: 50, limit: 20, total: 120 })
  })

  it('lowers a limit above 100 to 100', async () => {
    const { page } = await ask('?limit=500')

    expect(page.limit).toBe(100)
    expect(ids(page)).toEqual(range(1, 100))
  })

  it.each(['0', '-3', 'abc', '2.5', ''])('replaces the limit "%s" by its default', async (limit) => {
    const { statusCode, page } = await ask(`?limit=${limit}`)

    expect(statusCode).toBe(200)
    expect(page.limit).toBe(20)
    expect(page.items).toHaveLength(20)
  })

  it.each(['0', '-1', 'abc', '1.5', ''])('replaces the page "%s" by its default', async (value) => {
    const { statusCode, page } = await ask(`?page=${value}&limit=10`)

    expect(statusCode).toBe(200)
    expect(page.page).toBe(1)
    expect(ids(page)).toEqual(range(1, 10))
  })
})
