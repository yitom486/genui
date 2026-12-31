import { parseCompactRow } from './compact.js'
import { expandPanels, panelField, withoutChildren } from './panel-content.js'
import { previousCounts, propsPath, under, type GenUiTruncation, type GenUiLimitOptions } from './data-limits.js'
import {
  FORBIDDEN_GEN_UI_KEYS,
  GEN_UI_CHROME_MODES,
  GEN_UI_MAX_DEPTH,
  GEN_UI_MAX_EXPR_CHARS,
  GEN_UI_MAX_ID_CHARS,
  flattenGenUiElementIntoMap,
  isPlainGenUiObject,
  normalizeGenUiSharedScope,
  normalizeGenUiSpec,
  mergeGenUiStatePatch,
  type GenUiChrome,
  type GenUiDiagnostic,
  type GenUiElement,
  type GenUiSpec,
  type GenUiStreamFormat,
} from './gen-ui.js'
import {
  PRESENT_MAX_TEXT_CHARS,
  PRESENT_MAX_TITLE_CHARS,
  PRESENT_SCHEMA_VERSION,
  type PresentGenUi,
} from './envelope.js'

export const GEN_UI_DEFAULT_INLINE_TITLE = '交互视图'

export interface GenUiStreamResult {
  spec: GenUiSpec | null
  title: string
  summary?: string
  chrome?: GenUiChrome
  submitLabel?: string
  elementCount: number
  appliedLines: number
  diagnostics: GenUiDiagnostic[]
  failed: boolean
}

export interface ParseGenUiStreamOptions extends GenUiLimitOptions {
  /** Accept compact component tuples in addition to standard JSONL records. */
  format?: GenUiStreamFormat
  closed?: boolean
  defaultTitle?: string
}

const MAX_MULTILINE_OBJECT_LINES = 400

interface ExtractedJsonObjectRecord {
  lineNo: number
  value: Record<string, unknown>
}

type JsonSpanScanResult =
  | { kind: 'balanced'; endIdx: number }
  | { kind: 'incomplete' }
  | { kind: 'invalid' }

/**
 * 将 JSON 字符串字面量内未转义的控制换行/制表符（\n / \r / \t）自动转义，
 * 让模型多行书写 SvgVisual / Markdown / CodeBlock 字符串时无需手动压缩为单行。
 */
function escapeControlCharsInJsonStrings(text: string): string {
  let inString = false
  let escaped = false
  let changed = false
  let out = ''
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!
    if (inString) {
      if (escaped) {
        escaped = false
        out += ch
        continue
      }
      if (ch === '\\') {
        escaped = true
        out += ch
        continue
      }
      if (ch === '"') {
        inString = false
        out += ch
        continue
      }
      if (ch === '\n') {
        changed = true
        out += '\\n'
        continue
      }
      if (ch === '\r') {
        changed = true
        out += '\\r'
        continue
      }
      if (ch === '\t') {
        changed = true
        out += '\\t'
        continue
      }
      out += ch
    } else {
      if (ch === '"') inString = true
      out += ch
    }
  }
  return changed ? out : text
}

function tryParseJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text)
    return isPlainGenUiObject(parsed) ? parsed : null
  } catch {
    const repaired = escapeControlCharsInJsonStrings(text)
    if (repaired === text) return null
    try {
      const parsed: unknown = JSON.parse(repaired)
      return isPlainGenUiObject(parsed) ? parsed : null
    } catch {
      return null
    }
  }
}

/** 快速判断以 `{` 开头的首行是否有可能成为合法 JSON 对象起点（过滤 `{bad syntax` 等单行坏数据）。 */
function canStartJsonObject(trimmedLine: string): boolean {
  if (!trimmedLine.startsWith('{')) return false
  for (let i = 1; i < trimmedLine.length; i += 1) {
    const ch = trimmedLine[i]!
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') continue
    return ch === '"' || ch === '}'
  }
  return true
}

