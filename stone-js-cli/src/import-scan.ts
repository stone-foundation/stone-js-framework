import ts from 'typescript'
import { maskNonCode, parseSource } from './source-scan'

/**
 * What stands for the value of a removed call, import or reference. Code that reaches it was not going
 * to work where the module is removed anyway: it only has to parse, and to stay quiet until then.
 */
const STUB = '{}'

/**
 * Lines that hold nothing but a semicolon, which a removal can leave behind.
 */
const EMPTY_STATEMENT = /^\s{0,20};\s{0,20}$/gm

/**
 * A change to the source: the text from `start` to `end` is replaced by `text`.
 */
interface Edit {
  start: number
  end: number
  text: string
}

/**
 * The nodes from the file down to a node, the file first and the node last.
 */
type Chain = ts.Node[]

/**
 * Applies edits to a source. An edit that lies inside another one goes with it.
 *
 * @param source - The source.
 * @param edits - The edits, in any order.
 * @returns The source, edited.
 */
const applyEdits = (source: string, edits: Edit[]): string => {
  const kept: Edit[] = []

  // By start, and the longest first for the same start: the sort is stable, so the first pass settles ties.
  for (const edit of [...edits].sort((a, b) => b.end - a.end).sort((a, b) => a.start - b.start)) {
    const last = kept[kept.length - 1]
    if (last === undefined || edit.start >= last.end) kept.push(edit)
  }

  return kept.reduceRight((text, edit) => `${text.slice(0, edit.start)}${edit.text}${text.slice(edit.end)}`, source)
}

/**
 * The names a static import binds at run time.
 *
 * @param node - The import declaration.
 * @returns The local names, in source order. Empty for `import 'x'` and for type-only forms.
 */
const boundNames = (node: ts.ImportDeclaration): string[] => {
  const clause = node.importClause

  if (clause === undefined || clause.isTypeOnly) return []

  const names = clause.name === undefined ? [] : [clause.name.text]
  const bindings = clause.namedBindings

  if (bindings === undefined) return names
  if (ts.isNamespaceImport(bindings)) return [...names, bindings.name.text]

  return [...names, ...bindings.elements.filter(element => !element.isTypeOnly).map(element => element.name.text)]
}

/**
 * The index after a statement's semicolon, when it follows at once. The parser also takes a semicolon
 * that stands alone on the next line for the end of the statement, but that one is a statement of its own.
 *
 * @param source - The file's text.
 * @param end - Where the statement ends without its semicolon.
 * @returns The index just after the statement.
 */
const afterSemicolon = (source: string, end: number): number => source[end] === ';' ? end + 1 : end

/**
 * The module a `import('x')` call imports, when it is written as a plain string.
 *
 * @param node - Any node.
 * @returns The module, or undefined when the node is not such a call.
 */
const dynamicSpecifier = (node: ts.Node): string | undefined => {
  if (!ts.isCallExpression(node) || node.expression.kind !== ts.SyntaxKind.ImportKeyword) return undefined

  const argument = node.arguments[0]

  return argument !== undefined && (ts.isStringLiteral(argument) || ts.isNoSubstitutionTemplateLiteral(argument))
    ? argument.text
    : undefined
}

/**
 * Whether a node goes on with the expression it is the operand of: `.then`, `[0]`, `(...)`, `!`, `( ... )`.
 *
 * @param parent - The enclosing node.
 * @param child - The node inside it.
 * @returns True when the parent is the child with something chained on it.
 */
const isChainLink = (parent: ts.Node, child: ts.Node): boolean => (
  (ts.isPropertyAccessExpression(parent) ||
    ts.isElementAccessExpression(parent) ||
    ts.isCallExpression(parent) ||
    ts.isNonNullExpression(parent) ||
    ts.isParenthesizedExpression(parent)) && parent.expression === child
)

/**
 * Where a node stands at the start of something that a replacement starting with `{` would break.
 */
