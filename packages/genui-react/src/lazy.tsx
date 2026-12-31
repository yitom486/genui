import { lazy, Suspense, type ComponentType } from 'react'
import type { GenUiDefinitions, GenUiLibrary } from '@yitom/genui-core'
import { createGenUiCatalog, type GenUiRenderers } from './library.js'

export type GenUiLoaders<D extends GenUiDefinitions> = {
  [K in keyof D]: () => Promise<{ default: GenUiRenderers<D>[K] }>
}

function asLazyComponent<P extends object>(load: () => Promise<{ default: ComponentType<P> }>): ComponentType<P> {
  return lazy(load)
}

/** Create once per host configuration. Only registered and validated elements reach Suspense. */
export function createLazyGenUiCatalog<const D extends GenUiDefinitions>(
  library: GenUiLibrary<D>,
  loaders: NoInfer<GenUiLoaders<D>>,
) {
  type Name = keyof D & string
  const warmups = new Map<Name, () => Promise<unknown>>()
  const renderers = {} as GenUiRenderers<D>

  function bind<K extends Name>(name: K) {
    if (!Object.hasOwn(loaders, name) || typeof loaders[name] !== 'function') {
      throw new Error('Missing loader: ' + name)
    }
    const load = loaders[name]
    let pending: Promise<{ default: GenUiRenderers<D>[K] }> | undefined
    function resolve() {
      return pending ??= Promise.resolve().then(load).catch(error => {
        pending = undefined
        throw error
      })
    }
    warmups.set(name, resolve)
    const Renderer = asLazyComponent(resolve)
    renderers[name] = function Extension(context) {
      return (
        <Suspense fallback={<span role="status" className="text-xs text-muted-foreground">正在加载 {name}…</span>}>
          <Renderer {...context} />
        </Suspense>
      )
    }
  }
  for (const name in library.definitions) {
    if (Object.hasOwn(library.definitions, name)) bind(name)
  }
  return {
    catalog: createGenUiCatalog(library, renderers),
    async preload(name: Name): Promise<void> {
      const load = warmups.get(name)
      if (!load) throw new Error('Unregistered component: ' + name)
      await load()
    },
  }
}
