import { NewTask, NewTaskInput } from './schemas'
import { EventHandler, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'

@EventHandler('/tasks')
export class TaskController {
  @Post('/', { validation: NewTask })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): NewTaskInput & { id: number } {
    return { id: 1, ...event.getMetadataValue<NewTaskInput>('validatedBody') as NewTaskInput }
  }
}