interface LeftmostContext {
  /**
   * `statement`: the node starts an expression statement. `arrow`: it starts the expression body of an arrow function.
   */
  kind: 'statement' | 'arrow'

  /**
   * The whole expression of the statement, or the body of the arrow function.
   */
  container: ts.Node

  /**
   * The statement itself and what holds it, for a statement.
   */
  statement?: { node: ts.Node, owner: ts.Node }
}

/**
 * Tells whether a node is the first thing of an expression statement or of an arrow function's body.
 *
 * Only the ancestors that start where the node starts can read a replacement differently, so the walk
 * goes up while they do, and stops at the first statement or arrow function it meets.
 *
 * @param file - The parsed file.
 * @param chain - The nodes from the file down to the node.
 * @param index - The index of the node in the chain.
 * @returns Where the node stands, or undefined when a `{` is read as an object literal there.
 */
const leftmostContext = (file: ts.SourceFile, chain: Chain, index: number): LeftmostContext | undefined => {
  const start = chain[index].getStart(file)
  let current = chain[index]

  for (let parentIndex = index - 1; parentIndex >= 0; parentIndex--) {
    const parent = chain[parentIndex]

    if (ts.isArrowFunction(parent) && parent.body === current) return { kind: 'arrow', container: current }
    if (ts.isSourceFile(parent) || parent.getStart(file) !== start) return undefined
    if (ts.isExpressionStatement(parent)) return { kind: 'statement', container: current, statement: { node: parent, owner: chain[parentIndex - 1] } }

    current = parent
  }

  /* v8 ignore next -- @preserve */ // The file is at the top of every chain, and stops the walk above.
  return undefined
}

/**
 * How a replaced expression is written where it stands.
 */
interface StubOptions {
  /**
   * Whether the chain that hangs on the node goes with it wherever it stands, or only where a stub
   * followed by it would not parse (at the start of a statement or of an arrow function's body).
   */
  chain: 'always' | 'where-needed'

  /**
   * What replaces the whole body of an arrow function.
   */
  arrowBody: string
}

/**
 * Whether a node holds a list of statements, where a statement may be followed by a `;` of its own.
 *
 * @param node - Any node.
 * @returns True for a file, a block, a module block and a switch clause.
 */
const isStatementList = (node: ts.Node): boolean =>
  ts.isSourceFile(node) || ts.isBlock(node) || ts.isModuleBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)

/**
 * Replaces an expression by a stub, written so that it parses where it stands.
 *
 * - Where a `{` would be read as a block (the start of a statement or of an arrow function's body) and
 *   something follows the node, the chain that hangs on it goes with it, so the statement stays one.
 *   What is left after that is wrapped: `0, {}` at the start of a statement, which cannot join the line before
 *   it, and `({})` in an arrow function.
 * - Anywhere else it is `{}`.
 *
 * @param file - The parsed file.
 * @param chain - The nodes from the file down to the node.
 * @param index - The index of the node to replace in the chain.
 * @param options - How the stub is written.
 * @returns The edit.
 */
const stubEdit = (file: ts.SourceFile, chain: Chain, index: number, options: StubOptions): Edit => {
  const context = leftmostContext(file, chain, index)
  let top = index

  if (options.chain === 'always' || (context !== undefined && context.container !== chain[index])) {
    while (top > 0 && isChainLink(chain[top - 1], chain[top])) top--
  }

  const topContext = top === index ? context : leftmostContext(file, chain, top)
  const exact = topContext !== undefined && topContext.container === chain[top]
  let text = STUB

  if (topContext?.kind === 'arrow') text = exact ? options.arrowBody : `(${STUB})`
  if (topContext?.kind === 'statement' && !exact) text = `0, ${STUB}`

  // `if (a) {}; else b()` and `do {}; while (c)` do not parse: a statement that is not in a list takes its semicolon.
  const statement = exact ? topContext?.statement : undefined
  const end = statement !== undefined && !isStatementList(statement.owner) ? statement.node.end : chain[top].end

  return { start: chain[top].getStart(file), end, text }
}

