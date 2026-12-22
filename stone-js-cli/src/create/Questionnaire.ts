import fsExtra from 'fs-extra'
import { basePath } from '@stone-js/filesystem'
import { ConsoleContext } from '../declarations'
import { getAvailableStarters } from './StarterContract'
import { CancellationError } from '../errors/CancellationError'

const { pathExistsSync } = fsExtra

/**
 * Represents a Questionnaire to guide users in creating a Stone.js application.
 */
export class Questionnaire {
  /**
   * Factory method to create a new Questionnaire instance.
   *
   * @param context - The service container to manage dependencies.
   * @returns A new instance of Questionnaire.
   */
  static create (context: ConsoleContext): Questionnaire {
    return new this(context)
  }

  /**
   * Initializes a new Questionnaire instance.
   *
   * @param context - The service container to manage dependencies.
   */
  constructor (private readonly context: ConsoleContext) {}

  /**
   * Returns the available starters: those from the configured/default links plus any
   * auto-detected installed starter packages. The CLI knows nothing about specific starters —
   * titles come from each starter's own manifest.
   */
  private async getTemplates (): Promise<Array<Record<'value' | 'title', string>>> {
    const starters = await getAvailableStarters(this.context.blueprint, {
      cwd: basePath(),
      output: { info: (message: string) => this.context.commandOutput.info(message) }
    })
    return starters.map(({ value, title }) => ({ value, title: title ?? value }))
  }

  /**
   * Returns the available typing options.
   */
  private get typings (): Array<Record<'value' | 'title', string>> {
    return [
      { value: 'typescript', title: 'TypeScript' },
      { value: 'vanilla', title: 'None (Vanilla)' }
    ]
  }

  /**
   * Returns the available package managers.
   */
  private get packageManagers (): Array<Record<'value' | 'title', string>> {
    return [
      { value: 'npm', title: 'Npm' },
      { value: 'yarn', title: 'Yarn' },
      { value: 'pnpm', title: 'Pnpm' }
    ]
  }

