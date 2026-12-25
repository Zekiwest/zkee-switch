'use strict'
const { version } = require('../package.json')
const { site, apps } = require('./manager.cjs')
const number = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
const repo =
  /^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}\/[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,99}$/
function compare(a, b) {
  if (
    typeof a !== 'string' ||
    typeof b !== 'string' ||
    !number.test(a) ||
    !number.test(b)
  )
    throw Error('bad_update')
  const left = a.split('.').map(Number),
    right = b.split('.').map(Number)
  for (let i = 0; i < 3; i++)
    if (left[i] !== right[i]) return left[i] - right[i]
  return 0
}
function releaseFor(
  policy,
  platform = process.platform,
  arch = process.arch,
  current = version,
) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy))
    throw Error('bad_update')
  const release = policy[platform]
  if (!release) return null
  const { latest, minimum = '', notes = '', universal = false } = release
  const { repository } = policy
  if (
    typeof repository !== 'string' ||
    !repo.test(repository) ||
    repository.endsWith('.git') ||
    typeof notes !== 'string' ||
    notes.length > 2000 ||
    typeof universal !== 'boolean' ||
    typeof minimum !== 'string' ||
    (minimum && compare(minimum, latest) > 0)
  )
    throw Error('bad_update')
  if (compare(current, latest) >= 0) return null
  const mandatory = !!minimum && compare(current, minimum) < 0
  let suffix
  if (platform === 'win32') suffix = 'win-x64.exe'
  else if (platform === 'darwin' && ['arm64', 'x64'].includes(arch))
    suffix = 'mac-' + (universal ? 'universal' : arch) + '.dmg'
  else throw Error('unsupported')
  // The administrator supplies a public repository name, never an executable URL.
  const file = 'Zkee-Switch-Moon-' + latest + '-' + suffix
  const url =
    'https://github.com/' +
    repository +
    '/releases/download/v' +
    latest +
    '/' +
    file
  return {
    latest,
    minimum,
    notes,
    repository,
    file,
    url,
    mandatory,
    current,
    platform,
  }
}
class UpdateGate {
  constructor(vault, fetch) {
    this.vault = vault
    this.fetch = fetch
    this.release = releaseFor(vault.state.requiredPolicy || {})
    this.lastCheck = 0
  }
  get required() {
    return !!this.release?.mandatory
  }
  get info() {
    if (!this.release) return null
    const { url, ...details } = this.release
    return details
  }
  apply(policy) {
    const next = releaseFor(policy)
    this.release = next
    const saved = next?.mandatory ? policy : undefined
    if (
      JSON.stringify(saved) !== JSON.stringify(this.vault.state.requiredPolicy)
    ) {
      this.vault.state.requiredPolicy = saved
      this.vault.persist()
    }
    this.lastCheck = Date.now()
    return this.info
  }
  async check() {
    let response
    try {
      response = await this.fetch(site + '/api/desktop/v1/version', {
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
        headers: { 'X-Zkee-Version': version },
      })
    } catch {
      throw Error('network_error')
    }
    if (response.status === 429) throw Error('rate_limit')
    if (
      !response.ok ||
      !response.headers.get('content-type')?.includes('application/json')
    )
      throw Error('server_missing')
    const body = await response.json().catch(() => null)
    const data = body?.data
    if (
      !body?.success ||
      data?.protocol !== 1 ||
      !Array.isArray(data.apps) ||
      !apps.every((id) => data.apps.includes(id))
    )
      throw Error('server_missing')
    // A pre-update API may still be serving an old response during a rolling deploy.
    if (data.updates === undefined && this.required)
      throw Error('server_missing')
    return this.apply(data.updates === undefined ? {} : data.updates)
  }
  async download(shell) {
    const url = this.release?.url
    if (!url) throw Error('bad_update')
    await shell.openExternal(url)
    return true
  }
}
module.exports = { UpdateGate, releaseFor, compare }