/**
 * The cuts that need no knowledge of what the file does with a name: the import statements of the
 * removed modules, with the names they bind, and their dynamic imports, with the chain hung on each.
 *
 * @param file - The parsed file.
 * @param source - The file's text.
 * @param isRemoved - Tells whether a module, given by its specifier, is one to remove.
 * @returns The edits, and the local names that the removed imports bound.
 */
const cutImports = (file: ts.SourceFile, source: string, isRemoved: (specifier: string) => boolean): { edits: Edit[], names: Set<string> } => {
  const edits: Edit[] = []
  const names = new Set<string>()
  const chain: Chain = []

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      // The parser only accepts a string literal as the module of an import.
      const specifier = (node.moduleSpecifier as ts.StringLiteral).text

      // A type-only import is erased with the types, before a bundler sees it: it is left as it is.
      if (isRemoved(specifier) && node.importClause?.isTypeOnly !== true) {
        edits.push({ start: node.getStart(file), end: afterSemicolon(source, (node.attributes ?? node.moduleSpecifier).end), text: '' })
        boundNames(node).forEach(name => names.add(name))
      }

      return
    }

    const dynamicImport = dynamicSpecifier(node)

    if (dynamicImport !== undefined && isRemoved(dynamicImport)) {
      // An import() has a promise to give: a function that returns one keeps returning a value.
      edits.push(stubEdit(file, [...chain, node], chain.length, { chain: 'always', arrowBody: `(${STUB})` }))
      return
    }

    chain.push(node)
    ts.forEachChild(node, visit)
    chain.pop()
  }

  visit(file)

  return { edits, names }
}

/**
 * Adds the names a binding pattern declares to a set.
 *
 * @param name - The binding name of a parameter, a variable or a catch clause.
 * @param into - Where the names go.
 */
const addBindingNames = (name: ts.BindingName, into: Set<string>): void => {
  if (ts.isIdentifier(name)) {
    into.add(name.text)
    return
  }

  for (const element of name.elements) {
    if (ts.isBindingElement(element)) addBindingNames(element.name, into)
  }
}

/**
 * Adds the names that the statements of a block declare in the block itself: `let`, `const`, classes,
 * functions, enums, interfaces, type aliases, namespaces. A `var` belongs to the function around it.
 *
 * @param statements - The statements of a block, a module block or a switch clause.
 * @param into - Where the names go.
 */
const addBlockNames = (statements: ts.NodeArray<ts.Statement>, into: Set<string>): void => {
  for (const statement of statements) {
    if (ts.isVariableStatement(statement)) {
      if ((statement.declarationList.flags & ts.NodeFlags.BlockScoped) !== 0) {
        statement.declarationList.declarations.forEach(declaration => addBindingNames(declaration.name, into))
      }
    } else if (
      (ts.isClassDeclaration(statement) || ts.isFunctionDeclaration(statement) || ts.isEnumDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) || ts.isModuleDeclaration(statement)) &&
      statement.name !== undefined
    ) {
      into.add(statement.name.text)
    } else if (ts.isImportEqualsDeclaration(statement)) {
      into.add(statement.name.text)
    }
  }
}

/**
 * Adds the names that `var` declares anywhere in a function, nested blocks included, and not in the
 * functions inside it.
 *
 * @param node - The body of a function.
 * @param into - Where the names go.
 */
const addVarNames = (node: ts.Node, into: Set<string>): void => {
  ts.forEachChild(node, child => {
    if (ts.isFunctionLike(child) || ts.isClassStaticBlockDeclaration(child)) return

    if (ts.isVariableDeclarationList(child) && (child.flags & ts.NodeFlags.BlockScoped) === 0) {
      child.declarations.forEach(declaration => addBindingNames(declaration.name, into))
    }

    addVarNames(child, into)
  })
}

/**
 * The names that a node declares for what is inside it, if it opens a scope.
 *
 * Value names and type names are not told apart: a name that is declared in a scope is not the import
 * anywhere inside it, as a value or as a type.
 *
 * @param node - Any node.
 * @returns The names, empty for a node that opens no scope.
 */
