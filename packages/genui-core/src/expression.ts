/**
 * 零 `eval` / 零 `new Function` 的安全声明式表达式求值引擎，
 * 供 `GenUiCard` 在客户端 0ms 实时联动计算衍生指标、图表数据与条件显隐。
 */

import { GEN_UI_MAX_COMPUTED, GEN_UI_MAX_EXPR_CHARS } from './expression-limits.js'

const messages = {
  DIVISION_BY_ZERO: '除数或取模的基数为零',
  MISSING_FIELD: '表达式引用了不存在的字段',
  INVALID_NUMBER: '计算需要有效的有限数值',
  INVALID_EXPRESSION: '表达式语法或结果无效',
  UNKNOWN_FUNCTION: '函数未注册',
  COMPUTED_CYCLE: '派生字段存在循环依赖',
  EXPRESSION_LIMIT: '表达式长度、数量或复杂度超限',
}
export interface GenUiExpressionDiagnostic {
  code: keyof typeof messages
  path: string
  message: string
  hint?: string
}

class EvaluationError extends Error {
  constructor(readonly code: keyof typeof messages) { super(messages[code]) }
}

function diagnostic(path: string, error: unknown): GenUiExpressionDiagnostic {
  const code = error instanceof EvaluationError ? error.code : 'INVALID_EXPRESSION'
  return { path, code, message: messages[code] }
}

const MAX_TOKENS = 512
const MAX_DEPTH = 24
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

type Token =
  | { kind: 'num'; value: number }
  | { kind: 'str'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'punct'; value: string }

function tokenize(expr: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  const n = expr.length
  while (i < n) {
    if (tokens.length >= MAX_TOKENS) {
      throw new EvaluationError('EXPRESSION_LIMIT')
    }
    const ch = expr[i]!
    if (/\s/.test(ch)) {
      i += 1
      continue
    }
    if (ch >= '0' && ch <= '9') {
      let j = i
      let hasDot = false
      while (j < n) {
        const c = expr[j]!
        if (c >= '0' && c <= '9') {
          j += 1
        } else if (c === '.' && !hasDot && j + 1 < n && expr[j + 1]! >= '0' && expr[j + 1]! <= '9') {
          hasDot = true
          j += 1
        } else {
          break
        }
      }
      tokens.push({ kind: 'num', value: Number(expr.slice(i, j)) })
      i = j
      continue
    }
    if (ch === '"' || ch === "'") {
      const quote = ch
      let out = ''
      i += 1
      let closed = false
      while (i < n) {
        const c = expr[i]!
        if (c === '\\' && i + 1 < n) {
          const esc = expr[i + 1]!
          out += esc === 'n' ? '\n' : esc === 'r' ? '\r' : esc === 't' ? '\t' : esc
          i += 2
          continue
        }
        if (c === quote) {
          i += 1
          closed = true
          break
        }
        out += c
        i += 1
      }
      if (!closed) throw new Error('Unterminated string literal')
      tokens.push({ kind: 'str', value: out })
      continue
    }
    const two = expr.slice(i, i + 2)
    if (two === '<=' || two === '>=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
      tokens.push({ kind: 'op', value: two })
      i += 2
      continue
    }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '%' || ch === '<' || ch === '>' || ch === '!') {
      tokens.push({ kind: 'op', value: ch })
      i += 1
      continue
    }
    if (ch === '(' || ch === ')' || ch === '[' || ch === ']' || ch === ',' || ch === '.' || ch === '?' || ch === ':') {
      tokens.push({ kind: 'punct', value: ch })
      i += 1
      continue
    }
    if ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_' || ch === '$') {
      let j = i + 1
      while (j < n) {
        const c = expr[j]!
        if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c === '_' || c === '$') {
          j += 1
        } else {
          break
        }
      }
      tokens.push({ kind: 'ident', value: expr.slice(i, j) })
      i = j
      continue
    }
    throw new Error(`Unexpected character: ${ch}`)
  }
  return tokens
}