function scanJsonObjectSpan(
  lines: readonly string[],
  startIdx: number,
  maxLines: number,
): JsonSpanScanResult {
  let depth = 0
  let inString = false
  let escaped = false
  const limit = Math.min(lines.length, startIdx + maxLines)

  for (let endIdx = startIdx; endIdx < limit; endIdx += 1) {
    const line = lines[endIdx]!
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!
      if (inString) {
        if (escaped) {
          escaped = false
        } else if (ch === '\\') {
          escaped = true
        } else if (ch === '"') {
          inString = false
        }
        continue
      }
      if (ch === '"') {
        inString = true
      } else if (ch === '{') {
        depth += 1
      } else if (ch === '}') {
        depth -= 1
        if (depth < 0) return { kind: 'invalid' }
      }
    }
    if (!inString && depth === 0) {
      return { kind: 'balanced', endIdx }
    }
  }

  return limit < lines.length ? { kind: 'invalid' } : { kind: 'incomplete' }
}

/**
 * 从已完成的行切片中提取单行或大括号平衡的多行 JSON 对象：
 * - 单行合法 JSON 直接走快路径；
 * - 多行格式化对象及字符串内含原始换行（如多行 SvgVisual）按括号深度提取并自动修复字符串内控制换行；
 * - 流式未闭合时静默等待尾部尚未闭合的多行对象；闭合或语法损坏时按首行回退跳过，不污染后续合法指令。
 */
function extractJsonObjectRecords(
  completeLines: readonly string[],
  closed: boolean,
  diagnostics: GenUiDiagnostic[],
  lineOffset: number,
  format?: GenUiStreamFormat,
) {
  const records: ExtractedJsonObjectRecord[] = []
  let idx = 0

  while (idx < completeLines.length) {
    const lineText = completeLines[idx]!.trim()
    if (!lineText) {
      idx += 1
      continue
    }

    const singleParsed = format === 'compact' && lineText.startsWith('[')
      ? parseCompactRow(lineText) : tryParseJsonObject(lineText)
    if (singleParsed) {
      records.push({ lineNo: lineOffset + idx + 1, value: singleParsed })
      idx += 1
      continue
    }

    if (!canStartJsonObject(lineText)) {
      diagnostics.push({
        path: `line:${lineOffset + idx + 1}`,
        message: '无效 JSON 行，已容错跳过',
      })
      idx += 1
      continue
    }

    const span = scanJsonObjectSpan(completeLines, idx, MAX_MULTILINE_OBJECT_LINES)
    if (span.kind === 'incomplete') {
      if (!closed) {
        // 仍在流式输出中：静默等待后续行把当前多行 JSON 对象闭合
        break
      }
      diagnostics.push({
        path: `line:${lineOffset + idx + 1}`,
        message: '无效 JSON 行，已容错跳过',
      })
      idx += 1
      continue
    }

    if (span.kind === 'balanced') {
      const candidate = completeLines.slice(idx, span.endIdx + 1).join('').trim()
      const multiParsed = tryParseJsonObject(candidate)
      if (multiParsed) {
        records.push({ lineNo: lineOffset + idx + 1, value: multiParsed })
        idx = span.endIdx + 1
        continue
      }
    }

    diagnostics.push({
      path: `line:${lineOffset + idx + 1}`,
      message: '无效 JSON 行，已容错跳过',
    })
    idx += 1
  }

  return { records, consumed: idx }
}

function parseChrome(value: unknown): GenUiChrome | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return (GEN_UI_CHROME_MODES as readonly string[]).includes(trimmed)
    ? (trimmed as GenUiChrome)
    : undefined
}

interface StreamMeta {
  title: string
  summary?: string
  chrome?: GenUiChrome
  submitLabel?: string
  explicitRoot?: string
  sharedScope?: string
}

function applyMetaFields(
  meta: Record<string, unknown>,
  acc: StreamMeta,
) {
  if (typeof meta.title === 'string' && meta.title.trim()) {
    acc.title = meta.title.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
  }
  if (typeof meta.summary === 'string' && meta.summary.trim()) {
    acc.summary = meta.summary.trim().slice(0, PRESENT_MAX_TEXT_CHARS)
  }
  const chrome = parseChrome(meta.chrome)
  if (chrome !== undefined) {
    acc.chrome = chrome
  }
  if (typeof meta.submitLabel === 'string' && meta.submitLabel.trim()) {
    acc.submitLabel = meta.submitLabel.trim().slice(0, PRESENT_MAX_TITLE_CHARS)
  }
  if (typeof meta.root === 'string' && meta.root.trim() && meta.root.trim().length <= GEN_UI_MAX_ID_CHARS) {
    const r = meta.root.trim()
    if (!FORBIDDEN_GEN_UI_KEYS.has(r)) acc.explicitRoot = r
  }
  const scope = normalizeGenUiSharedScope(meta.sharedScope)
  if (scope !== undefined) {
    acc.sharedScope = scope
  }
}

