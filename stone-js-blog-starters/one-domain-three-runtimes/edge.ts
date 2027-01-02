import { serveCloudflare } from '@stone-js/edge-adapter'
import { Application } from './app/Application'
import { TaskController } from './app/TaskController'

/**
 * The edge entry: the one file that exists for a single runtime.
 *
 * A fetch host calls into your module with a Web `Request`, so the entry exports a fetch handler built
 * from the same modules, in the shape the host expects. `serveCloudflare` selects the Fetch adapter
 * whatever else the manifest stacks. The helper does not scan `app/`, so the modules are listed here:
 * a controller added under `app/` is also added to this list.
 */
export default serveCloudflare({ modules: [Application, TaskController] })