function toNum(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : 0
  }
  return 0
}

function flattenNumericArgs(args: unknown[]): number[] {
  const out: number[] = []
  for (const arg of args) {
    if (Array.isArray(arg)) {
      for (const item of arg) {
        const n = typeof item === 'number' ? item : Number(item)
        if (Number.isFinite(n)) out.push(n)
      }
    } else {
      const n = typeof arg === 'number' ? arg : Number(arg)
      if (Number.isFinite(n)) out.push(n)
    }
  }
  return out
}

function looseEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true
  if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '') {
    const bn = Number(b)
    return Number.isFinite(bn) && a === bn
  }
  if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '') {
    const an = Number(a)
    return Number.isFinite(an) && an === b
  }
  return false
}

const BUILTINS: Record<string, (args: unknown[]) => unknown> = {
  has(args) {
    const [collection, item] = args
    if (Array.isArray(collection)) {
      return collection.includes(item) || collection.some((el) => looseEqual(el, item))
    }
    if (typeof collection === 'string') {
      return collection.includes(String(item ?? ''))
    }
    return false
  },
  includes(args) {
    return BUILTINS.has!(args)
  },
  count(args) {
    const target = args[0]
    if (Array.isArray(target) || typeof target === 'string') return target.length
    return 0
  },
  len(args) {
    return BUILTINS.count!(args)
  },
  sum(args) {
    return flattenNumericArgs(args).reduce((acc, n) => acc + n, 0)
  },
  min(args) {
    const nums = flattenNumericArgs(args)
    return nums.length > 0 ? Math.min(...nums) : 0
  },
  max(args) {
    const nums = flattenNumericArgs(args)
    return nums.length > 0 ? Math.max(...nums) : 0
  },
  clamp(args) {
    const v = toNum(args[0])
    const lo = toNum(args[1])
    const hi = toNum(args[2])
    return Math.min(hi, Math.max(lo, v))
  },
  round(args) {
    const v = toNum(args[0])
    const digits = Math.max(0, Math.min(6, Math.trunc(toNum(args[1] ?? 0))))
    const factor = 10 ** digits
    return Math.round(v * factor) / factor
  },
  floor(args) {
    return Math.floor(toNum(args[0]))
  },
  ceil(args) {
    return Math.ceil(toNum(args[0]))
  },
  abs(args) {
    return Math.abs(toNum(args[0]))
  },
  if(args) {
    return args[0] ? args[1] : args[2]
  },
  number(args) {
    return toNum(args[0])
  },
  str(args) {
    const v = args[0]
    if (v === null || v === undefined) return ''
    if (Array.isArray(v)) return v.join('、')
    return String(v)
  },
}

class ExprParser {
  private pos = 0

  constructor(
    private readonly tokens: Token[],
    private readonly scope: Record<string, unknown>,
    private strict = false,
  ) {}

