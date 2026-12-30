import { createElement, type ComponentType } from 'react'
import type { GenUiDefinitions, GenUiLibrary, GenUiPropsOf } from '@yitom/genui-core'
import type { GenUiCatalog, GenUiComponentProps } from './gen-ui/gen-ui-types.js'

export type GenUiRenderers<D extends GenUiDefinitions> = {
  [K in keyof D]: ComponentType<Omit<GenUiComponentProps, 'props'> & { props: GenUiPropsOf<D[K]> }>
}

/** A typed extension of the regular catalog. Invalid model input only affects that component. */
export function createGenUiCatalog<const D extends GenUiDefinitions>(
  library: GenUiLibrary<D>,
  renderers: NoInfer<GenUiRenderers<D>>,
): GenUiCatalog {
  const catalog: GenUiCatalog = {}
  function bind<K extends keyof D & string>(type: K) {
    if (!Object.hasOwn(renderers, type) || !renderers[type]) throw new Error('Missing renderer: ' + type)
    const Renderer = renderers[type]
    return function ValidatedComponent({ props, ...context }: GenUiComponentProps) {
      const values = library.resolveProps(type, props, context.runtime.resolvedState)
      if (!values) {
        return (
          <>
            <span role="status" className="text-xs text-muted-foreground">{type} 参数不完整或类型不匹配</span>
            {context.children}
          </>
        )
      }
      return createElement(Renderer, { ...context, props: values })
    }
  }
  for (const type in library.definitions) {
    if (Object.hasOwn(library.definitions, type)) catalog[type] = bind(type)
  }
  return catalog
}