function mergeComputedPatch(
  target: Record<string, string>,
  rawComputed: Record<string, unknown>,
) {
  for (const [rawKey, rawExpr] of Object.entries(rawComputed)) {
    const key = rawKey.trim()
    if (!key || key.length > GEN_UI_MAX_ID_CHARS || FORBIDDEN_GEN_UI_KEYS.has(key)) continue
    if (rawExpr === null) {
      delete target[key]
    } else if (typeof rawExpr === 'string' && rawExpr.trim()) {
      // Retain a bounded invalid marker until a later row replaces the formula.
      const expression = rawExpr.trim()
      target[key] = expression.length > GEN_UI_MAX_EXPR_CHARS ? '!'.repeat(GEN_UI_MAX_EXPR_CHARS + 1) : expression
    }
  }
}

/**
 * 增量解析正文内联 ```` ```gen-ui ```` 围栏中的 JSONL / 多行 JSON 对象流（同时兼容闭合后的整块 JSON 兜底）：
 * - 未闭合时忽略尚未到达换行符的最后半行及尾部尚未闭合的多行 JSON 对象，静默等待；
 * - 支持多行缩进 JSON 对象与字符串字面量内的原始换行（如多行 `SvgVisual` / 嵌套 `Grid`）；
 * - 单行 JSON 写坏时仅跳过该行并记录诊断，不影响其余组件渲染；
 * - 闭合时若整体为单个 JSON 对象（含整包 `PresentGenUi` / `GenUiSpec` / 单根嵌套树），自动走宽容归一化。
 */
export function parseGenUiStream(
  raw: string,
  opts: ParseGenUiStreamOptions = {},
): GenUiStreamResult {
  const defaultTitle = opts.defaultTitle?.trim() || GEN_UI_DEFAULT_INLINE_TITLE
  const closed = Boolean(opts.closed)
  const trimmed = raw.trim()

  if (!trimmed) {
    return {
      spec: null,
      title: defaultTitle,
      elementCount: 0,
      appliedLines: 0,
      diagnostics: [],
      failed: closed,
    }
  }

  const whole = parseWhole(trimmed, defaultTitle, closed, opts)
  if (whole) return whole
  const doc = createDocument(defaultTitle)
  const end = closed ? raw.length : raw.lastIndexOf('\n') + 1
  applyLines(doc, raw.slice(0, end), closed, opts.format)
  return snapshot(doc, closed, opts)
}

function parseWhole(trimmed: string, defaultTitle: string, closed: boolean, options: ParseGenUiStreamOptions): GenUiStreamResult | undefined {
  // 整块 JSON 兜底：若整体本身就是一个合法的完整 Spec/Envelope JSON 对象（常见于未按行改写的模型或美化多行 JSON）
  const tuple = closed && options.format === 'compact' && trimmed.startsWith('[') && !trimmed.includes('\n')
  if (tuple || trimmed.startsWith('{')) {
    const whole = tuple ? parseCompactRow(trimmed) : tryParseJsonObject(trimmed)
    if (
      whole &&
      (isPlainGenUiObject(whole.elements) ||
        isPlainGenUiObject(whole.spec) ||
        (closed && typeof whole.type === 'string'))
    ) {
      const acc: StreamMeta = { title: defaultTitle }
      applyMetaFields(whole, acc)
      const specCandidate = isPlainGenUiObject(whole.spec)
        ? (acc.sharedScope && !whole.spec.sharedScope
            ? { ...whole.spec, sharedScope: acc.sharedScope }
            : whole.spec)
        : whole
      const normalized = normalizeGenUiSpec(specCandidate, options)
      if (!normalized.ok) {
        return {
          spec: null,
          title: acc.title,
          ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
          ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
          ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
          elementCount: 0,
          appliedLines: 1,
          diagnostics: normalized.diagnostics,
          failed: closed,
        }
      }
      return {
        spec: normalized.value,
        title: acc.title,
        ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
        ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
        ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
        elementCount: Object.keys(normalized.value.elements).length,
        appliedLines: 1,
        diagnostics: normalized.warnings ?? [],
        failed: false,
      }
    }
  }
}