  private numeric(value: unknown) {
    if (this.strict && !(typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value)) ||
      (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))))) {
      throw new EvaluationError('INVALID_NUMBER')
    }
    return toNum(value)
  }

  // Parse all branches for syntax, but report runtime errors only on the selected one.
  private branch(enabled: boolean, read: () => unknown) {
    const strict = this.strict
    this.strict = strict && enabled
    try { return read() } finally { this.strict = strict }
  }

  private peek(): Token | undefined {
    return this.tokens[this.pos]
  }

  private consume(): Token {
    return this.tokens[this.pos++]!
  }

  private matchOp(op: string): boolean {
    const t = this.peek()
    if (t && t.kind === 'op' && t.value === op) {
      this.pos += 1
      return true
    }
    return false
  }

  private matchPunct(p: string): boolean {
    const t = this.peek()
    if (t && t.kind === 'punct' && t.value === p) {
      this.pos += 1
      return true
    }
    return false
  }

  parse(depth = 0): unknown {
    if (depth > MAX_DEPTH) throw new EvaluationError('EXPRESSION_LIMIT')
    const val = this.parseTernary(depth)
    if (depth === 0 && this.pos < this.tokens.length) {
      throw new Error('Unexpected trailing tokens')
    }
    return val
  }

  private parseTernary(depth: number): unknown {
    if (depth > MAX_DEPTH) throw new EvaluationError('EXPRESSION_LIMIT')
    const cond = this.parseOr(depth)
    if (!this.matchPunct('?')) return cond
    const truthy = this.branch(Boolean(cond), () => this.parseTernary(depth + 1))
    if (!this.matchPunct(':')) throw new Error('Expected : in ternary')
    const falsy = this.branch(!cond, () => this.parseTernary(depth + 1))
    return cond ? truthy : falsy
  }

  private parseOr(depth: number): unknown {
    let left = this.parseAnd(depth)
    while (this.matchOp('||')) {
      const right = this.branch(!left, () => this.parseAnd(depth))
      left = Boolean(left) || Boolean(right)
    }
    return left
  }

  private parseAnd(depth: number): unknown {
    let left = this.parseEquality(depth)
    while (this.matchOp('&&')) {
      const right = this.branch(Boolean(left), () => this.parseEquality(depth))
      left = Boolean(left) && Boolean(right)
    }
    return left
  }

  private parseEquality(depth: number): unknown {
    let left = this.parseRelational(depth)
    while (true) {
      if (this.matchOp('==')) {
        const right = this.parseRelational(depth)
        left = looseEqual(left, right)
      } else if (this.matchOp('!=')) {
        const right = this.parseRelational(depth)
        left = !looseEqual(left, right)
      } else {
        break
      }
    }
    return left
  }

  private parseRelational(depth: number): unknown {
    let left = this.parseAdditive(depth)
    while (true) {
      if (this.matchOp('<')) left = this.numeric(left) < this.numeric(this.parseAdditive(depth))
      else if (this.matchOp('<=')) left = this.numeric(left) <= this.numeric(this.parseAdditive(depth))
      else if (this.matchOp('>')) left = this.numeric(left) > this.numeric(this.parseAdditive(depth))
      else if (this.matchOp('>=')) left = this.numeric(left) >= this.numeric(this.parseAdditive(depth))
      else break
    }
    return left
  }

  private parseAdditive(depth: number): unknown {
    let left = this.parseMultiplicative(depth)
    while (true) {
      if (this.matchOp('+')) {
        const right = this.parseMultiplicative(depth)
        if (typeof left === 'string' || typeof right === 'string') {
          left = `${left ?? ''}${right ?? ''}`
        } else {
          left = this.numeric(left) + this.numeric(right)
        }
      } else if (this.matchOp('-')) {
        left = this.numeric(left) - this.numeric(this.parseMultiplicative(depth))
      } else {
        break
      }
    }
    return left
  }

  private parseMultiplicative(depth: number): unknown {
    let left = this.parseUnary(depth)
    while (true) {
      if (this.matchOp('*')) {
        left = this.numeric(left) * this.numeric(this.parseUnary(depth))
      } else if (this.matchOp('/')) {
        const denom = this.numeric(this.parseUnary(depth))
        if (this.strict && denom === 0) throw new EvaluationError('DIVISION_BY_ZERO')
        left = denom === 0 ? 0 : this.numeric(left) / denom
      } else if (this.matchOp('%')) {
        const denom = this.numeric(this.parseUnary(depth))
        if (this.strict && denom === 0) throw new EvaluationError('DIVISION_BY_ZERO')
        left = denom === 0 ? 0 : this.numeric(left) % denom
      } else {
        break
      }
    }
    return left
  }

  private parseUnary(depth: number): unknown {
    if (depth > MAX_DEPTH) throw new EvaluationError('EXPRESSION_LIMIT')
    if (this.matchOp('!')) return !this.parseUnary(depth + 1)
    if (this.matchOp('-')) return -this.numeric(this.parseUnary(depth + 1))
    if (this.matchOp('+')) return this.numeric(this.parseUnary(depth + 1))
    return this.parsePrimary(depth)
  }

  private parsePrimary(depth: number): unknown {
    if (depth > MAX_DEPTH) throw new EvaluationError('EXPRESSION_LIMIT')
    const tok = this.peek()
    if (!tok) throw new Error('Unexpected end of expression')

    if (tok.kind === 'num' || tok.kind === 'str') {
      this.consume()
      return tok.value
    }

    if (this.matchPunct('[')) {
      const items: unknown[] = []
      if (!this.matchPunct(']')) {
        do {
          items.push(this.parseTernary(depth + 1))
        } while (this.matchPunct(','))
        if (!this.matchPunct(']')) throw new Error('Missing closing bracket')
      }
      return items
    }

    if (this.matchPunct('(')) {
      const inner = this.parseTernary(depth + 1)
      if (!this.matchPunct(')')) throw new Error('Missing closing parenthesis')
      return inner
    }

    if (tok.kind === 'ident') {
      this.consume()
      const name = tok.value
      if (name === 'true') return true
      if (name === 'false') return false
      if (name === 'null') return null

      // Function call
      if (this.matchPunct('(')) {
        const args: unknown[] = []
        if (!this.matchPunct(')')) {
          do {
            const enabled = name !== 'if' || args.length === 0 || (args.length === 1 ? Boolean(args[0]) : !args[0])
            args.push(this.branch(enabled, () => this.parseTernary(depth + 1)))
          } while (this.matchPunct(','))
          if (!this.matchPunct(')')) throw new Error('Missing closing parenthesis in call')
        }
        const fn = Object.prototype.hasOwnProperty.call(BUILTINS, name) ? BUILTINS[name] : undefined
        if (this.strict) {
          if (!fn) throw new EvaluationError('UNKNOWN_FUNCTION')
          if (['sum', 'min', 'max'].includes(name)) {
            for (const value of args.flat()) this.numeric(value)
          } else if (['clamp', 'round', 'floor', 'ceil', 'abs', 'number'].includes(name)) {
            if (!args.length || (name === 'clamp' && args.length < 3)) throw new EvaluationError('INVALID_NUMBER')
            for (const value of args) this.numeric(value)
          }
        }
        const result = fn?.(args)
        if (this.strict && typeof result === 'number') this.numeric(result)
        return result
      }

      if (FORBIDDEN_KEYS.has(name)) return undefined
      let val: unknown = Object.prototype.hasOwnProperty.call(this.scope, name) ? this.scope[name] : undefined
      while (this.matchPunct('.')) {
        const propTok = this.peek()
        if (!propTok || propTok.kind !== 'ident') throw new Error('Expected property name after .')
        this.consume()
        if (FORBIDDEN_KEYS.has(propTok.value)) return undefined
        if (propTok.value === 'length' && (Array.isArray(val) || typeof val === 'string')) {
          val = val.length
        } else if (val && typeof val === 'object' && !Array.isArray(val) && Object.prototype.hasOwnProperty.call(val, propTok.value)) {
          val = (val as Record<string, unknown>)[propTok.value]
        } else {
          val = undefined
        }
      }
      if (this.strict && val === undefined) throw new EvaluationError('MISSING_FIELD')
      return val
    }

    throw new Error(`Unexpected token: ${tok.value}`)
  }
}

