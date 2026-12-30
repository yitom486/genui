import { useId, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../primitives/button.js'
import { moveSelection } from './group-navigation.js'
import { cn } from '../primitives/cn.js'
import { gapClass, num, rStr, renderGenUiRichText, str } from './gen-ui-helpers.js'
import type { GenUiComponentProps } from './gen-ui-types.js'

// @starting-style only affects inserted children. Existing rows keep their position.
const streamEntry = 'motion-safe:*:starting:opacity-0 motion-safe:*:transition-opacity motion-safe:*:duration-200'

export function StackComp({ props, children, runtime }: GenUiComponentProps) {
  const horizontal = props.direction === 'horizontal' || props.direction === 'row'
  const wrap = props.wrap !== false
  const align =
    props.align === 'center'
      ? 'items-center'
      : props.align === 'end'
        ? 'items-end'
        : props.align === 'stretch'
          ? 'items-stretch'
          : ''
  return (
    <div className={cn('flex min-w-0', horizontal ? 'flex-row' : 'flex-col', horizontal && wrap ? 'flex-wrap' : '', gapClass(props.gap), align, runtime.streaming && streamEntry)}>
      {children}
    </div>
  )
}

const wideCells = new Set(['Grid', 'Stack', 'Card', 'Stepper', 'Tabs', 'Accordion', 'Chart', 'Table', 'Matrix', 'Compare'])

// Enable explicit spans and the column tracks at the same container width.
// Applying spans on a narrower grid would create implicit columns.
const spanLayouts = {
  2: ['@xl:grid-cols-2', '', '@xl:col-span-2'],
  3: ['@3xl:grid-cols-3', '', '@3xl:col-span-2', '@3xl:col-span-3'],
  4: ['@5xl:grid-cols-4', '', '@5xl:col-span-2', '@5xl:col-span-3', '@5xl:col-span-4'],
}

export function GridComp({ id, props, children, childNodes, runtime }: GenUiComponentProps) {
  const count = num(props.columns, 2)
  const cols = Number.isInteger(count) && count >= 1 && count <= 4 ? count : 2
  const { elements } = runtime.result.spec
  const spans = Array.isArray(props.spans) ? props.spans : []
  const ids = elements[id]?.children
  const layout = cols === 2 || cols === 3 || cols === 4 ? spanLayouts[cols] : undefined
  if (layout && spans.length && childNodes) {
    return (
      <div className="@container w-full min-w-0">
        <div className={cn('grid min-w-0 grid-cols-1', layout[0], gapClass(props.gap), runtime.streaming && streamEntry)}>
          {childNodes.map((child, index) => {
            if (child == null) return null
            const width = spans[index]
            const span = Number.isInteger(width) && width > 0 && width <= cols ? width : 1
            return (
              <div key={ids?.[index] ?? index} data-gen-ui-span={span}
                className={cn('@container grid min-w-0 grid-cols-1', layout[span])}>
                {child}
              </div>
            )
          })}
        </div>
      </div>
    )
  }
  const wide = ids?.some(child => wideCells.has(elements[child]?.type ?? ''))
  const colClass = cn(
    'grid-cols-1',
    cols >= 2 && (wide ? '@xl:grid-cols-2' : '@xs:grid-cols-2'),
    cols === 3 && (wide
      ? '@3xl:grid-cols-3 @xl:@max-3xl:[&>:last-child:nth-child(odd)]:col-span-2'
      : '@lg:grid-cols-3 @xs:@max-lg:[&>:last-child:nth-child(odd)]:col-span-2'),
    cols >= 4 && (wide ? '@5xl:grid-cols-4' : '@2xl:grid-cols-4'),
  )
  // A container query sees an ancestor, never the querying grid itself.
  return (
    <div className="@container w-full min-w-0">
      <div className={cn('grid min-w-0', colClass, gapClass(props.gap), runtime.streaming && streamEntry)}>
        {children}
      </div>
    </div>
  )
}

function cardToneClass(tone: string): string {
  switch (tone) {
    case 'primary':
      return 'border-primary/30 bg-primary/[0.04]'
    case 'success':
      return 'border-emerald-500/30 bg-emerald-500/[0.04]'
    case 'warning':
      return 'border-amber-500/30 bg-amber-500/[0.04]'
    case 'danger':
      return 'border-destructive/30 bg-destructive/[0.04]'
    default:
      return 'border-border/60 bg-card/70'
  }
}

export function CardComp({ props, children, runtime }: GenUiComponentProps) {
  const scope = runtime.resolvedState
  const eyebrow = rStr(props.eyebrow, scope).trim()
  const title = rStr(props.title, scope).trim()
  const description = rStr(props.description, scope).trim()
  const detail = rStr(props.detail, scope).trim()
  const tone = str(props.tone, 'neutral')
  const tags = Array.isArray(props.tags)
    ? props.tags.map((item) => rStr(item, scope).trim()).filter(Boolean)
    : []
  const [detailOpen, setDetailOpen] = useState(props.defaultOpen === true)
  const hasHeader = Boolean(eyebrow || title || description || tags.length > 0)
  return (
    <div className={cn('@container min-w-0 rounded-xl border p-3 wrap-anywhere @lg:p-4', cardToneClass(tone))} data-testid="gen-ui-card-block">
      {eyebrow ? (
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
          {eyebrow}
        </p>
      ) : null}
      {title ? (
        <p className={cn('text-sm font-semibold tracking-tight text-foreground', eyebrow && 'mt-0.5')}>
          {title}
        </p>
      ) : null}
      {description ? (
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {tags.length > 0 ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {tags.map((tag, idx) => (
            <span
              key={`${tag}-${idx}`}
              className="rounded-full border border-border/50 bg-muted/50 px-1.5 py-0.5 text-[10px] text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
      ) : null}
      {detail ? (
        <div className={cn(hasHeader ? 'mt-2 border-t border-border/40 pt-1.5' : '')}>
          <button
            type="button"
            aria-expanded={detailOpen}
            onClick={() => setDetailOpen((v) => !v)}
            data-testid="gen-ui-card-detail-toggle"
            className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-medium text-primary/90 hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <ChevronDown
              className={cn(
                'size-3 transition-transform motion-reduce:transition-none',
                !detailOpen && '-rotate-90',
              )}
            />
            <span>{detailOpen ? '收起详情' : '展开详情'}</span>
          </button>
          {detailOpen ? (
            <div
              data-testid="gen-ui-card-detail"
              className="mt-1.5 space-y-1 break-words text-[11px] leading-relaxed text-foreground/90 [overflow-wrap:anywhere]"
            >
              {renderGenUiRichText(detail)}
            </div>
          ) : null}
        </div>
      ) : null}
      {children ? <div className={cn(hasHeader || detail ? 'mt-2.5' : '', 'min-w-0 space-y-2')}>{children}</div> : null}
    </div>
  )
}

export function TabsComp({ props, childNodes, runtime }: GenUiComponentProps) {
  const fieldId = typeof props.id === 'string' && props.id.trim() ? props.id.trim() : ''
  const groupId = useId()
  const rawTabs = Array.isArray(props.tabs) ? props.tabs : []
  const usedIds = new Set<string>()
  const tabs = rawTabs.map((item, idx) => {
    const row = (item ?? {}) as Record<string, unknown>
    let id = str(row.id, String(idx))
    while (usedIds.has(id)) id += '-' + idx
    usedIds.add(id)
    return { id, label: typeof item === 'string' ? item : str(row.label, '标签 ' + (idx + 1)) }
  })
  const [localTab, setLocalTab] = useState<string>()
  const stateTabId = fieldId ? str(runtime.state[fieldId]) : ''
  const controlledIdx = stateTabId ? tabs.findIndex((t) => t.id === stateTabId) : -1
  const safeIdx = controlledIdx >= 0 ? controlledIdx : Math.max(0, tabs.findIndex(t => t.id === localTab))
  if (tabs.length === 0) return <>{childNodes}</>
  return (
    <div className="min-w-0 space-y-2" data-testid="gen-ui-tabs">
      <div className="flex flex-wrap gap-1 border-b border-border/50 pb-1.5" role="tablist" aria-label={str(props.label) || fieldId || '标签页'}>
        {tabs.map((tab, idx) => {
          const active = idx === safeIdx
          return (
            <button
              key={tab.id}
              type="button"
              id={groupId + '-tab-' + idx}
              role="tab"
              tabIndex={active ? 0 : -1}
              aria-controls={groupId + '-panel'}
              onKeyDown={moveSelection}
              aria-selected={active}
              onClick={() => {
                setLocalTab(tab.id)
                if (fieldId) runtime.setField(fieldId, tab.id)
              }}
              className={cn(
                'min-h-9 max-w-full cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium wrap-anywhere motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                active
                  ? 'bg-primary text-primary-foreground shadow-2xs'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
              )}
            >
              {tab.label}
            </button>
          )
        })}
      </div>
      <div className="min-w-0 rounded-lg focus-visible:outline-2 focus-visible:outline-ring" role="tabpanel"
        id={groupId + '-panel'} tabIndex={0} aria-labelledby={groupId + '-tab-' + safeIdx}>
        {childNodes?.[safeIdx] ?? null}
      </div>
    </div>
  )
}

export function SeparatorComp({ props }: GenUiComponentProps) {
  const label = str(props.label)
  if (!label) return <hr className="border-border/50" />
  return (
    <div className="flex items-center gap-2 py-0.5">
      <div className="h-px flex-1 bg-border/50" />
      <span className="text-[10px] font-medium text-muted-foreground">{label}</span>
      <div className="h-px flex-1 bg-border/50" />
    </div>
  )
}

export function AccordionComp({ props, childNodes, runtime }: GenUiComponentProps) {
  const rawItems = Array.isArray(props.items) ? (props.items as Array<Record<string, unknown>>) : []
  const multiple = props.multiple === true
  const scope = runtime.resolvedState
  const groupId = useId()
  const keys = rawItems.map((item, index) => {
    const id = str(item?.id)
    return id ? 'id-' + id : 'index-' + index
  })
  const [openKeys, setOpenKeys] = useState<string[]>(() => {
    const defaults = keys.filter((_, index) => rawItems[index]?.defaultOpen === true)
    return multiple ? defaults : defaults.slice(0, 1)
  })
  if (rawItems.length === 0) return null
  const toggle = (key: string) => {
    setOpenKeys(prev => {
      if (prev.includes(key)) return prev.filter(item => item !== key)
      return multiple ? [...prev, key] : [key]
    })
  }
  return (
    <div className="min-w-0 divide-y divide-border/50 overflow-hidden rounded-xl border border-border/60 bg-card/60" data-testid="gen-ui-accordion">
      {rawItems.map((item, idx) => {
        const obj = (item ?? {}) as Record<string, unknown>
        const title = rStr(obj.title, scope, `第 ${idx + 1} 项`)
        const subtitle = rStr(obj.subtitle, scope)
        const badge = rStr(obj.badge, scope)
        const content = rStr(obj.content ?? obj.text, scope)
        const child = childNodes?.[idx]
        const key = keys[idx]!
        const open = openKeys.includes(key)
        const panelId = groupId + '-panel-' + idx
        return (
          <div key={key} className="min-w-0">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={() => toggle(key)}
              className="flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="wrap-anywhere text-xs font-medium text-foreground">{title}</span>
                  {badge ? (
                    <span className="shrink-0 rounded-full border border-border/60 bg-muted/50 px-1.5 py-0.25 text-[10px] font-medium text-muted-foreground">
                      {badge}
                    </span>
                  ) : null}
                </div>
                {subtitle ? <p className="mt-0.5 text-xs text-muted-foreground wrap-anywhere">{subtitle}</p> : null}
              </div>
              <ChevronDown className={cn('size-3.5 shrink-0 text-muted-foreground motion-safe:transition-transform', open ? 'rotate-180' : '')} />
            </button>
            <div id={panelId} hidden={!open}>
              {open && (
                <div className="space-y-2 border-t border-border/40 bg-background/40 px-3 py-2.5 text-xs leading-relaxed text-foreground/90">
                  {content ? <div className="space-y-1 break-words [overflow-wrap:anywhere]">{renderGenUiRichText(content)}</div> : null}
                  {child ?? null}
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function StepperComp({ id: elId, props, childNodes, runtime }: GenUiComponentProps) {
  const fieldId = str(props.id, elId)
  const groupId = useId()
  const rawSteps = Array.isArray(props.steps) ? (props.steps as Array<Record<string, unknown>>) : []
  const scope = runtime.resolvedState
  const maxIdx = Math.max(0, rawSteps.length - 1)
  const defaultIdx = Math.min(maxIdx, Math.max(0, Math.trunc(num(props.defaultStep, 0))))
  const [localIdx, setLocalIdx] = useState(defaultIdx)
  const stateRaw = runtime.state[fieldId]
  const currentRaw = typeof stateRaw === 'number' && Number.isFinite(stateRaw) ? Math.trunc(stateRaw) : localIdx
  const activeIdx = rawSteps.length > 0 ? Math.min(maxIdx, Math.max(0, currentRaw)) : 0
  if (rawSteps.length === 0) return null

  const goTo = (next: number) => {
    const clamped = Math.min(maxIdx, Math.max(0, next))
    setLocalIdx(clamped)
    runtime.setField(fieldId, clamped)
  }

  const current = (rawSteps[activeIdx] ?? {}) as Record<string, unknown>
  const stepTitle = rStr(current.title, scope, `步骤 ${activeIdx + 1}`)
  const stepSubtitle = rStr(current.subtitle, scope)
  const stepBadge = rStr(current.badge, scope)
  const stepDesc = rStr(current.description ?? current.content, scope)
  const child = childNodes?.[activeIdx]

  return (
    <div className="min-w-0 space-y-2.5 rounded-xl border border-border/60 bg-card/60 p-3" data-testid="gen-ui-stepper">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border/45 pb-2.5" role="tablist" aria-label={str(props.label) || '步骤'}>
        {rawSteps.map((st, idx) => {
          const obj = (st ?? {}) as Record<string, unknown>
          const title = rStr(obj.title, scope, `${idx + 1}`)
          const isCurrent = idx === activeIdx
          const isDone = idx < activeIdx
          return (
            <button
              key={str(obj.id, String(idx))}
              type="button"
              role="tab"
              id={groupId + '-step-' + idx}
              tabIndex={isCurrent ? 0 : -1}
              aria-controls={groupId + '-panel'}
              onKeyDown={moveSelection}
              aria-selected={isCurrent}
              onClick={() => goTo(idx)}
              className={cn(
                'inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-2xl border px-2.5 py-1 text-xs font-medium motion-safe:transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring',
                isCurrent
                  ? 'border-primary/60 bg-primary text-primary-foreground shadow-2xs'
                  : isDone
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                    : 'border-border/50 bg-transparent text-muted-foreground hover:bg-muted/40 hover:text-foreground',
              )}
            >
              <span className="font-mono text-[10px] tabular-nums">{idx + 1}</span>
              <span className="min-w-0 max-w-[12rem] wrap-anywhere">{title}</span>
            </button>
          )
        })}
      </div>

      <div id={groupId + '-panel'} role="tabpanel" tabIndex={0} aria-labelledby={groupId + '-step-' + activeIdx}
        className="min-w-0 space-y-1.5 rounded-md px-0.5 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-foreground">{stepTitle}</p>
            {stepSubtitle ? <p className="text-[11px] text-muted-foreground">{stepSubtitle}</p> : null}
          </div>
          {stepBadge ? (
            <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
              {stepBadge}
            </span>
          ) : null}
        </div>
        {stepDesc ? (
          <div className="space-y-1 break-words text-xs leading-relaxed text-foreground/90 [overflow-wrap:anywhere]">
            {renderGenUiRichText(stepDesc)}
          </div>
        ) : null}
        {child ?? null}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/40 pt-2">
        <span className="font-mono text-[10px] tabular-nums text-muted-foreground">
          步骤 {activeIdx + 1} / {rawSteps.length}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={activeIdx <= 0}
            onClick={() => goTo(activeIdx - 1)}
            className="h-6 gap-1 px-2 text-[11px]"
          >
            <ChevronLeft className="size-3" />
            <span>上一步</span>
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeIdx >= maxIdx ? 'outline' : 'default'}
            disabled={activeIdx >= maxIdx}
            onClick={() => goTo(activeIdx + 1)}
            className="h-6 gap-1 px-2 text-[11px]"
          >
            <span>下一步</span>
            <ChevronRight className="size-3" />
          </Button>
        </div>
      </div>
    </div>
  )
}
