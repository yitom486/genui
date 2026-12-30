import { createContext, useContext, useId } from 'react'

type Props = Record<string, unknown>

function limit(value: unknown) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : undefined
}

export function textError(props: Props, value: string, label: string) {
  const min = limit(props.minLength)
  const max = limit(props.maxLength)
  if (max && Array.from(value).length > max) return '最多输入 ' + max + ' 个字符'
  const trimmed = value.trim()
  if (!trimmed) return props.required === true ? '请填写' + (label || '此项') : undefined
  if (min && (!max || min <= max) && Array.from(trimmed).length < min) return '至少输入 ' + min + ' 个字符'
}

export function choiceError(props: Props, selected: string[], available: number, multi: boolean) {
  if (!available) return
  const min = multi ? limit(props.minSelected) : undefined
  const max = multi ? limit(props.maxSelected) : undefined
  const count = new Set(selected).size
  if (max && count > max) return '最多选择 ' + max + ' 项'
  if (min && min <= available && (!max || min <= max) && count < min) return '至少选择 ' + min + ' 项'
  if (props.required === true && !count) return '请选择至少一项'
}

export const ShowValidation = createContext(false)

export function useFieldFeedback(message?: string, hintId?: string) {
  const id = useId()
  const visible = useContext(ShowValidation) && Boolean(message)
  return {
    attributes: {
      'data-gen-ui-invalid': message ? '' : undefined,
      'aria-invalid': visible || undefined,
      'aria-describedby': [hintId, visible && id].filter(Boolean).join(' ') || undefined,
    },
    error: visible && <p id={id} role="alert" className="text-xs text-destructive wrap-anywhere">{message}</p>,
  }
}

// Only mounted controls on this card can block its submit. Nested cards own their fields.
export function firstInvalidField(root: HTMLElement | null) {
  if (!root) return
  for (const field of root.querySelectorAll<HTMLElement>('[data-gen-ui-invalid]')) {
    if (field.closest('[data-gen-ui-fields]') !== root) continue
    const focusable = field.matches('input,textarea') ? field : field.querySelector<HTMLElement>('input,button')
    if (focusable) return focusable
  }
}