/** Syntax-only check for action guards that depend on earlier tool results. */
export function isGenUiExprSyntaxValid(expr: string): boolean {
  if (!expr.trim() || expr.trim().length > GEN_UI_MAX_EXPR_CHARS) return false
  try {
    const tokens = tokenize(expr.trim())
    for (const [i, token] of tokens.entries()) {
      if (token.kind !== 'ident') continue
      const next = tokens[i + 1]
      if (FORBIDDEN_KEYS.has(token.value) ||
          (next?.kind === 'punct' && next.value === '(' && !Object.hasOwn(BUILTINS, token.value))) return false
    }
    new ExprParser(tokens, {}).parse()
    return true
  } catch {
    return false
  }
}

export function evaluateGenUiExpr(expr: string, scope: Record<string, unknown>): unknown {
  const trimmed = expr.trim()
  if (!trimmed) return undefined
  try {
    const tokens = tokenize(trimmed)
    return new ExprParser(tokens, scope).parse(0)
  } catch {
    return undefined
  }
}

export function evaluateGenUiExprDetailed(expr: string, scope: Record<string, unknown>):
  | { ok: true; value: unknown }
  | { ok: false; diagnostic: GenUiExpressionDiagnostic } {
  try {
    if (expr.trim().length > GEN_UI_MAX_EXPR_CHARS) throw new EvaluationError('EXPRESSION_LIMIT')
    const value = new ExprParser(tokenize(expr.trim()), scope, true).parse()
    if (value === undefined) throw new EvaluationError('INVALID_EXPRESSION')
    if (typeof value === 'number' && !Number.isFinite(value)) throw new EvaluationError('INVALID_NUMBER')
    return { ok: true, value }
  } catch (error) {
    return { ok: false, diagnostic: diagnostic('$', error) }
  }
}

