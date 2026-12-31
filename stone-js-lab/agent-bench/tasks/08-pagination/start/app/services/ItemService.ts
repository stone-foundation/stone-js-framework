import { Service } from '@stone-js/core'

export interface Item {
  id: number
  name: string
}

/**
 * The items of the application: a hundred and twenty, numbered from 1.
 */
@Service({ alias: 'itemService' })
export class ItemService {
  list (): Item[] {
    return Array.from({ length: 120 }, (_, index) => ({ id: index + 1, name: `Item ${index + 1}` }))
  }
}