  /**
   * Returns the available Stone.js modules.
   *
   * Everything here is installed as a runtime dependency, so a development tool does not belong:
   * `@stone-js/testing` and `@stone-js/mcp-dev` are left out on purpose (every starter already
   * carries the first as a devDependency). The same goes for starter packs and for the building
   * blocks a module brings along. `tests/create/QuestionnaireModules.spec.ts` lists those
   * exclusions and fails when a published package is neither offered nor excused.
   */
  private get stoneModules (): Array<Record<'value' | 'title', string>> {
    return [
      // Core
      { value: '@stone-js/router', title: 'Router (universal routing)' },
      { value: '@stone-js/env', title: 'Dotenv (environment variables)' },
      { value: '@stone-js/config-source', title: 'Config sources (files, AWS SSM, secrets, live reload)' },
      { value: '@stone-js/filesystem', title: 'Filesystem (files, paths, uploads)' },
      // Frontend
      { value: '@stone-js/use-react', title: 'React (SSR / SSG / SPA)' },
      { value: '@stone-js/use-view', title: 'View engine (framework-agnostic)' },
      { value: '@stone-js/browser-adapter', title: 'Browser Adapter (SPA)' },
      // Mobile
      { value: '@stone-js/use-react-native', title: 'React Native (mobile screens, Expo)' },
      { value: '@stone-js/react-native-adapter', title: 'React Native Adapter (deep links, in-app navigation)' },
      // Domain and API
      { value: '@stone-js/validation', title: 'Validation (schemas, decorators)' },
      { value: '@stone-js/resources', title: 'Resources (typed representations)' },
      { value: '@stone-js/openapi', title: 'OpenAPI (derived from your routes)' },
      { value: '@stone-js/mcp', title: 'MCP (your routes as tools for AI agents)' },
      { value: '@stone-js/auth', title: 'Auth (stateless JWT / OAuth)' },
      { value: '@stone-js/authz', title: 'Authorization (abilities, per-route ACL)' },
      { value: '@stone-js/rate-limit', title: 'Rate limit (per subject, any context)' },
      { value: '@stone-js/i18n', title: 'i18n (per-request locale)' },
      { value: '@stone-js/store', title: 'Store (state, with SSR hydration)' },
      // Infrastructure
      { value: '@stone-js/cache', title: 'Cache' },
      { value: '@stone-js/queue', title: 'Queue' },
      { value: '@stone-js/event-bus', title: 'Event bus' },
      { value: '@stone-js/realtime', title: 'Realtime (WebSocket rooms and presence)' },
      { value: '@stone-js/notifications', title: 'Notifications (email and in-app, delivered out of band)' },
      { value: '@stone-js/cloud-file', title: 'Cloud file storage' },
      { value: '@stone-js/telemetry', title: 'Telemetry (traces, metrics, logs)' },
      // Node runtimes
      { value: '@stone-js/node-http-adapter', title: 'Node HTTP Adapter (server)' },
      { value: '@stone-js/node-cli-adapter', title: 'Node Console Adapter (CLI)' },
      { value: '@stone-js/node-ws-adapter', title: 'Node WebSocket Adapter' },
      // Edge / Web-standard
      { value: '@stone-js/fetch-adapter', title: 'Fetch Adapter (Web-standard Request)' },
      { value: '@stone-js/edge-adapter', title: 'Edge Adapter (edge runtimes)' },
      // AWS
      { value: '@stone-js/aws-lambda-http-adapter', title: 'AWS Lambda HTTP Adapter' },
      { value: '@stone-js/aws-lambda-adapter', title: 'AWS Lambda Adapter (generic events)' },
      { value: '@stone-js/aws-apigw-ws-adapter', title: 'AWS API Gateway WebSocket Adapter' },
      // Azure
      { value: '@stone-js/azure-functions-http-adapter', title: 'Azure Functions HTTP Adapter' },
      { value: '@stone-js/azure-functions-adapter', title: 'Azure Functions Adapter (generic)' },
      // GCP
      { value: '@stone-js/gcp-cloud-functions-http-adapter', title: 'GCP Cloud Functions HTTP Adapter' },
      { value: '@stone-js/gcp-cloud-functions-adapter', title: 'GCP Cloud Functions Adapter (generic)' },
      // Tencent
      { value: '@stone-js/tencent-scf-http-adapter', title: 'Tencent SCF HTTP Adapter' },
      { value: '@stone-js/tencent-scf-adapter', title: 'Tencent SCF Adapter (generic)' },
      // Alibaba
      { value: '@stone-js/alibaba-fc-http-adapter', title: 'Alibaba FC HTTP Adapter' },
      { value: '@stone-js/alibaba-fc-adapter', title: 'Alibaba FC Adapter (generic)' }
    ]
  }

  /**
   * Returns the available testing frameworks.
   */
  private get testingFrameworks (): Array<Record<'value' | 'title', string>> {
    return [
      { value: '', title: 'None' },
      { value: 'vitest', title: 'Vitest' }
    ]
  }

  /**
   * Returns the messages for prompts.
   */
  private get messages (): Record<string, string> {
    return {
      projectName: 'Project name: ',
      template: 'Starter template: ',
      typing: 'Static type checker: ',
      packageManager: 'Package manager: ',
      modules: 'Stone modules: ',
      testing: 'Testing framework: ',
      initGit: 'Initialize Git repository? ',
      overwrite: 'Overwrite directory: '
    }
  }