function extractComputedDeps(
  tokens: Token[],
  computedKeys: Set<string>,
  selfKey: string,
): string[] {
  const deps: string[] = []
  const seen = new Set<string>()
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i]!
    if (tok.kind !== 'ident') continue
    const name = tok.value
    if (name === selfKey || name === 'true' || name === 'false' || name === 'null') continue
    const prev = i > 0 ? tokens[i - 1] : undefined
    const next = i + 1 < tokens.length ? tokens[i + 1] : undefined
    if (prev?.kind === 'punct' && prev.value === '.') continue
    if (next?.kind === 'punct' && next.value === '(') continue
    if (computedKeys.has(name) && !seen.has(name)) {
      seen.add(name)
      deps.push(name)
    }
  }
  return deps
}

export function evaluateGenUiComputed(
  computed: Record<string, string> | undefined,
  state: Record<string, unknown>,
): Record<string, unknown> {
  return compute(computed, state)
}

export function evaluateGenUiComputedDetailed(
  computed: Record<string, string> | undefined, state: Record<string, unknown>,
) {
  const diagnostics: GenUiExpressionDiagnostic[] = []
  const scope = compute(computed, state, diagnostics)
  return { scope, diagnostics }
}

function compute(
  computed: Record<string, string> | undefined, state: Record<string, unknown>,
  issues?: GenUiExpressionDiagnostic[],
) {
  if (!computed) return state
  const scope: Record<string, unknown> = { ...state }
  const all = Object.entries(computed)
  if (issues && all.length > GEN_UI_MAX_COMPUTED) {
    issues.push(diagnostic('computed', new EvaluationError('EXPRESSION_LIMIT')))
  }
  const entries = all.slice(0, GEN_UI_MAX_COMPUTED)
    .filter(([key, expr]) => Boolean(key && !FORBIDDEN_KEYS.has(key) && typeof expr === 'string' && expr.trim()))
  if (entries.length === 0) return scope

  const computedKeys = new Set(entries.map(([key]) => key))
  const tokenMap = new Map<string, Token[]>()
  const depsMap = new Map<string, string[]>()

  for (const [key, expr] of entries) {
    try {
      if (issues && expr.trim().length > GEN_UI_MAX_EXPR_CHARS) throw new EvaluationError('EXPRESSION_LIMIT')
      const tokens = tokenize(expr.trim())
      tokenMap.set(key, tokens)
      depsMap.set(key, extractComputedDeps(tokens, computedKeys, !issues || Object.hasOwn(state, key) ? key : ''))
    } catch (error) {
      if (issues) {
        delete scope[key]
        issues.push(diagnostic('computed.' + key, error))
      }
    }
  }

  const visitState = new Map<string, 0 | 1 | 2>()
  const cycleKeys = new Set<string>()
  const ordered: string[] = []

  const visit = (key: string): void => {
    const st = visitState.get(key) ?? 0
    if (st === 2) return
    if (st === 1) {
      cycleKeys.add(key)
      return
    }
    visitState.set(key, 1)
    for (const dep of depsMap.get(key) ?? []) {
      const depState = visitState.get(dep) ?? 0
      if (depState === 1) {
        cycleKeys.add(dep)
        cycleKeys.add(key)
        continue
      }
      visit(dep)
      if (cycleKeys.has(dep)) cycleKeys.add(key)
    }
    visitState.set(key, 2)
    ordered.push(key)
  }

  for (const [key] of entries) {
    if (tokenMap.has(key)) visit(key)
  }

  if (issues) {
    // The legacy traversal also blocks every dependent of a cycle. In strict
    // mode only reject keys reachable from themselves. A short-circuiting
    // expression may never read its cyclic dependency. At most 32 keys.
    for (const key of cycleKeys) {
      const reachable = new Set(depsMap.get(key))
      for (const dep of reachable) {
        if (reachable.has(key)) break
        for (const next of depsMap.get(dep) ?? []) reachable.add(next)
      }
      if (!reachable.has(key)) {
        cycleKeys.delete(key)
        continue
      }
      delete scope[key]
      issues.push(diagnostic('computed.' + key, new EvaluationError('COMPUTED_CYCLE')))
    }
  }
  for (const key of ordered) {
    if (cycleKeys.has(key)) continue
    const tokens = tokenMap.get(key)
    if (!tokens) continue
    try {
      const val = new ExprParser(tokens, scope, Boolean(issues)).parse(0)
      if (typeof val === 'number') {
        if (Number.isFinite(val)) scope[key] = val
        else if (issues) throw new EvaluationError('INVALID_NUMBER')
      } else if (
        typeof val === 'string' ||
        typeof val === 'boolean' ||
        val === null ||
        Array.isArray(val)
      ) {
        scope[key] = val
      } else if (issues) throw new EvaluationError('INVALID_EXPRESSION')
    } catch (error) {
      if (issues) {
        delete scope[key]
        issues.push(diagnostic('computed.' + key, error))
      }
    }
  }
  return scope
}