interface StreamDocument {
  truncations: GenUiTruncation[]
  standalone: Set<string>
  meta: StreamMeta
  elements: Record<string, GenUiElement>
  state: Record<string, unknown>
  computed: Record<string, string>
  syntax: GenUiDiagnostic[]
  diagnostics: GenUiDiagnostic[]
  appliedLines: number
  hasExplicitRootId: boolean
  lineCount: number
  offset: number
}

function createDocument(title: string): StreamDocument {
  return {
    standalone: new Set(), meta: { title }, elements: {}, state: {}, computed: {}, syntax: [], diagnostics: [], truncations: [],
    appliedLines: 0, hasExplicitRootId: false, lineCount: 0, offset: 0,
  }
}

// Inline children have no independent lifetime. Keep only those reachable from
// an emitted row, an explicit root, or a reference in the incoming replacement.
function pruneInline(doc: StreamDocument, elements: StreamDocument['elements'], replacing: string, references: Set<string>) {
  const keep = new Set([...doc.standalone, ...references])
  if (doc.meta.explicitRoot) keep.add(doc.meta.explicitRoot)
  for (const id of keep) {
    if (id === replacing) continue
    for (const child of elements[id]?.children ?? []) keep.add(child)
  }
  for (const id of Object.keys(elements)) {
    if (!keep.has(id)) delete elements[id]
  }
}

function collectReferences(raw: unknown, refs: Set<string>, depth = 1) {
  if (depth > GEN_UI_MAX_DEPTH || !isPlainGenUiObject(raw)) return
  const expanded = expandPanels(raw)
  const children = Array.isArray(expanded.children) ? expanded.children : [expanded.children]
  for (const child of children) {
    if (typeof child === 'string') refs.add(child.trim())
    else if (isPlainGenUiObject(child)) collectReferences(child, refs, depth + 1)
  }
}

function clearElementCounts(doc: StreamDocument, id: string) {
  if (!doc.truncations.length) return
  const prefix = propsPath(id)
  doc.truncations = doc.truncations.filter(issue => !under(issue.path, prefix))
}

function writeElement(
  doc: StreamDocument, id: string, raw: unknown, path: string, reserved: Set<string>, batchRefs?: Set<string>,
  previous?: ReadonlyMap<string, number>,
) {
  const replacingChildren = Boolean(doc.elements[id]?.children?.length)
  // Flattening writes descendants first. Stage nested edits so a bad child
  // cannot leak valid siblings or discard the previous version of the row.
  const staged = replacingChildren || (isPlainGenUiObject(raw) && (raw.children !== undefined || panelField(raw.type) !== undefined))
  const elements = staged ? { ...doc.elements } : doc.elements
  if (replacingChildren) {
    const refs = batchRefs ?? new Set(reserved)
    if (!batchRefs) collectReferences(raw, refs)
    pruneInline(doc, elements, id, refs)
  }
  const warnings: GenUiDiagnostic[] = []
  const error = flattenGenUiElementIntoMap(id, raw, elements, reserved, warnings, path, 1, previous)
  if (error) {
    doc.diagnostics.push(error)
    return false
  }
  // Counts describe the current snapshot, not the history of the stream.
  clearElementCounts(doc, id)
  if (staged && doc.truncations.length) {
    for (const key of Object.keys(doc.elements)) {
      if (doc.elements[key] !== elements[key]) clearElementCounts(doc, key)
    }
  }
  for (const issue of warnings) {
    if ('retainedCount' in issue) doc.truncations.push(issue)
    else doc.diagnostics.push(issue)
  }
  doc.elements = elements
  doc.standalone.add(id)
  if (id === 'root') doc.hasExplicitRootId = true
  return true
}

