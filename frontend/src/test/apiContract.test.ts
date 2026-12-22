// @vitest-environment node
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import contract from './api-contract.json'

/**
 * Every server call in lib/api, compared with what the server says it takes and answers (api-contract.json, written by
 * the backend's ApiContractTest): the address exists, every field a type reads is really sent, every field a request
 * sends is really read, and the values of an enum are the same on both sides. A renamed field fails here instead of
 * showing `undefined` on a page. Not covered: whether a field can be null (Java does not say).
 */

type Shape = string | Shape[] | { map?: Shape; enum?: string[]; ref?: string }
interface Endpoint { returns: Shape; body?: Shape; query?: string[] }
interface Definition { fields: Record<string, Shape>; required?: string[] }

const endpoints = contract.endpoints as unknown as Record<string, Endpoint>
const types = contract.types as unknown as Record<string, Definition>

const METHOD: Record<string, string> = { apiFetch: 'GET', send: 'GET', postJson: 'POST', putJson: 'PUT', del: 'DELETE' }

const config = ts.parseJsonConfigFileContent(
  ts.readConfigFile('tsconfig.app.json', ts.sys.readFile).config, ts.sys, ts.sys.getCurrentDirectory())
const apiFiles = ts.sys.readDirectory('src/lib/api', ['.ts']).filter((f) => !f.endsWith('.test.ts'))
const program = ts.createProgram([...apiFiles, 'src/vite-env.d.ts'].filter(ts.sys.fileExists), config.options)
const checker = program.getTypeChecker()

/** Each text with the value added: its few known words ('publish' | 'unpublish'), or "{}" for any other. */
function joined(texts: string[], value: ts.Expression, after: string[]): string[] {
  const type = checker.getTypeAtLocation(value)
  const words = (type.isUnion() ? type.types : [type]).map((t) => (t.isStringLiteral() ? t.value : null))
  return texts.flatMap((text) => {
    // A value glued to a segment ("/tests${query}") is a query, not a segment
    const unknown = text.endsWith('/') || text.includes('?') ? '{}' : '?'
    const values = words.every((w) => w !== null) ? words : [unknown]
    return values.flatMap((v) => after.map((rest) => text + v + rest))
  })
}

/** The addresses an expression can hold, a `${value}` as "{}"; both sides of a condition. */
function addresses(node: ts.Expression): string[] {
  if (ts.isStringLiteralLike(node)) return [node.text]
  if (ts.isConditionalExpression(node)) return [...addresses(node.whenTrue), ...addresses(node.whenFalse)]
  if (ts.isParenthesizedExpression(node)) return addresses(node.expression)
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    return joined(addresses(node.left), node.right, [''])
  }
  if (ts.isTemplateExpression(node)) {
    return node.templateSpans.reduce((texts, span) => joined(texts, span.expression, [span.literal.text]), [node.head.text])
  }
  if (ts.isIdentifier(node)) {
    const declaration = checker.getSymbolAtLocation(node)?.valueDeclaration
    if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) return addresses(declaration.initializer)
  }
  return []
}

function endpointOf(method: string, address: string): string | undefined {
  const asked = `/api${address.split('?')[0]}`.split('/')
  const fits = Object.keys(endpoints).filter((key) => {
    const [m, pattern] = key.split(' ')
    const segments = pattern.split('/')
    return m === method && segments.length === asked.length
      && segments.every((s, i) => s === asked[i] || (s.includes('{') && asked[i] !== ''))
  })
  // As Spring picks: the address with the fewest variables
  return fits.sort((a, b) => a.split('{').length - b.split('{').length)[0]
}

const isNothing = (t: ts.Type) => (t.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void)) !== 0
const isAny = (t: ts.Type) => (t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Never)) !== 0

/** How the TypeScript type disagrees with the server's, as readable lines. `sending`: a request, else an answer. */
function differences(type: ts.Type, shape: Shape, at: string, sending: boolean, seen = new Set<string>()): string[] {
  if (isAny(type) || shape === 'any') return []
  const parts = (type.isUnion() ? type.types : [type]).filter((t) => !isNothing(t))
  if (parts.length === 0) return []
  const all = (flag: ts.TypeFlags) => parts.every((t) => (t.flags & flag) !== 0)
  const said = () => `${at}: ${checker.typeToString(type)} here, ${JSON.stringify(shape)} on the server`

  if (shape === 'none') return [said()]
  if (shape === 'number') return all(ts.TypeFlags.NumberLike) ? [] : [said()]
  if (shape === 'boolean') return all(ts.TypeFlags.BooleanLike) ? [] : [said()]
  if (shape === 'string') return all(ts.TypeFlags.StringLike) ? [] : [said()]
  if (typeof shape === 'string') return [said()]
  if (Array.isArray(shape)) {
    return parts.flatMap((t) => {
      const item = checker.getIndexTypeOfType(t, ts.IndexKind.Number)
      return item && !(t.flags & ts.TypeFlags.StringLike) ? differences(item, shape[0], `${at}[]`, sending, seen) : [said()]
    })
  }
  if (shape.enum) {
    if (!all(ts.TypeFlags.StringLike)) return [said()]
    if (!parts.every((t) => t.isStringLiteral())) return [] // a plain string
    const here = parts.map((t) => (t as ts.StringLiteralType).value)
    const unknown = sending ? here.filter((v) => !shape.enum!.includes(v)) : shape.enum.filter((v) => !here.includes(v))
    return unknown.length ? [`${at}: ${unknown.join(', ')} ${sending ? 'is not known to the server' : 'is missing from the type'}`] : []
  }
  if (shape.map) {
    return parts.flatMap((t) => {
      if (!(t.flags & ts.TypeFlags.Object)) return [said()]
      const values = [checker.getIndexTypeOfType(t, ts.IndexKind.String), checker.getIndexTypeOfType(t, ts.IndexKind.Number),
        ...t.getProperties().map((p) => checker.getTypeOfSymbol(p))].filter((v) => v !== undefined)
      return values.flatMap((v) => differences(v, shape.map!, `${at}{}`, sending, seen))
    })
  }
  const name = shape.ref!
  const definition = types[name]
  return parts.flatMap((t) => {
    if (!(t.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection)) || checker.isArrayType(t)) return [said()]
    const key = `${checker.typeToString(t)}|${name}`
    if (seen.has(key)) return []
    seen.add(key)
    const found: string[] = []
    const properties = checker.getPropertiesOfType(t)
    for (const property of properties) {
      const field = definition.fields[property.name]
      if (field === undefined) {
        found.push(`${at}.${property.name}: ${name} has no such field`)
      } else {
        found.push(...differences(checker.getTypeOfSymbol(property), field, `${at}.${property.name}`, sending, seen))
      }
    }
    if (sending) {
      for (const field of definition.required ?? []) {
        const sent = properties.find((p) => p.name === field)
        if (!sent) found.push(`${at}.${field}: ${name} needs it, it is not sent`)
      }
    }
    return found
  })
}

