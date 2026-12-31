import ts from 'typescript'

/**
 * Private-use code points that bracket a masked region's index.
 *
 * They are never part of valid code outside a string, a template, a comment or JSX text, which are
 * exactly the places a mask replaces, and no identifier, whitespace or `\w` pattern matches them.
 * A rewrite that works on the masked text therefore cannot read, split or reorder a region.
 */
const MASK_OPEN = '\uE000'
const MASK_CLOSE = '\uE001'
const MASK_PATTERN = /\uE000(\d+)\uE001/g

/**
 * A source file with everything that is not code replaced by opaque placeholders.
 */
export interface MaskedSource {
  /**
   * The source where every string, template text, regular expression body, comment and JSX text
   * node is a placeholder. Delimiters (quotes, backticks, slashes) and `${ ... }` expressions are
   * kept, so the code reads as it did and the masked parts can no longer be mistaken for code.
   */
  code: string

  /**
   * Puts the original text back in place of the placeholders. A placeholder that a rewrite removed
   * together with the code around it simply stays removed.
   *
   * @param code - The masked code, rewritten or not.
   * @returns The code with every surviving placeholder replaced by its original text.
   */
  restore: (code: string) => string
}

/**
 * Picks how a file is parsed from its extension.
 *
 * @param fileName - The file name, only its extension is read.
 * @returns The script kind to parse with.
 */
const scriptKindOf = (fileName: string): ts.ScriptKind => {
  if (/\.[cm]?ts$/i.test(fileName)) return ts.ScriptKind.TS
  if (/\.tsx$/i.test(fileName)) return ts.ScriptKind.TSX
  if (/\.(?:[cm]?js|[cm]?jsx)$/i.test(fileName)) return ts.ScriptKind.JSX
  return ts.ScriptKind.TSX
}

/**
 * Parses a source file, or says that it cannot be read cleanly.
 *
 * The TypeScript parser never throws: it recovers from a syntax error and returns a tree that is
 * partly invented. Such a tree is worse than none, because a caller would act on nodes that are not
 * in the file. A file with any syntax diagnostic is therefore reported as unreadable.
 *
 * @param source - The file's text.
 * @param fileName - The file's name, used to choose between JavaScript, TypeScript and JSX.
 * @returns The tree, or undefined when the file does not parse without errors.
 */
export function parseSource (source: string, fileName: string): ts.SourceFile | undefined {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, scriptKindOf(fileName))
  const diagnostics = (file as unknown as { parseDiagnostics?: readonly unknown[] }).parseDiagnostics

  return Array.isArray(diagnostics) && diagnostics.length === 0 ? file : undefined
}

/**
 * The name a decorator is written with: `@Name` or `@Name(...)`.
 *
 * @param expression - The decorator's expression.
 * @returns The name, or undefined for any other shape (`@a.b()`, `@(x)`, ...).
 */
const decoratorName = (expression: ts.Expression): string | undefined => {
  if (ts.isIdentifier(expression)) return expression.text
  if (ts.isCallExpression(expression) && ts.isIdentifier(expression.expression)) return expression.expression.text
}

/**
 * Lists the decorators that are attached to a class, by name.
 *
 * A decorator is a declaration only when it decorates a class. The same words in a comment, a
 * string, a template or JSX text are prose, and a decorator on a method or a field is not a class
 * declaration either. Reading the syntax tree answers that question exactly, where a text scan can
 * only guess from the shape of a line.
 *
 * Every class counts, whatever its depth: `export class`, `export default class`, a class
 * expression, and the `export @Dec class` form.
 *
 * @param source - The file's text.
 * @param fileName - The file's name, used to choose between JavaScript, TypeScript and JSX.
 * @returns The decorator names, in source order, or undefined when the file cannot be parsed cleanly.
 */