function applyLines(doc: StreamDocument, input: string, closed: boolean, format?: GenUiStreamFormat) {
  const { meta: acc, state, computed, diagnostics } = doc
  const lines = input.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const previousErrors = doc.syntax.length
  const { records, consumed } = extractJsonObjectRecords(lines, closed, doc.syntax, doc.lineCount, format)
  // Only commit complete objects. Keep a multiline tail available for the next chunk.
  for (let i = 0; i < consumed; i++) doc.offset += lines[i]!.length
  doc.lineCount += consumed

  for (const { lineNo, value: parsed } of records) {
    let consumed = false

    // 1. 删除元素指令（同步从父节点 children 清理引用，保持 Tabs/Accordion/Stepper 索引一致）
    if (parsed.op === 'remove' && typeof parsed.id === 'string') {
      const targetId = parsed.id.trim()
      if (targetId) {
        const elements = doc.elements
        const hadChildren = elements[targetId]?.children?.length
        delete elements[targetId]
        doc.standalone.delete(targetId)
        if (targetId === 'root') doc.hasExplicitRootId = false
        clearElementCounts(doc, targetId)
        if (hadChildren) {
          const before = Object.keys(elements)
          pruneInline(doc, elements, targetId, new Set())
          for (const id of before) if (!elements[id]) clearElementCounts(doc, id)
        }
        const removed = new Set([targetId])
        for (const [id, el] of Object.entries(elements)) {
          if (el.children) elements[id] = withoutChildren(el, removed)
        }
      }
      doc.appliedLines += 1
      continue
    }

    // 2. 元信息行
    if (isPlainGenUiObject(parsed.meta)) {
      applyMetaFields(parsed.meta, acc)
      consumed = true
    } else if (
      parsed.op === 'meta' ||
      (parsed.type === undefined &&
        parsed.elements === undefined &&
        parsed.id === undefined &&
        (parsed.title !== undefined ||
          parsed.summary !== undefined ||
          parsed.chrome !== undefined ||
          parsed.submitLabel !== undefined ||
          parsed.root !== undefined ||
          parsed.sharedScope !== undefined))
    ) {
      applyMetaFields(parsed, acc)
      consumed = true
    }

    // 3. 状态 / 计算公式行
    if (parsed.op === 'state' && isPlainGenUiObject(parsed.patch)) {
      doc.truncations = mergeGenUiStatePatch(state, parsed.patch, doc.truncations)
      consumed = true
    } else if (isPlainGenUiObject(parsed.state)) {
      doc.truncations = mergeGenUiStatePatch(state, parsed.state, doc.truncations, parsed.truncations)
      consumed = true
    }

    if (parsed.op === 'computed' && isPlainGenUiObject(parsed.patch)) {
      mergeComputedPatch(computed, parsed.patch)
      consumed = true
    } else if (isPlainGenUiObject(parsed.computed)) {
      mergeComputedPatch(computed, parsed.computed)
      consumed = true
    }

    // 4. 整表 elements 行
    if (isPlainGenUiObject(parsed.elements)) {
      if (typeof parsed.root === 'string' && parsed.root.trim()) {
        acc.explicitRoot = parsed.root.trim()
      }
      const entries = Object.entries(parsed.elements)
      const previous = previousCounts(parsed.truncations)
      const reserved = new Set(entries.map(([key]) => key.trim()))
      // A reference keeps an existing child alive but must not reserve its name
      // against an inline declaration in the very same batch.
      const refs = new Set(reserved)
      for (const [, rawEl] of entries) collectReferences(rawEl, refs)
      for (const [rawId, rawEl] of entries) {
        const elId = rawId.trim()
        if (elId) writeElement(doc, elId, rawEl, `line:${lineNo}.elements.${elId}`, reserved, refs, previous)
      }
      consumed = true
    }

    // 5. 单元素行
    const elementCandidate = isPlainGenUiObject(parsed.element) ? parsed.element : parsed
    if (
      typeof elementCandidate.type === 'string' ||
      parsed.op === 'el' ||
      parsed.op === 'element'
    ) {
      const explicitId =
        typeof parsed.id === 'string' && parsed.id.trim()
          ? parsed.id.trim()
          : typeof elementCandidate.id === 'string' && elementCandidate.id.trim()
            ? elementCandidate.id.trim()
            : ''
      const rawId = explicitId || `el_${lineNo}`
      const reserved = new Set([rawId])
      if (acc.explicitRoot) reserved.add(acc.explicitRoot)
      if (writeElement(doc, rawId, elementCandidate, `line:${lineNo}`, reserved)) consumed = true
    }

    if (consumed) {
      doc.appliedLines += 1
    } else {
      diagnostics.push({
        path: `line:${lineNo}`,
        message: '未识别的 gen-ui JSONL 指令，已跳过',
      })
    }
  }
  return records.length > 0 || doc.syntax.length !== previousErrors
}

