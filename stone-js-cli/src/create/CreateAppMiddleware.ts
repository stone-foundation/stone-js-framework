import fsExtra from 'fs-extra'
import { basename, join } from 'node:path'
import { simpleGit } from 'simple-git'
import { CliError } from '../errors/CliError'
import { execFileSync } from 'node:child_process'
import { MetaPipe, NextPipe } from '@stone-js/pipeline'
import { IBlueprint, isNotEmpty } from '@stone-js/core'
import { basePath } from '@stone-js/filesystem'
import { CreateAppConfig } from '../options/CreateAppConfig'
import { ConsoleContext, PackageJson } from '../declarations'
import { deriveVanilla } from './vanilla'
import { formatStarterList, getAvailableStarters, materializeStarter } from './StarterContract'

const { pathExistsSync, existsSync, renameSync, removeSync, readJsonSync, writeJsonSync } = fsExtra

/**
 * Materialise the selected starter into the destination directory.
 *
 * Resolves the starter from the registered providers (the default official provider or any
 * third-party provider declared under `stone.createApp.starters`) and copies its files using
 * the starter's own source (git/local/custom). Nothing about the starter set is hard-coded here.
 *
 * @param context - Input data to transform via middleware.
 * @param next - Function to pass to the next middleware.
 * @returns A promise resolving with the context object.
 */
export const CloneStarterMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const {
    overwrite = false,
    templateExplicit = false,
    projectName = 'stone-project',
    template = 'basic-service-declarative'
  } = context.blueprint.get<CreateAppConfig>('stone.createApp', {} as any)

  const destDir = basePath(projectName)

  if (!overwrite && pathExistsSync(destDir)) {
    throw new CliError(`Target directory (${destDir}) is not empty. Remove existing files and continue.`)
  }

  const starters = await getAvailableStarters(context.blueprint, {
    cwd: basePath(),
    output: { info: (message: string) => context.commandOutput.info(message) }
  })
  const requested = starters.find((s) => s.value === template)

  // An explicitly requested starter that does not exist must fail: falling back would scaffold a
  // different project than the one asked for, and the user only finds out much later.
  if (requested === undefined && templateExplicit) {
    throw new CliError(
      `Unknown starter "${template}".\nAvailable starters:\n${formatStarterList(starters)}`
    )
  }

  const starter = requested ?? starters[0]

  if (starter === undefined) {
    throw new CliError('No starter available. Pass one with `--from <link>` or install a starter package.')
  }

  context.commandOutput.info(`Creating project in ${destDir}`)

  existsSync(destDir) && removeSync(destDir)

  materializeStarter(starter, destDir)

  const packageJson = readJsonSync(join(destDir, 'package.json'))

  context.blueprint.add('stone.createApp', { destDir, packageJson })

  return await next(context)
}

/**
 * Install dependencies.
 *
 * @param context - Input data to transform via middleware.
 * @param next - Function to pass to the next middleware.
 * @returns A promise resolving with the context object.
 */
