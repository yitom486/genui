import { evaluateGenUiComputedDetailed, evaluateGenUiExprDetailed, resolveGenUiValue } from './expression.js'
import { resolveGenUiMetric } from './metric.js'
import { validateBuiltin } from './validate-builtin.js'
import { collectInitialGenUiState } from './initial-state.js'
import {
  buildGenUiInlinePrompt, buildGenUiToolDescription, buildGenUiPrompt, type GenUiPromptOptions, FORBIDDEN_GEN_UI_KEYS,
  GEN_UI_BUILTIN_TYPES, GEN_UI_MAX_ID_CHARS, isPlainGenUiObject,
  type GenUiCatalogComponentMeta, type GenUiDiagnostic, type GenUiSpec,
} from './gen-ui.js'

interface FieldTypes {
  string: string
  number: number
  boolean: boolean
  array: unknown[]
  object: Record<string, unknown>
}

export interface GenUiField {
  type: keyof FieldTypes
  optional?: boolean
}

export interface GenUiComponentDefinition {
  description: string
  props: Record<string, GenUiField>
}

export type GenUiDefinitions = Record<string, GenUiComponentDefinition>

type GenUiFields<T extends Record<string, GenUiField>> = {
  [K in keyof T as T[K]['optional'] extends true ? never : K]: FieldTypes[T[K]['type']]
} & {
  [K in keyof T as T[K]['optional'] extends true ? K : never]?: FieldTypes[T[K]['type']]
}

export type GenUiPropsOf<T extends GenUiComponentDefinition> = GenUiFields<T['props']>

export interface GenUiLibrary<D extends GenUiDefinitions> {
  readonly definitions: D
  readonly inlinePrompt: string
  readonly toolDescription: string
  accepts<K extends keyof D & string>(name: K, props: Record<string, unknown>): props is GenUiPropsOf<D[K]>
  resolveProps<K extends keyof D & string>(
    name: K, props: Record<string, unknown>, resolvedState: Record<string, unknown>,
  ): GenUiPropsOf<D[K]> | undefined
  validate(spec: GenUiSpec, resolvedState?: Record<string, unknown>): GenUiDiagnostic[]
}

const builtins = new Set<string>(GEN_UI_BUILTIN_TYPES)

function validName(name: string) {
  return name.length <= GEN_UI_MAX_ID_CHARS && /^[a-zA-Z_][a-zA-Z0-9_-]*$/.test(name)
    && !FORBIDDEN_GEN_UI_KEYS.has(name) && !Object.hasOwn(Object.prototype, name)
}

/** Share this selection between server prompts, validation and the host renderer. */
export function selectGenUiDefinitions<const D extends GenUiDefinitions, const K extends keyof D & string>(
  definitions: D, include: readonly K[],
): Pick<D, K> {
  const selected = {} as Pick<D, K>
  for (const name of include) {
    if (!validName(name) || !Object.hasOwn(definitions, name) || Object.hasOwn(selected, name)) {
      throw new Error('Invalid, unknown or duplicate component: ' + name)
    }
    selected[name] = definitions[name]
  }
  return selected
}

function matches(type: GenUiField['type'], value: unknown): boolean {
  switch (type) {
    case 'string': return typeof value === 'string'
    case 'number': return typeof value === 'number' && Number.isFinite(value)
    case 'boolean': return typeof value === 'boolean'
    case 'array': return Array.isArray(value)
    case 'object': return isPlainGenUiObject(value)
  }
}

function resolveFields(
  definition: GenUiComponentDefinition, props: Record<string, unknown>, scope: Record<string, unknown>,
) {
  const fields: Record<string, unknown> = {}
  for (const name of Object.keys(definition.props)) {
    if (Object.hasOwn(props, name)) fields[name] = resolveGenUiValue(props[name], scope)
  }
  return fields
}