/** The type the code gives to what `call` answers: of `.json()` on it, by cast, declaration or the function's own type. */
function readAs(call: ts.CallExpression, fn: ts.FunctionDeclaration): { type: ts.Type; node: ts.Node }[] {
  const found: { type: ts.Type; node: ts.Node }[] = []
  const comesFrom = (node: ts.Expression): boolean => {
    let e = node
    while (ts.isParenthesizedExpression(e) || ts.isAwaitExpression(e)) e = e.expression
    if (e === call) return true
    if (!ts.isIdentifier(e)) return false
    const declaration = checker.getSymbolAtLocation(e)?.valueDeclaration
    return !!declaration && ts.isVariableDeclaration(declaration) && !!declaration.initializer && comesFrom(declaration.initializer)
  }
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'json' && comesFrom(node.expression.expression)) {
      let top: ts.Node = node
      while (ts.isAwaitExpression(top.parent) || ts.isParenthesizedExpression(top.parent) || ts.isConditionalExpression(top.parent)) top = top.parent
      if (ts.isAsExpression(top.parent)) {
        found.push({ type: checker.getTypeAtLocation(top.parent.type), node })
      } else if (ts.isVariableDeclaration(top.parent) && top.parent.type) {
        found.push({ type: checker.getTypeAtLocation(top.parent.type), node })
      } else if (ts.isReturnStatement(top.parent)) {
        const answered = checker.getReturnTypeOfSignature(checker.getSignatureFromDeclaration(fn)!)
        found.push({ type: checker.getAwaitedType(answered) ?? answered, node })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(fn)
  return found
}

function check() {
  const problems: string[] = []
  let calls = 0
  let answers = 0
  let bodies = 0
  for (const file of apiFiles) {
    const source = program.getSourceFile(file)!
    source.forEachChild((fn) => {
      if (!ts.isFunctionDeclaration(fn) || !fn.name || fn.name.text in METHOD) return
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text in METHOD) {
          const helper = node.expression.text
          const options = helper === 'apiFetch' || helper === 'send' ? node.arguments[1] : undefined
          const given = options && ts.isObjectLiteralExpression(options)
            ? options.properties.find((p) => p.name?.getText() === 'method') : undefined
          const method = given && ts.isPropertyAssignment(given) && ts.isStringLiteralLike(given.initializer)
            ? given.initializer.text : METHOD[helper]
          const where = `${file.split('/').pop()} ${fn.name!.text}`
          const possible = addresses(node.arguments[0])
          if (possible.length === 0) problems.push(`${where}: the address cannot be read from the code`)
          for (const address of possible) {
            calls++
            const key = endpointOf(method, address)
            if (!key) {
              problems.push(`${where}: no such endpoint, ${method} /api${address}`)
              continue
            }
            const endpoint = endpoints[key]
            for (const [, name] of address.matchAll(/[?&](\w+)=/g)) {
              if (!endpoint.query?.includes(name)) problems.push(`${where}: ${key} reads no "${name}" from the query`)
            }
            for (const { type } of readAs(node, fn)) {
              answers++
              problems.push(...differences(type, endpoint.returns, `${where} ← ${key}`, false))
            }
            if ((helper === 'postJson' || helper === 'putJson') && endpoint.body) {
              bodies++
              problems.push(...differences(checker.getTypeAtLocation(node.arguments[1]), endpoint.body, `${where} → ${key}`, true))
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(fn)
    })
  }
  return { problems: [...new Set(problems)], calls, answers, bodies }
}

describe('the server calls and the server', () => {
  it('agree on every address, field and enum value', () => {
    const { problems, calls, answers, bodies } = check()

    expect(problems).toEqual([])
    // The check really reads the code: fewer means the calls are written in a way it no longer follows
    expect(calls).toBeGreaterThan(330)
    expect(answers).toBeGreaterThan(220)
    expect(bodies).toBeGreaterThan(110)
  }, 60_000)
})