export const InstallDependenciesMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const {
    testing,
    destDir,
    modules = [],
    packageManager: chosenManager
  } = context.blueprint.get<CreateAppConfig>('stone.createApp', {} as any)

  const allowedManagers = ['npm', 'yarn', 'pnpm']

  if (!allowedManagers.includes(chosenManager)) {
    throw new CliError(`Unsupported package manager: ${chosenManager}`)
  }

  // A starter that is a pnpm workspace only works installed with pnpm: `npm install` does not read
  // `pnpm-workspace.yaml`, so no package of the workspace gets its dependencies. And pnpm refuses to
  // add a dependency to the root of a workspace unless it is told that is what is meant.
  const workspace = destDir !== undefined && existsSync(join(destDir, 'pnpm-workspace.yaml'))
  const packageManager = workspace ? 'pnpm' : chosenManager
  const rootFlag = workspace ? ['--workspace-root'] : []

  if (packageManager !== chosenManager) {
    context.commandOutput.warn(`This starter is a pnpm workspace, so it is installed with pnpm and not with ${chosenManager}.`)
    // The next steps print the commands to run: they must name the manager that was really used.
    context.blueprint.add('stone.createApp', { packageManager })
  }

  const installCmd = packageManager === 'yarn' || workspace ? 'add' : 'install'
  const devFlag = packageManager === 'yarn' ? '--dev' : '--save-dev'
  // Whatever runner was named, plus the coverage provider Vitest needs. `''` means none.
  const testingDeps = isNotEmpty<string>(testing)
    ? [testing, ...(testing === 'vitest' ? ['@vitest/coverage-v8'] : [])]
    : []

  context.commandOutput.info('Installing packages. This might take a while...')

  const run = (args: string[]): void => {
    try {
      execFileSync(packageManager, args, { cwd: destDir, shell: false, stdio: 'inherit' })
    } catch (error: any) {
      // The user did not pick pnpm for a workspace starter, so "pnpm" not found needs saying.
      if (workspace && error?.code === 'ENOENT') {
        throw new CliError('This starter is a pnpm workspace and pnpm is not installed. Install it (https://pnpm.io/installation), then run the command again.', { cause: error })
      }
      throw error
    }
  }

  let installed = false

  if (modules.length > 0) {
    run([installCmd, ...rootFlag, ...modules])
    installed = true
  }

  // A test runner is a development dependency, and it was being installed as a runtime one: a
  // deployed application shipped Vitest, and the starter that already declared it in
  // `devDependencies` had it moved. Installed separately so the flag applies only to these.
  if (testingDeps.length > 0) {
    run([installCmd, ...rootFlag, devFlag, ...testingDeps])
    installed = true
  }

  // Adding a package installs the project and nothing else: in a workspace that is its root, so the
  // applications and packages under it still have none of their dependencies. And a project with no
  // module and no test runner to add had nothing installed at all.
  if (workspace || !installed) {
    run(['install'])
  }

  // The package manager just rewrote package.json on disk with the chosen modules in
  // `dependencies`. Re-read it so the finalize step writes THAT manifest, not the stale copy
  // captured before install (which would silently drop every module the user selected).
  if (destDir !== undefined) {
    context.blueprint.add('stone.createApp', { packageJson: readJsonSync(join(destDir, 'package.json')) })
  }

  return await next(context)
}

/**
 * Convert the scaffolded project to vanilla JavaScript when `typing === 'vanilla'`.
 *
 * Stone.js is a TypeScript AND JavaScript framework: the templates are authored once in TS and
 * the JS variant is DERIVED (types stripped, stage-3 decorators preserved), so both the
 * declarative and imperative APIs are available 1:1 in TS and JS without a second template set.
 *
 * @param context - Input data to transform via middleware.
 * @param next - Function to pass to the next middleware.
 * @returns A promise resolving with the context object.
 */
export const ConvertToVanillaMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const { typing, destDir = '' } = context.blueprint.get<CreateAppConfig>('stone.createApp', {} as any)

  if (typing === 'vanilla' && destDir.length > 0) {
    const generated = deriveVanilla(join(destDir, 'app'))
    context.commandOutput.info(`Converted ${generated.length} file(s) to vanilla JavaScript.`)
  }

  return await next(context)
}

/**
 * Configure testing.
 *
 * @param context - Input data to transform via middleware.
 * @param next - Function to pass to the next middleware.
 * @returns A promise resolving with the context object.
 */
export const ConfigureTestingMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const {
    typing,
    testing,
    packageJson,
    destDir = ''
  } = context.blueprint.get<CreateAppConfig>('stone.createApp', {} as any)

  if (testing !== 'vitest') {
    if (isNotEmpty<PackageJson>(packageJson)) {
      delete packageJson.scripts.test
      delete packageJson.scripts['test:cvg']
    }
    removeSync(join(destDir, 'vitest.config.ts'))
  } else if (typing === 'vanilla') {
    renameSync(join(destDir, 'vitest.config.ts'), join(destDir, 'vitest.config.js'))
  }

  return await next(context)
}

/**
 * A scoped npm package name, `@scope/name`.
 */
