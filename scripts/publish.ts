import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GENUI_PACKAGES, releaseVersion } from './packages.js'

const checkOnly = process.argv.includes('--check')
const packages = GENUI_PACKAGES.map((name) => {
  const cwd = join(process.cwd(), 'packages', name)
  const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'))
  if (pkg.name !== '@yitom/' + name || pkg.repository.directory !== 'packages/' + name ||
      pkg.repository.url !== 'git+https://github.com/yitom486/genui.git') {
    throw new Error('Invalid package identity: ' + name)
  }
  return { cwd, pkg }
})
const [core, react] = packages
const { GITHUB_REPOSITORY, GITHUB_REF, GITHUB_EVENT_NAME, RELEASE_VERSION } = process.env
const requested = GITHUB_EVENT_NAME === 'workflow_dispatch'
  ? RELEASE_VERSION
  : GITHUB_REF?.match(/^refs\/tags\/pkg-v(.*)$/)?.[1]
const version = releaseVersion(core.pkg.version, react.pkg.version,
  react.pkg.dependencies[core.pkg.name], requested)
console.log('GenUI', version, ...packages.map(({ pkg }) => pkg.name))
if (checkOnly) process.exit(0)
if (GITHUB_REPOSITORY !== 'yitom486/genui' || !requested ||
    (GITHUB_EVENT_NAME !== 'workflow_dispatch' && GITHUB_EVENT_NAME !== 'push')) {
  throw new Error('Use the publish workflow with a matching version or release tag')
}

const registry = 'https://registry.npmjs.org/'
async function exists(name: string) {
  const response = await fetch(registry + name.replace('/', '%2f') + '/' + version, {
    signal: AbortSignal.timeout(15_000),
  })
  if (response.status === 404) return false
  if (!response.ok) throw new Error('npm registry check failed: ' + response.status)
  const meta = await response.json() as { name?: string, version?: string, repository?: {url?: string} }
  if (meta.name !== name || meta.version !== version || meta.repository?.url !== core.pkg.repository.url) {
    throw new Error('Conflicting version already published for ' + name)
  }
  return true
}

for (const { cwd, pkg } of packages) {
  if (await exists(pkg.name)) {
    console.log('Already published', pkg.name, version)
    continue
  }
  const result = spawnSync('npm', ['publish', '--access', 'public', '--provenance', '--registry', registry],
    { cwd, stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
  let visible = false
  for (let attempt = 0; attempt < 12; attempt++) {
    if (await exists(pkg.name)) { visible = true; break }
    await new Promise((resolve) => setTimeout(resolve, 5000))
  }
  if (!visible) throw new Error('Package not yet visible on npm: ' + pkg.name)
}
