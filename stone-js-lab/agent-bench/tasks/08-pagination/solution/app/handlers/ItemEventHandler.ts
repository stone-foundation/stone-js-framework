import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get } from '@stone-js/router'
import { Item, ItemService } from '../services/ItemService'

export interface ItemEventHandlerOptions {
  itemService: ItemService
}

export interface ItemPage {
  items: Item[]
  page: number
  limit: number
  total: number
}

const DEFAULT_PAGE = 1
const DEFAULT_LIMIT = 20
const MAX_LIMIT = 100

/**
 * A whole number of at least 1, or the fallback.
 */
const positiveInteger = (value: unknown, fallback: number): number => {
  const number = Number(value)

  return value !== undefined && value !== '' && Number.isInteger(number) && number >= 1 ? number : fallback
}

@EventHandler('/items')
export class ItemEventHandler {
  private readonly itemService: ItemService

  constructor ({ itemService }: ItemEventHandlerOptions) {
    this.itemService = itemService
  }

  @Get('/')
  list (event: IncomingHttpEvent): ItemPage {
    const page = positiveInteger(event.get('page'), DEFAULT_PAGE)
    const limit = Math.min(positiveInteger(event.get('limit'), DEFAULT_LIMIT), MAX_LIMIT)
    const items = this.itemService.list()

    return { items: items.slice((page - 1) * limit, page * limit), page, limit, total: items.length }
  }
}
