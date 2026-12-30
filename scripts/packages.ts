export const GENUI_PACKAGES = ['genui-core', 'genui-react'] as const

export function releaseVersion(core: string, react: string, dependency: string, requested?: string) {
  if (!/^\d+\.\d+\.\d+$/.test(core) || core !== react || dependency !== '^' + core) {
    throw new Error('GenUI versions and the React dependency on core must match')
  }
  if (requested !== undefined && requested !== core) {
    throw new Error('Requested release differs from package.json')
  }
  return core
}