const declaredBy = (node: ts.Node): Set<string> => {
  const names = new Set<string>()

  if (ts.isFunctionLike(node)) {
    node.parameters.forEach(parameter => addBindingNames(parameter.name, names))
    node.typeParameters?.forEach(parameter => names.add(parameter.name.text))

    if (ts.isFunctionExpression(node) && node.name !== undefined) names.add(node.name.text)

    const body = (node as ts.FunctionLikeDeclaration).body
    if (body !== undefined) addVarNames(body, names)
  } else if (ts.isClassStaticBlockDeclaration(node)) {
    addVarNames(node.body, names)
  } else if (ts.isBlock(node)) {
    addBlockNames(node.statements, names)
  } else if (ts.isModuleBlock(node)) {
    addBlockNames(node.statements, names)
    addVarNames(node, names)
  } else if (ts.isCaseBlock(node)) {
    node.clauses.forEach(clause => addBlockNames(clause.statements, names))
  } else if (ts.isForStatement(node) || ts.isForInStatement(node) || ts.isForOfStatement(node)) {
    const initializer = node.initializer

    if (initializer !== undefined && ts.isVariableDeclarationList(initializer) && (initializer.flags & ts.NodeFlags.BlockScoped) !== 0) {
      initializer.declarations.forEach(declaration => addBindingNames(declaration.name, names))
    }
  } else if (ts.isCatchClause(node)) {
    if (node.variableDeclaration !== undefined) addBindingNames(node.variableDeclaration.name, names)
  } else if (ts.isClassLike(node)) {
    node.typeParameters?.forEach(parameter => names.add(parameter.name.text))
    if (ts.isClassExpression(node) && node.name !== undefined) names.add(node.name.text)
  } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
    node.typeParameters?.forEach(parameter => names.add(parameter.name.text))
  }

  return names
}

/**
 * The first identifier of a name that is read through members: `A` in `A`, `A.b`, `A.b()`, `A.B<C>`.
 *
 * @param node - An identifier, a qualified name, a property access or a call.
 * @returns The identifier at the left end, or undefined for any other shape.
 */
const rootOf = (node: ts.Node): ts.Identifier | undefined => {
  if (ts.isIdentifier(node)) return node
  if (ts.isQualifiedName(node)) return rootOf(node.left)
  if (ts.isCallExpression(node) || ts.isPropertyAccessExpression(node)) return rootOf(node.expression)

  return undefined
}

/**
 * Whether an identifier only names something, and does not read a binding: a property written after a
 * dot, a member or a key in a declaration, a label, a name that a declaration introduces.
 *
 * @param id - The identifier.
 * @param parent - Its parent.
 * @returns True when it is not a reference.
 */
const isNotReference = (id: ts.Identifier, parent: ts.Node): boolean => {
  const named = parent as { name?: ts.Node, propertyName?: ts.Node, label?: ts.Node, tagName?: ts.Node }

  return named.name === id || named.propertyName === id || named.label === id || named.tagName === id ||
    (ts.isQualifiedName(parent) && parent.right === id)
}

/**
 * Whether an identifier is the root of a JSX tag name: `Box` in `<Box />`, `UI` in `<UI.Button />`.
 * A tag cannot hold an object, so what a removed import named there is left as it is.
 *
 * @param id - The identifier.
 * @param chain - The nodes from the file down to the identifier's parent.
 * @returns True when the identifier starts a tag name.
 */
const isJsxTag = (id: ts.Identifier, chain: Chain): boolean => {
  let current: ts.Node = id
  let index = chain.length - 1

  while (index > 0 && ts.isPropertyAccessExpression(chain[index]) && (chain[index] as ts.PropertyAccessExpression).expression === current) {
    current = chain[index]
    index--
  }

  const owner = chain[index] as { tagName?: ts.Node }

  return (ts.isJsxOpeningElement(owner as ts.Node) || ts.isJsxSelfClosingElement(owner as ts.Node) || ts.isJsxClosingElement(owner as ts.Node)) && owner.tagName === current
}

