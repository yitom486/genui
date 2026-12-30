import { version } from '../../packages/genui-react/package.json'

export function Brand() {
  return (
    <div className="flex items-center gap-2 font-semibold">
      <span aria-hidden className="flex h-5 items-end gap-0.5">
        <i className="h-4 w-1.5 rounded-xs bg-primary" />
        <i className="h-5 w-1.5 rounded-xs bg-foreground" />
        <i className="h-4 w-1.5 origin-bottom rotate-[-14deg] rounded-xs bg-finish" />
      </span>
      <span className="text-xl tracking-tight">GenUI</span>
      <span className="ml-1 hidden font-mono sm:inline text-xs font-normal text-muted-foreground">{version}</span>
    </div>
  )
}