// Synthetic roots and validation warnings belong to this preview only.
function snapshot(doc: StreamDocument, closed: boolean, options: GenUiLimitOptions): GenUiStreamResult {
  const { meta: acc, state, computed, appliedLines, hasExplicitRootId } = doc
  const diagnostics = [...doc.syntax, ...doc.diagnostics]
  let elements = doc.elements
  const elementKeys = Object.keys(elements)
  if (elementKeys.length === 0) {
    return {
      spec: null,
      title: acc.title,
      ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
      ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
      ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
      elementCount: 0,
      appliedLines,
      diagnostics: [...diagnostics, ...doc.truncations],
      failed: closed,
    }
  }

  // 统计未被任何容器 children 引用的顶层元素，支持免写 root/id/children 的极简顺序 JSONL 流式写法
  const referencedChildren = new Set<string>()
  for (const el of Object.values(elements)) {
    if (!el.children) continue
    for (const cid of el.children) referencedChildren.add(cid)
  }
  const topLevelIds = elementKeys.filter((id) => !referencedChildren.has(id))

  const wrapTopLevelInStack = (ids: string[]): string => {
    let syntheticRoot = '__gen_ui_root'
    let suffix = 1
    while (elements[syntheticRoot]) {
      syntheticRoot = `__gen_ui_root_${suffix}`
      suffix += 1
    }
    elements = { ...elements }
    elements[syntheticRoot] = {
      type: 'Stack',
      props: { direction: 'vertical', gap: 'sm' },
      children: ids,
    }
    return syntheticRoot
  }

  let resolvedRoot: string | undefined
  if (acc.explicitRoot) {
    if (elements[acc.explicitRoot]) {
      resolvedRoot = acc.explicitRoot
    } else if (closed && topLevelIds.length > 0) {
      // 闭合时显式 root 行写坏/缺失，但其余元素合法：自动兜底救回整卡而非直接报错
      diagnostics.push({
        path: 'root',
        message: `指定的根元素 "${acc.explicitRoot}" 缺失，已自动回退组合其余有效元素`,
      })
      resolvedRoot = topLevelIds.length === 1 ? topLevelIds[0] : wrapTopLevelInStack(topLevelIds)
    }
  } else if (
    hasExplicitRootId &&
    elements.root &&
    (topLevelIds.length <= 1 || Boolean(elements.root.children?.length))
  ) {
    resolvedRoot = 'root'
  } else if (topLevelIds.length === 1) {
    resolvedRoot = topLevelIds[0]
  } else if (topLevelIds.length > 1) {
    resolvedRoot = wrapTopLevelInStack(topLevelIds)
  } else {
    resolvedRoot = elementKeys[0]
  }

  if (!resolvedRoot) {
    if (closed) {
      diagnostics.push({
        path: 'root',
        message: `指定的根元素 "${acc.explicitRoot}" 未出现在任何有效元素行中`,
      })
    }
    return {
      spec: null,
      title: acc.title,
      ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
      ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
      ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
      elementCount: elementKeys.length,
      appliedLines,
      diagnostics: [...diagnostics, ...doc.truncations],
      failed: closed,
    }
  }

  const normalized = normalizeGenUiSpec({
    root: resolvedRoot,
    elements,
    truncations: doc.truncations,
    ...(Object.keys(state).length > 0 ? { state } : {}),
    ...(Object.keys(computed).length > 0 ? { computed } : {}),
    ...(acc.sharedScope ? { sharedScope: acc.sharedScope } : {}),
  }, options)

  if (!normalized.ok) {
    return {
      spec: null,
      title: acc.title,
      ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
      ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
      ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
      elementCount: elementKeys.length,
      appliedLines,
      diagnostics: [...diagnostics, ...normalized.diagnostics],
      failed: closed,
    }
  }

  return {
    spec: normalized.value,
    title: acc.title,
    ...(acc.summary !== undefined ? { summary: acc.summary } : {}),
    ...(acc.chrome !== undefined ? { chrome: acc.chrome } : {}),
    ...(acc.submitLabel !== undefined ? { submitLabel: acc.submitLabel } : {}),
    elementCount: Object.keys(normalized.value.elements).length,
    appliedLines,
    diagnostics: [...diagnostics, ...(normalized.warnings ?? [])],
    failed: false,
  }
}