export function findClassDecoratorNames (source: string, fileName: string): string[] | undefined {
  const file = parseSource(source, fileName)
  if (file === undefined) return undefined

  const names: string[] = []

  const visit = (node: ts.Node): void => {
    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      for (const decorator of ts.getDecorators(node) ?? []) {
        const name = decoratorName(decorator.expression)
        if (name !== undefined) names.push(name)
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return names
}

/**
 * The first line terminator at or after a position.
 *
 * @param source - The text to search.
 * @param from - Where to start.
 * @returns The terminator's index, or the text's length when the last line has none.
 */
const endOfLine = (source: string, from: number): number => {
  for (let index = from; index < source.length; index++) {
    const char = source[index]
    if (char === '\n' || char === '\r' || char === '\u2028' || char === '\u2029') return index
  }

  return source.length
}

/**
 * The end of the comment that opens at a position, if one does.
 *
 * @param source - The file's text.
 * @param index - Where to look.
 * @returns The index just after the comment: the end of the line for a line comment, the closing
 * delimiter for a block comment, or the end of the text for a block that is never closed. Undefined
 * when no comment opens at the position.
 */
const commentEndAt = (source: string, index: number): number | undefined => {
  if (source[index] !== '/') return undefined
  if (source[index + 1] === '/') return endOfLine(source, index)
  if (source[index + 1] !== '*') return undefined

  const close = source.indexOf('*/', index + 2)

  return close === -1 ? source.length : close + 2
}

/**
 * Finds the comments in the parts of a file that are not already known to be something else.
 *
 * Once strings, templates, regular expressions and JSX text are set aside, a `//` or a `/*` that is
 * left can only open a comment. The parser's own list of comments is not used: it hangs them off
 * tokens, and the text that follows a JSX tag is read as a comment by that route.
 *
 * @param source - The file's text.
 * @param skipped - The ranges that are not to be read, sorted by start.
 * @returns The comments' ranges.
 */
const findComments = (source: string, skipped: Array<[number, number]>): Array<[number, number]> => {
  const comments: Array<[number, number]> = []
  let skip = 0
  let index = source.startsWith('#!') ? endOfLine(source, 0) : 0

  if (index > 0) comments.push([0, index])

  while (index < source.length) {
    while (skip < skipped.length && skipped[skip][1] <= index) skip++

    if (skip < skipped.length && skipped[skip][0] <= index) {
      index = skipped[skip][1]
    } else {
      const end = commentEndAt(source, index)

      if (end !== undefined) comments.push([index, end])

      index = end ?? index + 1
    }
  }

  return comments
}

/**
 * Replaces everything in a file that is not code with a placeholder, so a rewrite of the code
 * cannot touch it.
 *
 * Not code: the text of string literals, the text of template literals (but not the `${ ... }`
 * expressions in them, those are code), the body of regular expression literals, comments and JSX
 * text. Quotes, backticks and slashes stay, so `'see Http.get()'` becomes `'<placeholder>'`.
 *
 * Module specifiers stay as they are (`from 'x'`, `export * from 'x'`, `import('x')`), because they
 * are part of the program's structure and the rewrites that look for an import need to read them.
 *
 * What is code and what is not is decided by the parser, which tells a regular expression from a
 * division, a JSX element from a comparison and a template's text from its expressions. Nothing here
 * guesses from the shape of the text.
 *
 * @param source - The file's text.
 * @param fileName - The file's name, used to choose between JavaScript, TypeScript and JSX.
 * @returns The masked source, or undefined when the file cannot be read cleanly (a syntax error, or
 * text that already holds the placeholder's own code points). A caller must leave such a file alone.
 */
export function maskNonCode (source: string, fileName: string): MaskedSource | undefined {
  if (source.includes(MASK_OPEN) || source.includes(MASK_CLOSE)) return undefined

  const file = parseSource(source, fileName)
  if (file === undefined) return undefined

  const masked: Array<[number, number]> = []
  const specifiers = new Set<ts.Node>()

  const keep = (node: ts.Node | undefined): void => {
    if (node !== undefined) specifiers.add(node)
  }

  const visit = (node: ts.Node): void => {
    const start = node.getStart(file)

    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      keep(node.moduleSpecifier)
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      keep(node.moduleReference.expression)
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      keep(node.arguments[0])
    } else if (ts.isStringLiteral(node) && !specifiers.has(node)) {
      masked.push([start + 1, node.end - 1])
    } else if (ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateTail(node)) {
      masked.push([start + 1, node.end - 1])
    } else if (ts.isTemplateHead(node) || ts.isTemplateMiddle(node)) {
      masked.push([start + 1, node.end - 2])
    } else if (ts.isRegularExpressionLiteral(node)) {
      masked.push([start + 1, source.lastIndexOf('/', node.end - 1)])
    } else if (ts.isJsxText(node) && !node.containsOnlyTriviaWhiteSpaces) {
      masked.push([node.pos, node.end])
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  // A module specifier is not masked, but it is not free text either: `from 'https://esm.sh/x'`
  // holds a `//` that must not be read as the start of a comment.
  const skipped = [...masked, ...[...specifiers].map((node): [number, number] => [node.getStart(file), node.end])]
    .sort((a, b) => a[0] - b[0])
  const ranges = [...masked, ...findComments(source, skipped)]
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0])

  const originals: string[] = []
  let code = ''
  let cursor = 0

  for (const [from, to] of ranges) {
    code += `${source.slice(cursor, from)}${MASK_OPEN}${originals.length}${MASK_CLOSE}`
    originals.push(source.slice(from, to))
    cursor = to
  }

  code += source.slice(cursor)

  return {
    code,
    restore: (rewritten: string): string => rewritten.replace(MASK_PATTERN, (_match, index: string) => originals[Number(index)])
  }
}