/**
 * Tells whether a string is a name that `export const name` can declare.
 *
 * @param name - The name.
 * @returns True for an identifier that is not a reserved word.
 */
const isExportable = (name: string): boolean => parseSource(`export const ${name} = 0`, 'name.ts') !== undefined

/**
 * What stands in for the exports of a removed module, so a file that imports them still finds them.
 *
 * @param exported - The names that were exported.
 * @returns The statements, as one piece of text.
 */
const stubExports = (exported: string[]): string => {
  const values = exported.filter(name => name !== 'default' && isExportable(name))
  const statements = values.length === 0 ? [] : [`export const ${values.map(name => `${name} = ${STUB}`).join(', ')}`]

  return (exported.includes('default') ? [...statements, `export default ${STUB}`] : statements).join('; ')
}

/**
 * The edit for an export declaration that exports a removed module, or a name that one brought in.
 *
 * - `export { A, B as C } from 'x'` becomes `export const A = {}, C = {}`; `export * from 'x'` goes.
 * - `export { A, local }` where `A` was imported from a removed module becomes `export { local }; export const A = {}`.
 *
 * @param file - The parsed file.
 * @param source - The file's text.
 * @param node - The export declaration.
 * @param names - The names that the removed imports bound.
 * @param isRemoved - Tells whether a module, given by its specifier, is one to remove.
 * @returns The edit, or undefined when the declaration exports nothing that was removed.
 */
const exportEdit = (file: ts.SourceFile, source: string, node: ts.ExportDeclaration, names: Set<string>, isRemoved: (specifier: string) => boolean): Edit | undefined => {
  const clause = node.exportClause
  const start = node.getStart(file)

  if (node.isTypeOnly) return undefined

  if (node.moduleSpecifier !== undefined) {
    if (!isRemoved((node.moduleSpecifier as ts.StringLiteral).text)) return undefined

    const exported = clause === undefined
      ? []
      : ts.isNamespaceExport(clause) ? [clause.name.text] : clause.elements.filter(element => !element.isTypeOnly).map(element => element.name.text)

    return { start, end: afterSemicolon(source, (node.attributes ?? node.moduleSpecifier).end), text: stubExports(exported) }
  }

  // Without a module, the clause is a list of names: `export * as ns` needs a module.
  const specifiers = (clause as ts.NamedExports).elements
  const removed = specifiers.filter(element => !element.isTypeOnly && names.has((element.propertyName ?? element.name).text))

  if (removed.length === 0) return undefined

  const kept = specifiers.filter(element => !removed.includes(element))
  const statements = [
    kept.length === 0 ? '' : `export { ${kept.map(element => element.getText(file)).join(', ')} }`,
    stubExports(removed.map(element => element.name.text))
  ].filter(statement => statement !== '')

  return { start, end: afterSemicolon(source, (clause as ts.NamedExports).end), text: statements.join('; ') }
}

/**
 * The edits that rewrite what a file does with the names its removed imports bound, reading each name
 * as the binding it refers to: a type, a call, a member access, a comparison, a plain value, a decorator,
 * an export. A name that is only written (after a dot, as a key, a member, a label) is not read, and
 * one that a scope declares again is another binding.
 *
 * @param file - The parsed file.
 * @param source - The file's text.
 * @param names - The names that the removed imports bound.
 * @param isRemoved - Tells whether a module, given by its specifier, is one to remove.
 * @returns The edits.
 */
