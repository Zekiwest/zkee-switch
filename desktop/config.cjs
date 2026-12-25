'use strict'
// Direct provider and Claude 3P file format adapted from CC Switch v3.20.4.
// Never open or modify Codex auth.json. Use an independent provider and UUID.
const fs = require('node:fs')
const path = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const { isDeepStrictEqual } = require('node:util')
const toml = require('smol-toml')
const {
  profileId,
  site: endpoint,
  provider,
  id: environment,
} = require('./environment.json')
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

function configPaths({ home, local, platform, codexHome, workbuddyHome }) {
  const root =
    platform === 'darwin'
      ? path.join(home, 'Library', 'Application Support')
      : local
  if (!root || !path.isAbsolute(root)) throw Error('profile_path')
  const three = path.join(root, 'Claude-3p'),
    lib = path.join(three, 'configLibrary')
  return {
    codex: [
      path.join(
        codexHome && path.isAbsolute(codexHome)
          ? codexHome
          : path.join(home, '.codex'),
        'config.toml',
      ),
    ],
    workbuddy: [
      path.join(
        workbuddyHome && path.isAbsolute(workbuddyHome)
          ? workbuddyHome
          : path.join(home, '.workbuddy'),
        'models.json',
      ),
    ],
    claude: [
      path.join(lib, profileId + '.json'),
      path.join(lib, '_meta.json'),
      path.join(three, 'claude_desktop_config.json'),
      path.join(root, 'Claude', 'claude_desktop_config.json'),
    ],
  }
}
function readText(file) {
  try {
    const st = fs.lstatSync(file)
    if (!st.isFile() || st.isSymbolicLink() || st.size > 4 * 1024 * 1024)
      throw Error('unsafe_config')
    const buf = fs.readFileSync(file)
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      buf,
    )
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}
function write(file, text) {
  if (text === null) {
    try {
      fs.unlinkSync(file)
    } catch (e) {
      if (e.code !== 'ENOENT') throw e
    }
    return
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const temp = file + '.' + randomUUID() + '.tmp'
  fs.writeFileSync(temp, text, { mode: 0o600, flag: 'wx', flush: true })
  try {
    fs.renameSync(temp, file)
  } catch (e) {
    fs.rmSync(temp, { force: true })
    throw e
  }
}
function parseJsonValue(text) {
  try {
    return JSON.parse(text?.replace(/^\uFEFF/, '').trim() || '{}')
  } catch {
    throw Error('invalid_config')
  }
}
function parseJson(text) {
  const v = parseJsonValue(text)
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw Error('invalid_config')
  return v
}
function asToml(text) {
  return toml.parse((text || '').replace(/^\uFEFF/, ''), {
    integersAsBigInt: 'asNeeded',
  })
}
function readAll(paths) {
  return paths.map(readText)
}
// Preserve comments and spacing on standard TOML. For dotted keys, multiline
// strings and other layouts never rely on a textual guess: verify against
// the full parsed document, falling back to a complete serialization.
function formatCodex(text, doc) {
  const canonical = toml.stringify(doc)
  if (!text) return canonical
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  let end = lines.findIndex((l) => l.trimStart().startsWith('['))
  if (end === -1) end = lines.length
  for (const key of ['model', 'model_provider']) {
    const found = lines.findIndex(
      (line, n) => n < end && new RegExp('^\\s*' + key + '\\s*=').test(line),
    )
    const assignment = key + ' = ' + JSON.stringify(doc[key])
    if (found < 0) {
      lines.splice(end++, 0, assignment)
      continue
    }
    const m = lines[found].match(
      /^(\s*[\w_]+\s*=\s*)(?:"(?:\\.|[^"\\])*"|'[^']*')(\s*(?:#.*)?)$/,
    )
    if (!m) return canonical
    lines[found] = m[1] + JSON.stringify(doc[key]) + m[2]
  }
  const start = lines.findIndex(
    (l) => l.trim() === '[model_providers.' + provider + ']',
  )
  if (start >= 0) {
    let stop = start + 1
    while (stop < lines.length && !lines[stop].trimStart().startsWith('[')) {
      if (lines[stop].trimStart().startsWith('#')) break
      stop++
    }
    lines.splice(start, stop - start)
  }
  const candidate =
    lines.join(eol).trimEnd() +
    eol +
    eol +
    '[model_providers.' +
    provider +
    ']' +
    eol +
    toml.stringify(doc.model_providers[provider]).replace(/\n/g, eol) +
    eol
  try {
    if (isDeepStrictEqual(asToml(candidate), asToml(canonical)))
      return candidate
  } catch {}
  return canonical
}
// WorkBuddy selects its request/stream codec from api, not from the URL.
// Each model has its own transport, even in a mixed provider group.
function workbuddyTarget(model) {
  if (/^(?:openai\/)?(?:gpt-|codex(?:-|$))/i.test(model)) {
    return { api: 'openai-responses', url: endpoint + '/v1/responses' }
  }
  return { url: endpoint + '/v1/chat/completions' }
}
function workbuddyDocument(text) {
  // WorkBuddy also initializes models.json as [] and accepts legacy model
  // arrays. Only normalize the in-memory copy; backups retain the exact input.
  const value = parseJsonValue(text)
  const doc = Array.isArray(value) ? { models: value } : (value ?? {})
  if (typeof doc !== 'object') throw Error('invalid_config')
  doc.models ??= []
  if (
    !Array.isArray(doc.models) ||
    doc.models.some((m) => !m || typeof m.id !== 'string' || !m.id.trim()) ||
    (doc.availableModels != null && !Array.isArray(doc.availableModels))
  )
    throw Error('invalid_config')
  return doc
}
function renderWorkbuddy(text, group, key) {
  const doc = workbuddyDocument(text)
  const old = new Set(
    doc.models.filter((m) => m.zkeeSwitch === environment).map((m) => m.id),
  )
  const keep = doc.models.filter((m) => m.zkeeSwitch !== environment)
  const occupied = new Set(keep.map((m) => m.id.trim()))
  if (occupied.has(group.model)) throw Error('workbuddy_conflict')
  // Respect other providers. A duplicate secondary model can safely be skipped.
  const ids = [...new Set([group.model, ...(group.models || [])])].filter(
    (id) => !occupied.has(id),
  )
  if (
    ids.some((id) => typeof id !== 'string' || !id.trim() || id.trim() !== id)
  )
    throw Error('invalid_config')
  doc.models = [
    ...keep,
    ...ids.map((id) => ({
      id,
      name: 'Zkee',
      vendor: 'Zkee',
      ...workbuddyTarget(id),
      apiKey: key,
      supportsToolCall: true,
      zkeeSwitch: environment,
    })),
  ]
  if (doc.availableModels?.length) {
    doc.availableModels = doc.availableModels.filter(
      (id) => !old.has(id) || ids.includes(id) || occupied.has(id),
    )
    for (const id of ids)
      if (!doc.availableModels.includes(id)) doc.availableModels.push(id)
  }
  return [JSON.stringify(doc, null, 2) + '\n']
}
function renderConfig(id, before, group, key) {
  if (!key || typeof key !== 'string' || !group?.model)
    throw Error('missing_config')
  if (id === 'codex') {
    const doc = asToml(before[0])
    doc.model_providers ??= {}
    if (
      typeof doc.model_providers !== 'object' ||
      Array.isArray(doc.model_providers)
    )
      throw Error('invalid_config')
    doc.model_provider = provider
    doc.model = group.model
    doc.model_providers[provider] = {
      name: 'Zkee Moon',
      base_url: endpoint + '/v1',
      wire_api: 'responses',
      requires_openai_auth: false,
      experimental_bearer_token: key,
    }
    const next = formatCodex(before[0], doc)
    if (
      asToml(next).model_providers[provider]?.experimental_bearer_token !== key
    )
      throw Error('invalid_config')
    return [next]
  }
  if (id === 'workbuddy') return renderWorkbuddy(before[0], group, key)
  if (id !== 'claude') throw Error('invalid_app')
  const [, meta, third, normal] = before.map(parseJson)
  const models = Array.from(
    new Set([group.model, ...(group.models || [])]),
  ).map((m) =>
    /\[1m\]$/i.test(m) ? { name: m.slice(0, -4), supports1m: true } : m,
  )
  const profile = {
    inferenceProvider: 'gateway',
    inferenceGatewayBaseUrl: endpoint,
    inferenceGatewayApiKey: key,
    inferenceGatewayAuthScheme: 'bearer',
    inferenceModels: models,
    disableDeploymentModeChooser: true,
  }
  if (meta.entries != null && !Array.isArray(meta.entries))
    throw Error('invalid_config')
  meta.entries = [
    ...(meta.entries || []).filter((it) => it?.id !== profileId),
    { id: profileId, name: 'Zkee Switch Moon' },
  ]
  meta.appliedId = profileId
  third.deploymentMode = normal.deploymentMode = '3p'
  return [profile, meta, third, normal].map(
    (obj) => JSON.stringify(obj, null, 2) + '\n',
  )
}
function verify(id, files, model, expectedKeyDigest) {
  try {
    if (!expectedKeyDigest) return false
    if (id === 'codex') {
      const doc = asToml(files[0]),
        p = doc.model_providers?.[provider]
      return (
        doc.model_provider === provider &&
        doc.model === model &&
        p?.base_url === endpoint + '/v1' &&
        p.wire_api === 'responses' &&
        p.requires_openai_auth === false &&
        hash(p.experimental_bearer_token) === expectedKeyDigest
      )
    }
    if (id === 'workbuddy') {
      const doc = workbuddyDocument(files[0])
      const managed = doc.models.filter((m) => m.zkeeSwitch === environment)
      return (
        managed.some((m) => m.id === model) &&
        managed.every((m) => {
          const target = workbuddyTarget(m.id)
          return (
            m.url === target.url &&
            m.api === target.api &&
            !m.useCustomProtocol &&
            m.supportsToolCall === true &&
            hash(m.apiKey) === expectedKeyDigest &&
            doc.models.filter((other) => other.id === m.id).length === 1 &&
            (!doc.availableModels?.length ||
              doc.availableModels.includes(m.id))
          )
        })
      )
    }
    if (id !== 'claude') return false
    const [p, meta, third, normal] = files.map(parseJson)
    const first = p.inferenceModels?.[0]
    return (
      normal.deploymentMode === '3p' &&
      third.deploymentMode === '3p' &&
      meta.appliedId === profileId &&
      p.inferenceGatewayBaseUrl === endpoint &&
      p.inferenceProvider === 'gateway' &&
      p.inferenceGatewayAuthScheme === 'bearer' &&
      (first?.name || first) === model.replace(/\[1m\]$/i, '') &&
      hash(p.inferenceGatewayApiKey) === expectedKeyDigest
    )
  } catch {
    return false
  }
}
function replaceAll(paths, before, after, writer = write) {
  if (paths.length !== before.length || paths.length !== after.length)
    throw Error('wrong_backup')
  const changed = []
  try {
    for (const [i, p] of paths.entries()) {
      if (readText(p) !== before[i]) throw Error('config_changed')
      if (before[i] === after[i]) continue
      writer(p, after[i])
      changed.push(i)
    }
  } catch (err) {
    let failed = false
    for (const i of changed.reverse())
      try {
        if (readText(paths[i]) !== after[i]) {
          failed = true
          continue
        }
        write(paths[i], before[i])
      } catch {
        failed = true
      }
    if (failed) throw Error('restore_required')
    throw err
  }
}
module.exports = {
  configPaths,
  endpoint,
  hash,
  readText,
  readAll,
  write,
  renderConfig,
  workbuddyTarget,
  verify,
  replaceAll,
  profileId,
}
