import { check } from './checker'
import { readProject } from './project'
import { buildReport, failedReport } from './report'
import type { CheckReport } from './declarations'
import type { McpToolDef } from '../declarations'
import { APP_CONTEXT_FILE, readAppContext } from '../appContext'

/** The name the tool is advertised under. */
export const CHECK_TOOL_NAME = 'stone_check'

/**
 * `stone_check` for a coding assistant: the same rules as `stone check`, over the configuration the
 * running application published.
 *
 * It is a thin call to the same checker and builds nothing: an MCP server must stay responsive, and
 * assembling the application is the command's job. So it answers from `.stone/app-context.json`, the
 * file a development build makes the application publish, and says what to run when there is none.
 *
 * @param cwd - The project root.
 * @returns The tool.
 */
export function createCheckTool (cwd: string = process.cwd()): McpToolDef {
  return {
    name: CHECK_TOOL_NAME,
    description:
      'Check the app against the rules `stone check` applies (adapter, routes, unknown config keys, ' +
      'decorator setup in tsconfig and in the test runner, modules installed but not activated) and get ' +
      'back the same JSON document as `stone check --json`: findings with a stable `code`, what is wrong, ' +
      'the one thing to do about it (`fix`), a docs path and where it is. Answers from the configuration ' +
      'the running app published; if none was published it says so and names the command to run.',
    handler: (): CheckReport => {
      const context = readAppContext(cwd)

      if (context === undefined) {
        return failedReport(
          `No running application has published its configuration (${APP_CONTEXT_FILE} does not exist).`,
          'Run `stone check --json` in a shell, or run the application once with `stone dev` and call this tool again.',
          false
        )
      }

      const snapshot = { context, complete: true }

      return buildReport(check(snapshot, readProject(cwd)), { strict: false, snapshot })
    }
  }
}