  /**
   * Runs the questionnaire and collects user answers.
   *
   * @returns A promise that resolves with the user's answers.
   */
  async getAnswers (): Promise<Record<string, unknown>> {
    const answers: Record<string, string | boolean | string[]> = {}
    const overwrite = this.context.blueprint.get<boolean>('stone.createApp.overwrite')
    const projectName = this.context.blueprint.get<string>('stone.createApp.projectName')

    answers.projectName = projectName ?? this.orCancel(
      await this.context.commandInput.ask(this.messages.projectName, 'stone-project')
    )

    const projectPath = basePath(answers.projectName)

    if (pathExistsSync(projectPath)) {
      answers.overwrite = overwrite ?? this.orCancel(
        await this.context.commandInput.confirm(this.getOverwriteMessage(answers.projectName))
      )

      // Refusing to erase existing files is the answer the prompt asked for, and nothing has been
      // written yet at this point, so there is nothing to clean up either.
      if (!answers.overwrite) { this.cancel() }
    }

    answers.typing = this.orCancel(
      await this.context.commandInput.choice(this.messages.typing, this.typings, [0])
    )

    // `--starter <id>` already answered this one: asking again would let the user contradict the
    // flag they just passed.
    const chosenTemplate = this.context.blueprint.get<string>('stone.createApp.template', '')

    answers.template = this.context.blueprint.get<boolean>('stone.createApp.templateExplicit', false)
      ? chosenTemplate
      : this.orCancel(
        await this.context.commandInput.choice(this.messages.template, await this.getTemplates(), [0])
      )

    answers.packageManager = this.orCancel(
      await this.context.commandInput.choice(this.messages.packageManager, this.packageManagers, [0])
    )

    // Selecting no module is a valid answer here, and comes back as an empty array rather than
    // nothing at all, so it is not mistaken for an abandoned prompt.
    answers.modules = this.orCancel(
      await this.context.commandInput.choice(this.messages.modules, this.stoneModules, [], true)
    )

    answers.testing = this.orCancel(
      await this.context.commandInput.choice(this.messages.testing, this.testingFrameworks, [0])
    )

    answers.initGit = this.orCancel(await this.context.commandInput.confirm(this.messages.initGit))

    answers.confirmation = this.orCancel(
      await this.context.commandInput.confirm(this.getConfirmationMessage(answers))
    )

    if (!answers.confirmation) { this.cancel() }

    return answers
  }

  /**
   * An answer, or a cancellation when the prompt was abandoned.
   *
   * Interrupting a prompt with Ctrl-C does not end the process: the prompt resolves with nothing
   * and the questionnaire would carry on asking, then scaffold from answers the user never gave.
   * Submitting an empty value is different, and stays a real answer: an empty text answer comes
   * back as `''` and an empty multi-select as `[]`, so only a genuinely abandoned prompt is
   * `undefined`.
   *
   * @param answer - What the prompt returned.
   * @returns The answer.
   * @throws {CancellationError} When the prompt was abandoned.
   */
  private orCancel<T>(answer: T | undefined): T {
    if (answer === undefined) { this.cancel() }
    return answer
  }

  /**
   * Stop the questionnaire because the user chose to.
   *
   * @throws {CancellationError} Always.
   */
  private cancel (): never {
    // The second sentence is the one a user who just refused to overwrite a directory needs.
    throw new CancellationError('Operation cancelled. Nothing was created.')
  }

  /**
   * Generates a message to confirm overwriting a directory.
   *
   * @param projectName - The project name.
   * @returns The confirmation message.
   */
  private getOverwriteMessage (projectName: string): string {
    return `Target directory (${basePath(projectName)}) is not empty. Remove existing files and continue?`
  }

  /**
   * Generates a summary of the user's answers for confirmation.
   *
   * @param answers - The user's answers.
   * @returns The confirmation message.
   */
  private getConfirmationMessage (answers: Record<string, any>): string {
    const message = Object.entries(answers)
      .filter(([, value]) => value !== undefined)
      .map(([key, value]) => `${String(this.messages[key])}${this.context.commandOutput.format.blue(value)}`)
      .join('\n')

    return `Project will be generated with the following configurations:\n${message}\nDo you confirm?`
  }
}