export interface GenUiStreamParser {
  /** Feed newly received text only. */
  push(chunk: string): GenUiStreamResult
  /** Supply the entire current body, including any edits or truncation. */
  update(source: string, options?: { closed?: boolean }): GenUiStreamResult
  /** Include the final unterminated line and apply whole-document recovery. */
  finish(tail?: string): GenUiStreamResult
  reset(): void
}

/** One parser per stream. Treat returned snapshots as read-only. */
export function createGenUiStreamParser(options: Omit<ParseGenUiStreamOptions, 'closed'> = {}): GenUiStreamParser {
  const title = options.defaultTitle?.trim() || GEN_UI_DEFAULT_INLINE_TITLE
  let source = ''
  let preview = ''
  let doc = createDocument(title)
  let result: GenUiStreamResult | undefined
  let finished = false
  let possibleEnvelope = true

  function reset() {
    source = ''
    preview = ''
    doc = createDocument(title)
    result = undefined
    finished = false
    possibleEnvelope = true
  }

  function update(next: string, { closed = false } = {}): GenUiStreamResult {
    if (finished && closed && source === next && result) return result
    if (finished) reset()
    else if (!next.startsWith(preview)) {
      // A model can rewrite uncommitted lines of a pretty-printed object.
      const committed = preview.slice(0, doc.offset)
      // A lone envelope can regain whole-document semantics after a retraction.
      if (doc.appliedLines >= 2 && !doc.syntax.length && next.startsWith(committed)) preview = committed
      else reset()
    }
    source = next
    if (closed) {
      // Two independent, well-formed records rule out a single tree or envelope.
      // The scanner leaves any partial multiline object at doc.offset.
      if (doc.appliedLines >= 2 && doc.syntax.length === 0) {
        const tail = next.slice(doc.offset)
        if (!result?.spec || tail.trim()) {
          applyLines(doc, tail, true, options.format)
          result = snapshot(doc, true, options)
        }
      } else {
        result = parseGenUiStream(next, { ...options, closed: true, defaultTitle: title })
      }
      finished = true
      preview = ''
      doc = createDocument(title)
      return result
    }

    const end = next.lastIndexOf('\n') + 1
    if (result && end === preview.length) return result
    preview = next.slice(0, end)
    // A solitary spec/envelope has different semantics from a row within a JSONL stream.
    if (possibleEnvelope && preview.trimEnd().endsWith('}')) {
      const whole = parseWhole(preview.trim(), title, false, options)
      if (whole) {
        result = whole
        return result
      }
    }
    const changed = applyLines(doc, preview.slice(doc.offset), false, options.format)
    if (!changed && result) return result
    // Whitespace and partial objects never decide the format. An oversized pretty-printed
    // envelope may also outlive the line scanner's recovery limit.
    if (changed && (doc.lineCount <= MAX_MULTILINE_OBJECT_LINES || !doc.syntax.length)) {
      possibleEnvelope = false
    }
    result = snapshot(doc, false, options)
    return result
  }

  return {
    push(chunk) {
      if (!finished && result && !chunk.includes('\n')) {
        source += chunk
        return result
      }
      return update(source + chunk)
    },
    update,
    finish: (tail = '') => update(source + tail, { closed: true }),
    reset,
  }
}

/** 将流式解析结果包装成标准 `PresentGenUi` 对象，直接供 `GenUiCard` 渲染。 */
export function toInlinePresentGenUi(
  cardId: string,
  parsed: GenUiStreamResult,
): PresentGenUi | null {
  if (!parsed.spec) return null
  return {
    schemaVersion: PRESENT_SCHEMA_VERSION,
    kind: 'gen-ui',
    id: cardId,
    title: parsed.title,
    ...(parsed.summary !== undefined ? { summary: parsed.summary } : {}),
    ...(parsed.chrome !== undefined ? { chrome: parsed.chrome } : {}),
    spec: parsed.spec,
    ...(parsed.submitLabel !== undefined ? { submitLabel: parsed.submitLabel } : {}),
  }
}
