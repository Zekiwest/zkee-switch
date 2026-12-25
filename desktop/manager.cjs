'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { randomBytes, randomUUID } = require('node:crypto')
const {
  readAll,
  write,
  verify,
  renderConfig,
  workbuddyTarget,
  replaceAll,
  hash,
} = require('./config.cjs')
const { version } = require('../package.json')
const labels = { codex: 'Codex', claude: 'Claude', workbuddy: 'WorkBuddy' }
const apps = Object.keys(labels)
const random = () => randomBytes(32).toString('hex')
const { site, id: environment } = require('./environment.json')
function checkedState(data) {
  if (
    !data?.devices?.some((d) => d.current) ||
    apps.some(
      (id) =>
        !Array.isArray(data.catalog?.[id]) ||
        data.devices.some((d) => !d.apps?.[id]),
    )
  )
    throw Error('server_missing')
  return data
}

class Vault {
  constructor(directory, storage) {
    this.storage = storage
    this.file = path.join(directory, environment, 'switch.v1')
    this.backups = path.join(directory, environment, 'history')
    this.state = this.read(this.file) || {
      installation: random(),
      accounts: {},
      prefs: {
        amounts: true,
        autoLaunch: false,
        safeLaunch: true,
        notify: true,
      },
    }
    this.state.prefs.dark ??= false
    if (!fs.existsSync(this.file)) this.persist()
  }
  read(file) {
    if (!fs.existsSync(file)) return null
    return JSON.parse(this.storage.decryptString(fs.readFileSync(file)))
  }
  save(file, data) {
    if (!this.storage.isEncryptionAvailable()) throw Error('vault_locked')
    write(file, this.storage.encryptString(JSON.stringify(data)))
  }
  persist() {
    this.save(this.file, this.state)
  }
  saveHistory(id, snapshot) {
    this.save(path.join(this.backups, id), snapshot)
  }
  history(id) {
    return this.read(path.join(this.backups, id))
  }
}
async function api(fetch, secret, route, payload) {
  let response
  try {
    response = await fetch(site + '/api/desktop/v1/' + route, {
      method: payload ? 'POST' : 'GET',
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
      headers: {
        'Content-Type': 'application/json',
        'X-Zkee-Version': version,
        Authorization: 'Bearer zkd_' + secret,
      },
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(18000),
    })
  } catch {
    throw Error('network_error')
  }
  if (response.status === 401) throw Error('desktop_login_required')
  if (response.status === 429) throw Error('rate_limit')
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('server_missing')
  const result = await response.json()
  if (response.status === 426 && result.code === 'desktop_update_required')
    throw Object.assign(Error('desktop_update_required'), {
      updates: result.updates,
    })
  if (!response.ok || !result.success)
    throw Error(result.code || 'server_error')
  return result.data
}
class Manager {
  constructor(vault, paths, system, request) {
    this.vault = vault
    this.paths = paths
    this.system = system
    this.request = request
    this.remote = null
    this.installed = {}
  }
  get state() {
    return this.vault.state
  }
  get account() {
    const id = this.remote?.user.id
    if (!Number.isSafeInteger(id) || id <= 0)
      throw Error('desktop_login_required')
    return (this.state.accounts[id] ??= { bindings: {}, backups: [], log: [] })
  }
  async call(route, data) {
    if (!this.state.secret) throw Error('desktop_login_required')
    try {
      return await this.request(this.state.secret, route, data)
    } catch (e) {
      if (e.message === 'desktop_login_required') this.forget()
      throw e
    }
  }
  forget() {
    this.remote = null
    delete this.state.secret
    this.vault.persist()
  }
  log(id, title, detail = '') {
    const log = this.account.log
    log.unshift({ id, title, detail, time: Date.now() })
    log.length = Math.min(log.length, 80)
    this.vault.persist()
  }
  async connect(secret) {
    const data = await this.request(secret, 'state')
    this.remote = checkedState(data)
    this.state.secret = secret
    this.log('auth', '已登录 Zkee', '已同步应用分组与设备授权')
    this.installed = await this.system.detect()
    return this.view()
  }
  async refresh() {
    if (!this.state.secret) return this.view()
    const [remote, installed] = await Promise.all([
      this.call('state'),
      this.system.detect(),
    ])
    this.remote = checkedState(remote)
    this.installed = installed
    return this.view()
  }
  get device() {
    const d = this.remote?.devices.find((x) => x.current)
    if (!d) throw Error('desktop_login_required')
    return d
  }
  check(id) {
    const d = this.device.apps[id],
      binding = this.account.bindings[id]
    const rows = this.remote.catalog[id],
      g = rows.find((row) => row.group === d.group)
    let configured = false,
      invalid = false
    if (
      binding &&
      d.valid &&
      g &&
      binding.group === d.group &&
      binding.model === g.model
    ) {
      try {
        configured = verify(
          id,
          readAll(this.paths[id]),
          g.model,
          binding.digest,
        )
      } catch {
        invalid = true
      }
    }
    return {
      installed: !!this.installed[id],
      configured,
      invalid,
      blocked: d.bound && !d.valid,
      group: g?.group || '',
      bound: d.bound,
      unavailable: d.bound && !g,
    }
  }
  view() {
    const base = { platform: this.system.platform, prefs: this.state.prefs }
    if (!this.remote) return base
    const status = Object.fromEntries(apps.map((id) => [id, this.check(id)]))
    const rows = this.remote.catalog.workbuddy
    const selected =
      rows.find((row) => row.group === status.workbuddy.group) || rows[0]
    if (selected) status.workbuddy.endpoint = workbuddyTarget(selected.model).url
    return {
      ...base,
      ...this.remote,
      status,
      log: this.account.log,
      backups: this.account.backups,
    }
  }
  selected(id, name) {
    if (!apps.includes(id)) throw Error('invalid_app')
    const g = this.remote.catalog[id].find((item) => item.group === name)
    if (!g) throw Error('desktop_group_unavailable')
    return g
  }
  async setGroup(id, group) {
    const current = this.device.apps[id]
    const data = await this.call('apply', {
      app: id,
      group: group.group,
      model: group.model,
      expected: current.group,
    })
    current.group = data.group.group
    current.valid = true
    current.bound = true
    if (!data.key || typeof data.key !== 'string')
      throw Error('desktop_key_unavailable')
    return {
      group: data.group,
      key: data.key.startsWith('sk-') ? data.key : 'sk-' + data.key,
    }
  }
  saveBefore(id, files, label) {
    const binding = this.account.bindings[id]
    const managed = binding && verify(id, files, binding.model, binding.digest)
    const ref = randomUUID()
    const record = {
      id,
      ref,
      time: Date.now(),
      label,
      group: managed ? binding.group : null,
      model: managed ? binding.model : null,
      empty: files.every((x) => x === null),
    }
    this.vault.saveHistory(ref, { paths: this.paths[id], files })
    this.account.backups.unshift(record)
    this.vault.persist()
    return record
  }
  async configure(id, name, restoreRef = null) {
    if (!apps.includes(id)) throw Error('invalid_app')
    const a = this.account,
      paths = this.paths[id],
      before = readAll(paths)
    const record = restoreRef
      ? a.backups.find((b) => b.ref === restoreRef && b.id === id)
      : null
    if (restoreRef && !record) throw Error('wrong_backup')
    const snapshot = record ? this.vault.history(record.ref) : null
    if (
      record &&
      (!snapshot || JSON.stringify(snapshot.paths) !== JSON.stringify(paths))
    )
      throw Error('wrong_backup')
    const requested = record ? record.group : name
    const selected = requested ? this.selected(id, requested) : null
    if (!record && !selected) throw Error('desktop_group_unavailable')
    const previous = this.device.apps[id].group
    const previousGroup = this.remote.catalog[id].find(
      (g) => g.group === previous,
    )
    const installed = !!this.installed[id]
    if (!installed && !record) {
      await this.setGroup(id, selected)
      this.log('group', '已预选分组', selected.label)
      return this.view()
    }
    // Parse existing files before any remote change. A malformed config stays intact.
    if (selected) {
      try {
        renderConfig(id, snapshot?.files || before, selected, 'validation')
      } catch (err) {
        if (id === 'workbuddy' && err.message === 'invalid_config')
          throw Error('workbuddy_invalid_config')
        throw err
      }
    }
    this.saveBefore(
      id,
      before,
      record ? '恢复操作前' : a.bindings[id] ? '更新配置前' : '首次接入前',
    )
    const oldBinding = a.bindings[id]
    let result,
      committed = false,
      after
    try {
      if (selected) result = await this.setGroup(id, selected)
      after = selected
        ? renderConfig(id, snapshot?.files || before, result.group, result.key)
        : snapshot.files
      replaceAll(paths, before, after)
      committed = true
      if (selected) {
        const binding = {
          group: result.group.group,
          model: result.group.model,
          digest: hash(result.key),
        }
        if (!verify(id, readAll(paths), binding.model, binding.digest))
          throw Error('verify_failed')
        a.bindings[id] = binding
      } else delete a.bindings[id]
      this.log(
        record ? 'backup' : 'setup',
        labels[id] + (record ? ' 已恢复配置' : ' 配置已更新'),
        selected?.label || '原有配置',
      )
    } catch (e) {
      a.bindings[id] = oldBinding
      let failed = false
      if (committed)
        try {
          replaceAll(paths, after, before)
        } catch {
          failed = true
        }
      if (result && previous !== requested) {
        if (previousGroup)
          try {
            await this.setGroup(id, previousGroup)
          } catch {
            failed = true
          }
        else failed = true
      }
      if (failed) throw Error('restore_required')
      throw e
    }
    return this.view()
  }
  async launch(id) {
    if (!apps.includes(id)) throw Error('invalid_app')
    if (this.state.prefs.safeLaunch) await this.refresh()
    if (!this.check(id).configured) throw Error('verify_failed')
    await this.system.launch(id)
    this.log('start', '已请求启动 ' + labels[id], this.device.apps[id].group)
    return this.view()
  }
  async remove(id) {
    if (!this.remote.devices.some((d) => d.id === id))
      throw Error('desktop_unavailable')
    await this.call('revoke', { id })
    if (this.device.id === id) {
      this.account.bindings = {}
      this.forget()
      return this.view()
    }
    return this.refresh()
  }
}
module.exports = { Manager, Vault, api, site, random, apps }
