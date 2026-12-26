import ts from 'typescript'

/**
 * What a source file declares: the modules it imports, the decorators of its classes and the names
 * it uses.
 */
export interface SourceDeclarations {
  /**
   * The modules the file imports, in source order: `import ... from 'x'`, `export ... from 'x'`,
   * `import x = require('x')`, `import('x')`, `require('x')` and the `import('x')` of a type.
   */
  moduleSpecifiers: string[]

  /**
   * The names of the decorators attached to a class (`@Name` and `@Name(...)`), at any depth, in
   * source order. A decorator on a method, a field or a parameter is not listed.
   */
  classDecorators: string[]

  /**
   * Every identifier that appears as code. The same words in a string, a template, a comment or JSX
   * text are not identifiers and are not listed.
   */
  identifiers: ReadonlySet<string>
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
 * The text of a node when it is a plain string, which is how a module is named.
 *
 * @param node - A node that may be a string.
 * @returns The string, or undefined for anything else (an expression, a template with holes).
 */
const textOf = (node: ts.Node | undefined): string | undefined => {
  if (node !== undefined && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return node.text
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
 * The module a node imports, when it is an import.
 *
 * @param node - Any node of the tree.
 * @returns The module's name, or undefined when the node is not an import or names no plain string.
 */
const importedModule = (node: ts.Node): string | undefined => {
  if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return textOf(node.moduleSpecifier)
  if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) return textOf(node.moduleReference.expression)
  if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) return textOf(node.argument.literal)

  if (ts.isCallExpression(node)) {
    const callee = node.expression
    const isImport = callee.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(callee) && callee.text === 'require')
    if (isImport) return textOf(node.arguments[0])
  }
}

/**
 * Reads what a source file declares, from its syntax tree.
 *
 * This is the question the build asks about a project before it knows how to build it: does it
 * declare the application with a decorator, does it import the router, does it import a browser
 * adapter. Each is a fact about the program, and the words that name it appear just as readily in
 * a documentation page that merely shows one, inside a string, a template, a comment or JSX text. A
 * text scan cannot tell the two apart. The parser can.
 *
 * @param source - The file's text.
 * @param fileName - The file's name, used to choose between JavaScript, TypeScript and JSX.
 * @returns What the file declares, or undefined when it does not parse cleanly. The parser recovers
 * from a syntax error and returns a tree that is partly invented, so a file with any syntax error is
 * reported as unreadable and the caller decides what to do with it.
 */
export function readSourceDeclarations (source: string, fileName: string): SourceDeclarations | undefined {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, scriptKindOf(fileName))
  const diagnostics = (file as unknown as { parseDiagnostics?: readonly unknown[] }).parseDiagnostics

  if (!Array.isArray(diagnostics) || diagnostics.length > 0) return undefined

  const moduleSpecifiers: string[] = []
  const classDecorators: string[] = []
  const identifiers = new Set<string>()

  const visit = (node: ts.Node): void => {
    const module = importedModule(node)
    if (module !== undefined) moduleSpecifiers.push(module)

    if (ts.isIdentifier(node)) identifiers.add(node.text)

    if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
      for (const decorator of ts.getDecorators(node) ?? []) {
        const name = decoratorName(decorator.expression)
        if (name !== undefined) classDecorators.push(name)
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(file)

  return { moduleSpecifiers, classDecorators, identifiers }
}
