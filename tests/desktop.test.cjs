'use strict'
const { test } = require('node:test')
const { strict: assert } = require('node:assert')
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os')
const {
  configPaths,
  readAll,
  write,
  hash,
  verify,
  renderConfig,
  replaceAll,
} = require('../desktop/config.cjs')
const { Vault, Manager, api } = require('../desktop/manager.cjs')
const { downloads, platformTools } = require('../desktop/platform.cjs')
test('system-selected downloads distinguish Windows installers and macOS disk images', async (t) => {
  const dir = folder(t),
    opened = []
  const integration = platformTools(
    { openExternal: async (url) => opened.push(url) },
    dir,
    dir,
  )
  assert.equal(integration.platform, process.platform)
  assert.match(downloads.win32.codex, /get\.microsoft\.com\/installer\//)
  assert.match(downloads.win32.claude, /\/win32\/.*\/setup\//)
  assert.match(downloads.darwin.codex, /\.dmg$/)
  assert.match(downloads.darwin.claude, /\/darwin\/universal\/dmg\//)
  for (const os of ['darwin', 'win32'])
    assert.equal(downloads[os].workbuddy, 'https://www.workbuddy.cn/')
  if (downloads[process.platform]) {
    for (const id of ['codex', 'claude', 'workbuddy'])
      await integration.install(id)
    assert.deepEqual(
      opened,
      ['codex', 'claude', 'workbuddy'].map(
        (id) => downloads[process.platform][id],
      ),
    )
  }
})
const toml = require('smol-toml')
const folder = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'switch-fixture-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}
const key = 'sk-offline-test'
const claude = {
  model: 'claude-sonnet-4-6',
  models: ['claude-sonnet-4-6', 'claude-opus-4-6[1m]'],
}
for (const platform of ['win32', 'darwin']) {
  test(
    platform +
      ' preserves user data, direct Codex provider, Claude 3P and exact recovery',
    (t) => {
      const home = folder(t),
        cfg = configPaths({ home, local: path.join(home, 'local'), platform })
      const auth = path.join(home, '.codex', 'auth.json')
      write(auth, 'dummy authentication fixture')
      const beforeCodex = [
        '# local\\nmodel_provider = "old"\\nmodel="previous"\\n[model_providers.old]\\nname="provider"\\n[windows]\\nsandbox="elevated"\\n'.replaceAll(
          '\\n',
          '\n',
        ),
      ]
      write(cfg.codex[0], beforeCodex[0])
      const next = renderConfig(
        'codex',
        beforeCodex,
        { model: 'gpt-sample' },
        key,
      )
      replaceAll(cfg.codex, beforeCodex, next)
      assert.ok(verify('codex', readAll(cfg.codex), 'gpt-sample', hash(key)))
      assert.match(next[0], /# local/)
      assert.equal(
        toml.parse(next[0]).model_providers.zkee_switch_moon.base_url,
        'https://moon.zkee.ai/v1',
      )
      assert.deepEqual(
        renderConfig('codex', next, { model: 'gpt-sample' }, key),
        next,
      )
      assert.equal(toml.parse(next[0]).model_providers.old.name, 'provider')
      assert.equal(toml.parse(next[0]).windows.sandbox, 'elevated')
      assert.equal(
        fs.readFileSync(auth, 'utf8'),
        'dummy authentication fixture',
      )
      replaceAll(cfg.codex, next, beforeCodex)
      assert.deepEqual(readAll(cfg.codex), beforeCodex)
      const original = [
        null,
        '{"entries":[{"id":"cc","name":"CC Switch"}],"appliedId":"cc"}',
        null,
        '{"mcpServers":{"test":{}}}',
      ]
      original.forEach((v, i) => {
        if (v !== null) write(cfg.claude[i], v)
      })
      const output = renderConfig('claude', original, claude, key)
      replaceAll(cfg.claude, original, output)
      assert.ok(verify('claude', readAll(cfg.claude), claude.model, hash(key)))
      assert.deepEqual(JSON.parse(output[0]).inferenceModels[1], {
        name: 'claude-opus-4-6',
        supports1m: true,
      })
      assert.equal(
        JSON.parse(output[0]).inferenceGatewayBaseUrl,
        'https://moon.zkee.ai',
      )
      assert.equal(JSON.parse(output[1]).entries.length, 2)
      assert.deepEqual(JSON.parse(output[3]).mcpServers, { test: {} })
      replaceAll(cfg.claude, output, original)
      assert.deepEqual(readAll(cfg.claude), original)
    },
  )
}
const wb = {
  model: 'gpt-test',
  models: ['gpt-test', 'deepseek-chat', 'gpt-test', 'other'],
}
for (const platform of ['win32', 'darwin']) {
  test(
    platform +
      ' WorkBuddy custom directory, safe merge, visible models and exact restore',
    (t) => {
      const home = folder(t),
        options = { home, platform, local: home }
      assert.deepEqual(
        configPaths({ ...options, workbuddyHome: 'relative' }).workbuddy,
        [path.join(home, '.workbuddy', 'models.json')],
      )
      const dir = path.join(home, '自定义')
      const files = configPaths({ ...options, workbuddyHome: dir }).workbuddy
      assert.deepEqual(files, [path.join(dir, 'models.json')])
      const user = {
        id: 'other',
        url: 'https://other.invalid',
        vendor: 'old',
        apiKey: 'fixture',
        ccSwitchProviderId: 'custom',
      }
      const doc = {
        extra: { option: true },
        models: [user],
        availableModels: ['system', 'other'],
      }
      const before = ['\uFEFF' + JSON.stringify(doc)]
      write(files[0], before[0])
      const next = renderConfig('workbuddy', before, wb, key)
      const parsed = JSON.parse(next[0])
      assert.deepEqual(parsed.models[0], user)
      assert.deepEqual(parsed.extra, doc.extra)
      assert.deepEqual(parsed.availableModels, [
        'system',
        'other',
        'gpt-test',
        'deepseek-chat',
      ])
      assert.deepEqual(
        parsed.models.map((m) => m.id),
        ['other', 'gpt-test', 'deepseek-chat'],
      )
      assert.equal(parsed.models[1].url, 'https://moon.zkee.ai/v1/responses')
      assert.equal(parsed.models[1].api, 'openai-responses')
      assert.equal(parsed.models[2].url, 'https://moon.zkee.ai/v1/chat/completions')
      assert.equal(parsed.models[2].api, undefined)
      assert.equal(parsed.models[1].apiKey, key)
      assert.equal(parsed.models[1].supportsToolCall, true)
      assert.deepEqual(renderConfig('workbuddy', next, wb, key), next)
      assert.ok(verify('workbuddy', next, wb.model, hash(key)))
      assert.ok(!verify('workbuddy', next, wb.model, hash('wrong')))
      replaceAll(files, before, next)
      const switched = renderConfig('workbuddy', next, { model: 'new' }, key)
      const replaced = JSON.parse(switched[0])
      assert.deepEqual(
        replaced.models.map((m) => m.id),
        ['other', 'new'],
      )
      assert.deepEqual(replaced.availableModels, ['system', 'other', 'new'])
      assert.equal(verify('workbuddy', switched, wb.model, hash(key)), false)
      replaceAll(files, next, switched)
      replaceAll(files, switched, before)
      assert.deepEqual(readAll(files), before)
    },
  )
}
test('WorkBuddy picks the transport per model and upgrades old Chat entries on reapply', () => {
  const group = {
    model: 'gpt-5.4',
    models: ['GPT-5-Codex', 'codex-mini-latest', 'openai/gpt-5', 'deepseek-chat', 'qwen-coder', 'glm-5'],
  }
  const current = renderConfig('workbuddy', ['[]'], group, key)
  const doc = JSON.parse(current[0])
  const responseUrl = 'https://moon.zkee.ai/v1/responses'
  const chatUrl = 'https://moon.zkee.ai/v1/chat/completions'
  for (const m of doc.models.slice(0, 4)) {
    assert.equal(m.url, responseUrl)
    assert.equal(m.api, 'openai-responses')
  }
  for (const m of doc.models.slice(4)) {
    assert.equal(m.url, chatUrl)
    assert.equal(m.api, undefined)
  }
  const check = () => verify('workbuddy', [JSON.stringify(doc)], group.model, hash(key))
  assert.equal(check(), true)
  delete doc.models[1].api
  assert.equal(check(), false)
  doc.models[1].api = 'openai-responses'
  doc.models[1].url = chatUrl
  assert.equal(check(), false)
  for (const m of doc.models) {
    delete m.api
    m.url = chatUrl
  }
  assert.equal(check(), false)
  const migrated = renderConfig('workbuddy', [JSON.stringify(doc)], group, key)
  assert.deepEqual(migrated, current)
  assert.equal(verify('workbuddy', migrated, group.model, hash(key)), true)
})
test('WorkBuddy accepts empty installations and legacy arrays, then restores original bytes', (t) => {
  const home = folder(t)
  const paths = configPaths({ home, local: home, platform: 'win32' }).workbuddy
  const other = { id: 'other', name: 'My provider', custom: { keep: true } }
  for (const text of [
    '[]',
    '\uFEFF  []\r\n',
    '',
    'null',
    '{}',
    '{"models":null}',
    JSON.stringify([other]),
  ]) {
    const before = [text]
    write(paths[0], text)
    const next = renderConfig('workbuddy', readAll(paths), wb, key)
    replaceAll(paths, before, next)
    const doc = JSON.parse(next[0])
    assert.equal(doc.availableModels, undefined)
    assert.ok(verify('workbuddy', readAll(paths), wb.model, hash(key)))
    const switched = renderConfig(
      'workbuddy',
      readAll(paths),
      { model: 'new' },
      key,
    )
    replaceAll(paths, next, switched)
    assert.ok(verify('workbuddy', readAll(paths), 'new', hash(key)))
    if (text === JSON.stringify([other])) {
      assert.deepEqual(doc.models[0], other)
      assert.deepEqual(JSON.parse(switched[0]).models[0], other)
      assert.equal(doc.models.filter((m) => m.id === 'other').length, 1)
    }
    replaceAll(paths, switched, before)
    assert.deepEqual(readAll(paths), before)
  }
  assert.throws(
    () => renderConfig('workbuddy', ['[{"id":"gpt-test"}]'], wb, key),
    /workbuddy_conflict/,
  )
  assert.throws(
    () => renderConfig('claude', [null, '[]', null, null], claude, key),
    /invalid_config/,
  )
})
test('WorkBuddy no implicit allowlist, fail closed on duplicate default, invalid config or modified endpoint', () => {
  for (const allowed of [undefined, []]) {
    const initial = [JSON.stringify({ availableModels: allowed })]
    const data = JSON.parse(renderConfig('workbuddy', initial, wb, key)[0])
    assert.deepEqual(data.availableModels, allowed)
    data.models[1].url = 'https://other.invalid'
    assert.equal(
      verify('workbuddy', [JSON.stringify(data)], wb.model, hash(key)),
      false,
    )
  }
  assert.throws(
    () =>
      renderConfig('workbuddy', ['{"models":[{"id":"gpt-test"}]}'], wb, key),
    /workbuddy_conflict/,
  )
  for (const text of [
    '[null]',
    '[{}]',
    '["not a model"]',
    'false',
    '0',
    '"wrong"',
    '{',
    '{"models":{}}',
    '{"models":[null]}',
    '{"availableModels":"all"}',
  ]) {
    assert.throws(() => renderConfig('workbuddy', [text], wb, key))
  }
})
test('Moon never loads the previous vault or overwrites previous provider settings', (t) => {
  const folderPath = folder(t)
  const oldFile = path.join(folderPath, 'switch.v1')
  write(oldFile, 'previous')
  const vault = new Vault(folderPath, {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s),
    decryptString: () => assert.fail('read old vault'),
  })
  assert.equal(vault.state.secret, undefined)
  assert.equal(vault.file, path.join(folderPath, 'moon', 'switch.v1'))
  assert.equal(vault.backups, path.join(folderPath, 'moon', 'history'))
  assert.equal(fs.readFileSync(oldFile, 'utf8'), 'previous')
  const before = ['[model_providers.zkee_switch]\nname="previous"\n']
  const cfg = toml.parse(renderConfig('codex', before, wb, key)[0])
  assert.equal(cfg.model_provider, 'zkee_switch_moon')
  assert.equal(cfg.model_providers.zkee_switch.name, 'previous')
})
test('rollback on interrupted multi-file writes, invalid input and intervening edits', (t) => {
  const home = folder(t),
    files = configPaths({ home, local: home, platform: 'win32' }).claude
  const before = readAll(files),
    after = renderConfig('claude', before, claude, key)
  assert.throws(() =>
    replaceAll(files, before, after, (p, v) => {
      if (p === files[2]) throw Error('disk')
      write(p, v)
    }),
  )
  assert.deepEqual(readAll(files), before)
  write(files[1], '{}')
  assert.throws(() => replaceAll(files, before, after), /config_changed/)
  assert.deepEqual(readAll(files), [null, '{}', null, null])
  assert.throws(() =>
    renderConfig('codex', ['[broken'], { model: 'gpt-test' }, key),
  )
  assert.throws(() =>
    renderConfig('claude', [null, '[]', null, null], claude, key),
  )
})
test('only a scoped digest reaches the browser, no key in UI, secure account history and group rollback', async (t) => {
  const home = folder(t),
    paths = configPaths({ home, platform: 'win32', local: home })
  const storage = {
    isEncryptionAvailable: () => true,
    encryptString: (s) => Buffer.from(s).reverse(),
    decryptString: (buf) => buf.reverse().toString(),
  }
  const vault = new Vault(path.join(home, 'vault'), storage)
  const items = ['default', 'fast'].map((group) => ({
    model: 'gpt-test',
    label: group,
    group,
  }))
  let actual = 'default',
    user = 1,
    conflict = false
  const system = { detect: async () => ({ codex: true }), platform: 'win32' }
  const m = new Manager(
    vault,
    paths,
    system,
    async (secret, route, payload) => {
      if (route === 'state')
        return {
          user: { id: user },
          devices: [
            {
              id: 1,
              current: true,
              apps: {
                codex: { group: actual, bound: true, valid: true },
                claude: { group: '', bound: false, valid: false },
                workbuddy: { group: '', bound: false, valid: false },
              },
            },
          ],
          catalog: { codex: items, claude: [], workbuddy: [] },
        }
      if (route === 'apply') {
        assert.equal(payload.expected, actual)
        actual = payload.group
        if (conflict) {
          write(paths.codex[0], 'model="thirdparty"')
          conflict = false
        }
        return { group: items.find((r) => r.group === actual), key }
      }
    },
  )
  await m.connect('secret-fixture')
  const start = await m.configure('codex', 'default')
  assert.equal(start.status.codex.configured, true)
  assert.doesNotMatch(JSON.stringify(start), /sk-offline-test|secret-fixture/)
  await m.configure('codex', 'fast')
  const ref = m.view().backups[0].ref
  await m.configure('codex', null, ref)
  assert.equal(actual, 'default')
  conflict = true
  await assert.rejects(m.configure('codex', 'fast'), /config_changed/)
  assert.equal(actual, 'default')
  assert.equal(m.view().status.codex.configured, false)
  assert.equal(readAll(paths.codex)[0], 'model="thirdparty"')
  m.forget()
  user = 2
  await m.connect('another')
  assert.deepEqual(m.view().backups, [])
  await assert.rejects(m.configure('codex', null, ref), /wrong_backup/)
})
test('API never follows redirects, uses only the designated website and handles expired authorization', async () => {
  await assert.rejects(
    api(
      async (url, request) => {
        assert.equal(url, 'https://moon.zkee.ai/api/desktop/v1/state')
        assert.equal(request.redirect, 'error')
        assert.equal(request.credentials, 'omit')
        return new Response('', { status: 401 })
      },
      'sample',
      'state',
    ),
    /desktop_login_required/,
  )
})