const rewriteUses = (file: ts.SourceFile, source: string, names: Set<string>, isRemoved: (specifier: string) => boolean): Edit[] => {
  const edits: Edit[] = []
  const chain: Chain = []
  const scopes = new WeakMap<ts.Node, Set<string>>()

  const declared = (node: ts.Node): Set<string> => {
    const known = scopes.get(node)
    if (known !== undefined) return known

    const found = declaredBy(node)
    scopes.set(node, found)

    return found
  }

  // The file itself is not a scope: what it declares is what the removed import was.
  const isShadowed = (name: string): boolean => chain.some((node, index) => index > 0 && declared(node).has(name))

  const isRemovedName = (node: ts.Node): boolean => {
    const root = rootOf(node)

    return root !== undefined && names.has(root.text) && !isShadowed(root.text)
  }

  const stub = (node: ts.Node, index: number = chain.length): Edit =>
    stubEdit(file, [...chain.slice(0, index), node], index, { chain: 'where-needed', arrowBody: STUB })

  const referenceEdit = (id: ts.Identifier): Edit | undefined => {
    const parent = chain[chain.length - 1]
    const grandParent = chain[chain.length - 2]

    if (isNotReference(id, parent) || isShadowed(id.text) || isJsxTag(id, chain)) return undefined

    // `new Http(...)`
    if (ts.isNewExpression(parent) && parent.expression === id && parent.typeArguments === undefined && parent.arguments !== undefined) {
      return stub(parent, chain.length - 1)
    }

    // `Http(...)`
    if (ts.isCallExpression(parent) && parent.expression === id && parent.typeArguments === undefined && parent.questionDotToken === undefined) {
      return stub(parent, chain.length - 1)
    }

    if (ts.isPropertyAccessExpression(parent) && parent.expression === id && parent.questionDotToken === undefined) {
      // `Http.get(...)`
      if (ts.isCallExpression(grandParent) && grandParent.expression === parent && grandParent.typeArguments === undefined && grandParent.questionDotToken === undefined) {
        return stub(grandParent, chain.length - 2)
      }

      // `new Http.Client(...)`
      if (ts.isNewExpression(grandParent) && grandParent.expression === parent && grandParent.typeArguments === undefined && grandParent.arguments !== undefined) {
        return stub(grandParent, chain.length - 2)
      }

      // `Http.base`
      return stub(parent, chain.length - 1)
    }

    // `value === Http`
    if (ts.isBinaryExpression(parent) && parent.right === id) {
      const kind = parent.operatorToken.kind
      const equal = kind === ts.SyntaxKind.EqualsEqualsToken || kind === ts.SyntaxKind.EqualsEqualsEqualsToken
      const different = kind === ts.SyntaxKind.ExclamationEqualsToken || kind === ts.SyntaxKind.ExclamationEqualsEqualsToken

      if (equal || different) return { start: parent.operatorToken.getStart(file), end: id.end, text: `${equal ? '===' : '!=='} undefined` }
    }

    return stub(id)
  }

  let inInterface = false

  const heritageEdits = (clause: ts.HeritageClause): boolean => {
    const types = clause.types
    const removed = types.map(type => isRemovedName(type.expression))

    if (!removed.includes(true)) return false

    // `class A extends Base<T>` reads a value, `implements` and `interface extends` only read types.
    const isValue = clause.token === ts.SyntaxKind.ExtendsKeyword && !inInterface

    if (isValue) {
      types.filter((_, index) => removed[index]).forEach(type => edits.push({ start: type.getStart(file), end: type.end, text: STUB }))
    } else if (!removed.includes(false)) {
      let start = clause.getStart(file)
      while (source[start - 1] === ' ') start--
      edits.push({ start, end: clause.end, text: '' })
    } else {
      for (let first = 0; first < types.length; first++) {
        if (!removed[first]) continue

        let last = first
        while (removed[last + 1]) last++

        // A run is cut with the comma after it, or with the comma before it when it ends the list.
        edits.push(last < types.length - 1
          ? { start: types[first].getStart(file), end: types[last + 1].getStart(file), text: '' }
          : { start: types[first - 1].end, end: types[last].end, text: '' })
        first = last
      }
    }

    chain.push(clause)
    types.forEach((type, index) => { if (!removed[index]) visit(type) })
    chain.pop()

    return true
  }

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) return

    if (ts.isExportDeclaration(node)) {
      const edit = exportEdit(file, source, node, names, isRemoved)
      if (edit !== undefined) edits.push(edit)
      return
    }

    if (ts.isDecorator(node) && isRemovedName(node.expression)) {
      let end = node.end
      while (/\s/.test(source.charAt(end))) end++

      edits.push({ start: node.getStart(file), end, text: '' })
      return
    }

    if ((ts.isTypeReferenceNode(node) && isRemovedName(node.typeName)) || (ts.isTypeQueryNode(node) && isRemovedName(node.exprName))) {
      edits.push({ start: node.getStart(file), end: node.end, text: STUB })
      return
    }

    if (ts.isHeritageClause(node) && heritageEdits(node)) return

    if (ts.isShorthandPropertyAssignment(node) && names.has(node.name.text)) {
      if (node.objectAssignmentInitializer === undefined && !isShadowed(node.name.text)) {
        edits.push({ start: node.name.getStart(file), end: node.name.end, text: `${node.name.text}: ${STUB}` })
      }

      return
    }

    if (ts.isIdentifier(node)) {
      const edit = names.has(node.text) ? referenceEdit(node) : undefined
      if (edit !== undefined) edits.push(edit)
      return
    }

    // A heritage clause is a child of its owner, which the tree here does not point back to.
    const outer = inInterface
    inInterface = ts.isInterfaceDeclaration(node)
    chain.push(node)
    ts.forEachChild(node, visit)
    chain.pop()
    inInterface = outer
  }

  visit(file)

  return edits
}

