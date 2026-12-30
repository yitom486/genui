import { createContext, useContext, useMemo, type CSSProperties, type ReactNode } from 'react'
import { cn } from './primitives/cn.js'

const palettes = {
  forest: { light: ['#00735c', '#eff7f3'], dark: ['#8de1c0', '#102421'] },
  indigo: { light: ['#5047bd', '#f2f3fc'], dark: ['#beb9ff', '#181933'] },
  amber: { light: ['#a4460b', '#fff6e8'], dark: ['#ffc780', '#2b1e12'] },
} as const

export interface GenUiThemeProps {
  palette?: keyof typeof palettes
  mode?: 'light' | 'dark'
  children: ReactNode
  className?: string
}

function themeAttributes(palette: keyof typeof palettes, mode: 'light' | 'dark') {
  const dark = mode === 'dark'
  const [primary, background] = palettes[palette][mode]
  const foreground = dark ? '#f4f5f8' : '#202630'
  const muted = dark ? '#303644' : '#edf0f4'
  const card = dark ? '#20252f' : '#ffffff'
  const border = dark ? '#495363' : '#d4dae2'
  const tokens = {
    background, foreground, card, 'card-foreground': foreground, popover: card, 'popover-foreground': foreground,
    primary, 'primary-foreground': dark ? '#111923' : '#ffffff', ring: primary,
    muted, 'muted-foreground': dark ? '#c0c7d2' : '#515e70', border, input: border,
    secondary: muted, 'secondary-foreground': foreground, accent: muted, 'accent-foreground': foreground,
    destructive: dark ? '#ffab9d' : '#b52a32', 'destructive-foreground': dark ? '#291210' : '#ffffff',
  }
  const colors = dark
    ? { forest: '#8de1c0', indigo: '#beb9ff', amber: '#ffc780', rose: '#f89dc2', blue: '#80c7fa' }
    : { forest: '#00735c', indigo: '#5047bd', amber: '#b75a0e', rose: '#bb3877', blue: '#1977ad' }
  const variables: Record<string, string> = {}
  const assign = (key: string, value: string) => {
    variables['--' + key] = value
    variables['--color-' + key] = value
  }
  for (const [key, value] of Object.entries(tokens)) assign(key, value)
  const chart = [primary, ...Object.entries(colors).filter(([key]) => key !== palette).map(([, color]) => color)]
  chart.forEach((color, index) => assign('chart-' + (index + 1), color))
  const style: CSSProperties = { ...variables, colorScheme: mode }
  return { style, 'data-gen-ui-theme': palette, 'data-gen-ui-mode': mode, className: dark ? 'dark' : undefined }
}

const Theme = createContext<ReturnType<typeof themeAttributes> | null>(null)
export const useGenUiThemeAttributes = () => useContext(Theme)

/** Inherit the host's typography, override color tokens only inside this subtree and its zoom dialog. */
export function GenUiTheme({ children, palette = 'forest', mode = 'light', className }: GenUiThemeProps) {
  const attrs = useMemo(() => themeAttributes(palette, mode), [palette, mode])
  return (
    <Theme.Provider value={attrs}>
      <div {...attrs} className={cn('bg-background text-foreground', attrs.className, className)}>{children}</div>
    </Theme.Provider>
  )
}