function checkProps(definition: GenUiComponentDefinition, props: Record<string, unknown>, path: string) {
  const issues: GenUiDiagnostic[] = []
  for (const [name, field] of Object.entries(definition.props)) {
    const value = Object.hasOwn(props, name) ? props[name] : undefined
    if (field.optional && value === undefined) continue
    if (!matches(field.type, value)) {
      issues.push({
        path: path + '.' + name,
        message: value === undefined ? '缺少必填属性' : '属性类型不匹配',
        hint: '需要 ' + field.type,
      })
    }
  }
  return issues
}

/** Add host components to both model descriptions. Built-ins retain their existing normalization. */
export function createGenUiLibrary<const D extends GenUiDefinitions>(input: D): GenUiLibrary<D> & {
  promptFor(options: GenUiPromptOptions): string
} {
  const definitions = structuredClone(input)
  const meta: GenUiCatalogComponentMeta[] = []
  for (const [type, definition] of Object.entries(definitions)) {
    if (!validName(type) || builtins.has(type)) throw new Error('Invalid or reserved component name: ' + type)
    const fields = Object.entries(definition.props).map(([key, field]) => {
      if (!validName(key) || !['string', 'number', 'boolean', 'array', 'object'].includes(field.type)
        || (field.optional !== undefined && typeof field.optional !== 'boolean')) {
        throw new Error('Invalid field: ' + type + '.' + key)
      }
      Object.freeze(field)
      return key + (field.optional ? '?' : '') + ': ' + field.type
    })
    Object.freeze(definition.props)
    Object.freeze(definition)
    meta.push({
      type, category: 'custom', summary: definition.description,
      signature: type + '({ ' + fields.join(', ') + ' })',
    })
  }
  Object.freeze(definitions)
  function accepts<K extends keyof D & string>(name: K, props: Record<string, unknown>): props is GenUiPropsOf<D[K]> {
    return Object.hasOwn(definitions, name) && checkProps(definitions[name], props, 'props').length === 0
  }
  return {
    definitions,
    inlinePrompt: buildGenUiInlinePrompt(meta),
    promptFor: (options: GenUiPromptOptions) => buildGenUiPrompt(options, meta),
    toolDescription: buildGenUiToolDescription(meta),
    accepts,
    resolveProps(name, props, resolvedState) {
      if (!Object.hasOwn(definitions, name)) return undefined
      const values = resolveFields(definitions[name], props, resolvedState)
      return accepts(name, values) ? values : undefined
    },
    validate(spec, resolvedState) {
      const issues: GenUiDiagnostic[] = [...(spec.truncations ?? [])]
      if (!resolvedState) {
        const result = evaluateGenUiComputedDetailed(spec.computed, collectInitialGenUiState(spec))
        issues.push(...result.diagnostics)
        resolvedState = result.scope
      }
      for (const [id, element] of Object.entries(spec.elements)) {
        const path = 'elements.' + id
        const condition = element.visibleWhen ?? element.props?.visibleWhen
        if (typeof condition === 'string' && condition.trim()) {
          const expr = condition.trim().replace(/^\{\{([^{}]+)\}\}$/, '$1')
          const checked = evaluateGenUiExprDetailed(expr, resolvedState)
          if (!checked.ok) issues.push({ ...checked.diagnostic, path: path + (element.visibleWhen ? '.visibleWhen' : '.props.visibleWhen') })
        }
        element.children?.forEach((child, index) => {
          if (!Object.hasOwn(spec.elements, child)) {
            issues.push({ path: path + '.children[' + index + ']', message: '缺少子元素 ' + child })
          }
        })
        if (builtins.has(element.type)) {
          issues.push(...validateBuiltin(element, path, resolvedState))
          if (element.type === 'Metric' && element.props?.aggregate !== undefined) {
            issues.push(...resolveGenUiMetric(spec, id, resolvedState).diagnostics)
          }
          continue
        }
        if (!Object.hasOwn(definitions, element.type)) {
          issues.push({ path: path + '.type', message: '未注册组件 ' + element.type })
          continue
        }
        const definition = definitions[element.type]
        const props = resolveFields(definition, element.props ?? {}, resolvedState)
        issues.push(...checkProps(definition, props, path + '.props'))
      }
      return issues
    },
  }
}
