import { NoticeDeclaration } from './declarations'

/**
 * What a notice declares about itself, and which of the forms its module is.
 *
 * The form is told the way every other `define*` helper tells it: in the options. With neither
 * flag the module is a class, which is what `@Notice` declares.
 */
export interface DefineNoticeOptions {
  /** The name a caller refers to it by, and the key its deduplication is filed under. */
  name: string
  /** The domain event it reacts to. */
  on?: string
  /** The channels it uses. Defaults to `stone.notifications.default`. */
  channels?: string[]
  /** `module` is a class the container builds. This is the default. */
  isClass?: boolean
  /** `module` is a factory: it receives the container and returns the notice. */
  isFactory?: boolean
}

/**
 * Declare a notice imperatively.
 *
 * The imperative half of `@Notice`, and it says exactly the same thing: metadata here, content in
 * the module. Put the result on `stone.notifications.notices`.
 *
 * The module may be a class (the default), a factory (`isFactory: true`, given the container) or an
 * object that answers `notify` (`isClass: false`).
 *
 * @param module - The notice: a class, a factory, or an object answering `notify`.
 * @param options - The notice's metadata, and its form (`isClass`, `isFactory`).
 * @returns The declaration.
 *
 * @example
 * ```ts
 * blueprint.set('stone.notifications.notices', [
 *   defineNotice(ConsentNeeded, { name: 'guardianship.consent_needed', on: 'identity.guardian.invited.v1' })
 * ])
 * ```
 */
export function defineNotice (module: unknown, options: DefineNoticeOptions): NoticeDeclaration

/**
 * Declare a notice imperatively, with the form of the module in third position.
 *
 * @deprecated Put the form in the options, as every other `define*` helper does:
 * `defineNotice(module, { name, isClass: false })`. Removed in 1.0.0.
 *
 * @param module - The notice: a class, or an object answering `notify`.
 * @param options - The notice's metadata.
 * @param isClass - Whether `module` is a class the container should build.
 * @returns The declaration.
 */
export function defineNotice (
  module: unknown,
  options: { name: string, on?: string, channels?: string[] },
  isClass: boolean
): NoticeDeclaration

export function defineNotice (
  module: unknown,
  options: DefineNoticeOptions,
  isClass?: boolean
): NoticeDeclaration {
  const { isClass: classFlag, isFactory, ...metadata } = options

  if (isFactory === true) {
    return { ...metadata, module, isClass: false, isFactory: true }
  }

  return { ...metadata, module, isClass: isClass ?? classFlag ?? true }
}
