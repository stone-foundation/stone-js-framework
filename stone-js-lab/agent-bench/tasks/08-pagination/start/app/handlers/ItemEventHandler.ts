import { EventHandler, Get } from '@stone-js/router'
import { Item, ItemService } from '../services/ItemService'

export interface ItemEventHandlerOptions {
  itemService: ItemService
}

@EventHandler('/items')
export class ItemEventHandler {
  private readonly itemService: ItemService

  constructor ({ itemService }: ItemEventHandlerOptions) {
    this.itemService = itemService
  }

  @Get('/')
  list (): Item[] {
    return this.itemService.list()
  }
}