/**
 * Removes the imports of some modules from a source, and what depends on them, so the code is left
 * with nothing that needs the modules and still parses.
 *
 * Every form of import goes: default, named, aliased, namespace, side-effect, and the dynamic
 * `import('x')` with the chain hung on it (`.then(...)`, `.catch(...)`). An `import type` is left
 * alone: it is erased with the types before a bundler sees it. What is left of the imported names is
 * rewritten, and only what really refers to them:
 *
 * - a call, `new`, a member access or a plain use becomes `{}`; a comparison with the name becomes a
 *   comparison with `undefined`;
 * - at the start of a statement, or of an arrow function's body, the chain that hangs on a removed call
 *   goes with it, so what is left parses and does not throw;
 * - a type that names an import becomes `{}`, and is dropped from an `implements` clause or from the
 *   `extends` clause of an interface;
 * - a decorator that comes from a removed module is removed;
 * - a re-export of a removed module, and the export of a name that one brought in, become `export const
 *   name = {}`, so what imports them still finds them; `export * from` goes.
 *
 * A name is read through the syntax tree: a property after a dot, a key, a member, a label are not
 * references, and neither is a name that a parameter, a variable, a function, a class or a catch clause
 * declares again in a scope around the use. A shorthand property `{ name }` is.
 *
 * Text that only names the import (strings, comments, JSX text) is never touched. The result is read
 * back before it is returned: a rewrite that does not parse is not returned at all.
 *
 * @param source - The file's text.
 * @param fileName - The file's name, used to choose between JavaScript, TypeScript and JSX.
 * @param isRemoved - Tells whether a module, given by its specifier, is one to remove.
 * @returns The source without the modules, the source itself when it holds nothing to remove, or
 * undefined when the file, or the rewrite of it, cannot be parsed. A caller must leave such a file alone.
 */
export function removeModuleImports (source: string, fileName: string, isRemoved: (specifier: string) => boolean): string | undefined {
  const file = parseSource(source, fileName)
  if (file === undefined) return undefined

  const { edits, names } = cutImports(file, source, isRemoved)
  const allEdits = [...edits, ...rewriteUses(file, source, names, isRemoved)]

  if (allEdits.length === 0) return source

  const masked = maskNonCode(applyEdits(source, allEdits), fileName)
  if (masked === undefined) return undefined

  return masked.restore(names.size === 0 ? masked.code : masked.code.replace(EMPTY_STATEMENT, ''))
}