const SCOPED_PACKAGE_NAME = /^@[a-z0-9-~][a-z0-9-._~]*\/[a-z0-9-~][a-z0-9-._~]*$/

/**
 * The npm package name of the project that was asked for.
 *
 * A starter is a template and carries its own name in `package.json` (`basic-service-declarative`),
 * which is not the name of the project made from it. A scoped name is kept as typed; any other is the
 * name of the directory, made valid for npm (lowercase, no spaces, no leading dot or underscore).
 *
 * @param projectName - What the user typed or was asked.
 * @param destDir - The directory the project was created in.
 * @returns The package name, or undefined when nothing valid can be made of it.
 */
function toPackageName (projectName: string, destDir: string): string | undefined {
  if (SCOPED_PACKAGE_NAME.test(projectName)) { return projectName }

  const name = basename(destDir)
    .toLowerCase()
    .replace(/[^a-z0-9-._~]+/g, '-')

  // Leading dots, underscores and dashes, and trailing dashes, are not part of a package name. Two
  // scans rather than `/-+$/`, which a long run of dashes followed by another character makes quadratic.
  let start = 0
  let end = name.length
  while (start < end && '._-'.includes(name[start])) { start++ }
  while (end > start && name[end - 1] === '-') { end-- }

  return end > start ? name.slice(start, end) : undefined
}

/**
 * Finalize setup.
 *
 * @param context - Input data to transform via middleware.
 * @param next - Function to pass to the next middleware.
 * @returns A promise resolving with the context object.
 */
export const FinalizeMiddleware = async (
  context: ConsoleContext,
  next: NextPipe<ConsoleContext, IBlueprint>
): Promise<IBlueprint> => {
  const {
    packageJson,
    destDir = '',
    packageManager,
    initGit = false,
    projectName: changeDir = ''
  } = context.blueprint.get<CreateAppConfig>('stone.createApp', {} as any)
  const projectName = destDir.split('/').pop()
  const scriptPrefix = packageManager === 'yarn' ? 'yarn' : `${packageManager} run`

  const packageName = toPackageName(changeDir, destDir)

  if (isNotEmpty<PackageJson>(packageJson) && packageName !== undefined) {
    (packageJson as PackageJson & { name?: string }).name = packageName
  }

  writeJsonSync(join(destDir, 'package.json'), packageJson, { spaces: 2 })

  if (initGit) {
    const git = simpleGit(destDir)
    await git.init()
    await git.add('.')

    // The project is complete here. A machine with no git identity (a new laptop, a container, a CI
    // runner) cannot commit, and that is no reason to report a failure for a project that was created.
    await git.commit('Initial commit').catch((error: unknown) => {
      const reason = error instanceof Error ? error.message.split('\n')[0] : String(error)

      context.commandOutput.warn(
        `The project is created, but git could not make its first commit (${reason}). ` +
        'If git has no identity on this machine, set one with `git config --global user.name "Your Name"` ' +
        'and `git config --global user.email "you@example.com"`, then run `git commit -m "Initial commit"` in the project.'
      )
    })
  }

  context.commandOutput.breakLine(1)
  context.commandOutput.succeed(`Successfully created Stone's project "${String(projectName)}"`)
  context.commandOutput.show(`
  🎉 Happy coding!

  To get started:

    cd ${String(changeDir)}/
    ${scriptPrefix} dev

  To build for production:

    ${scriptPrefix} build

  To preview production build:

    ${scriptPrefix} preview

  Documentation:

    Check https://stonejs.dev
  `)

  return await next(context)
}

/**
 * Array of builder pipes with their priorities.
 */
export const CreateAppMiddleware: Array<MetaPipe<ConsoleContext, IBlueprint>> = [
  { priority: 0, module: CloneStarterMiddleware },
  { priority: 1, module: ConvertToVanillaMiddleware },
  { priority: 2, module: InstallDependenciesMiddleware },
  { priority: 3, module: ConfigureTestingMiddleware },
  { priority: 4, module: FinalizeMiddleware }
]