function formatExprResult(val: unknown): string {
  if (val === null || val === undefined) return ''
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '0'
    return Number.isInteger(val) ? String(val) : val.toFixed(2).replace(/\.?0+$/, '')
  }
  if (typeof val === 'boolean') return val ? 'true' : 'false'
  if (Array.isArray(val)) return val.join('、')
  return String(val)
}

export function interpolateGenUiString(template: string, scope: Record<string, unknown>): string {
  if (!template.includes('{{')) return template
  return template.replace(/\{\{([^{}]+)\}\}/g, (_match, expr: string) => {
    const val = evaluateGenUiExpr(expr, scope)
    return formatExprResult(val)
  })
}

const PURE_MUSTACHE_RE = /^\{\{([^{}]+)\}\}$/

export function resolveGenUiValue(raw: unknown, scope: Record<string, unknown>): unknown {
  if (typeof raw !== 'string' || !raw.includes('{{')) return raw
  const trimmed = raw.trim()
  const pure = PURE_MUSTACHE_RE.exec(trimmed)
  if (pure && pure[1]) {
    return evaluateGenUiExpr(pure[1], scope)
  }
  return interpolateGenUiString(raw, scope)
}

export function evaluateGenUiCondition(expr: unknown, scope: Record<string, unknown>): boolean {
  if (typeof expr !== 'string') return true
  const trimmed = expr.trim()
  if (!trimmed) return true
  const pure = PURE_MUSTACHE_RE.exec(trimmed)
  const rawExpr = pure && pure[1] ? pure[1] : trimmed
  return Boolean(evaluateGenUiExpr(rawExpr, scope))
}
