export const GENUI_PACKAGES = ['genui-core', 'genui-react'] as const

// npm may accept a release several minutes before it becomes publicly readable.
// Poll the registry, never repeat npm publish while waiting for propagation.
export async function waitForPackage(name: string, exists: (name: string) => Promise<boolean>) {
  const deadline = Date.now() + 10 * 60_000
  while (!(await exists(name))) {
    const remaining = deadline - Date.now()
    if (remaining <= 0) throw new Error('npm accepted the release but it is not yet visible: ' + name)
    await new Promise(resolve => setTimeout(resolve, Math.min(10_000, remaining)))
  }
}

export function releaseVersion(core: string, react: string, dependency: string, requested?: string) {
  if (!/^\d+\.\d+\.\d+$/.test(core) || core !== react || dependency !== '^' + core) {
    throw new Error('GenUI versions and the React dependency on core must match')
  }
  if (requested !== undefined && requested !== core) {
    throw new Error('Requested release differs from package.json')
  }
  return core
}
