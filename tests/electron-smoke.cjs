// Run as an Electron main process, never inside a real user profile.
const { app, BrowserWindow, shell } = require('electron')
const { version } = require('../package.json')
let updates = {},
  external = ''
shell.openExternal = async (url) => {
  external = url
}
const fs = require('node:fs'),
  path = require('node:path'),
  os = require('node:os'),
  assert = require('node:assert/strict')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-smoke-'))
const base = path.join(tmp, 'user')
fs.mkdirSync(base)
app.setPath('home', tmp)
app.setPath('userData', base)
app.setPath('sessionData', base)
process.env.WORKBUDDY_CONFIG_DIR = path.join(tmp, 'workbuddy')
const workfile = path.join(process.env.WORKBUDDY_CONFIG_DIR, 'models.json')
fs.mkdirSync(process.env.WORKBUDDY_CONFIG_DIR)
fs.writeFileSync(workfile, '[]')
process.env.CODEX_HOME = path.join(tmp, 'codex')
process.env.LOCALAPPDATA = path.join(tmp, 'local')
const platform = require('../desktop/platform.cjs')
const server = require('../desktop/manager.cjs')
let launched = '',
  digest = '',
  group = 'standard',
  installed = { codex: true, claude: false, workbuddy: true },
  failed = false
platform.platformTools = () => ({
  platform: process.platform,
  detect: async () => installed,
  launch: async (id) => {
    launched = id
  },
  install: async () => {
    installed.claude = true
  },
})
const cg = [
  { group: 'standard', label: 'GPT <标准>', model: 'gpt-test', ratio: 1 },
  { group: 'cheap', label: 'GPT 经济组', model: 'gpt-mini', ratio: 0.5 },
]
const ag = [
  { group: 'default', label: 'Claude', model: 'claude-sonnet-4-6', ratio: 1 },
]
const wg = [
  {
    group: 'chat',
    label: '通用组',
    model: 'gpt-4o',
    models: ['gpt-4o', 'deepseek-chat'],
    ratio: 1,
  },
  { group: 'alt', label: '轻量组', model: 'qwen-turbo', ratio: 0.5 },
]
let workgroup = 'chat'
server.api = async (fetch, secret, route, data) => {
  assert.equal(require('../desktop/config.cjs').hash(secret), digest)
  if (route === 'state')
    return {
      user: { id: 1, username: 'workspace', quota: 300, unit: 500000 },
      catalog: { codex: cg, claude: ag, workbuddy: wg },
      today: [],
      week: [],
      usage_available: true,
      devices: [
        {
          id: 1,
          current: true,
          platform: process.platform,
          apps: {
            codex: { bound: true, valid: true, group },
            claude: { bound: true, valid: true, group: 'default' },
            workbuddy: { bound: true, valid: true, group: workgroup },
          },
        },
      ],
    }
  if (route === 'apply') {
    if (data.app === 'codex') group = data.group
    if (data.app === 'workbuddy') {
      assert.equal(data.expected, workgroup)
      workgroup = data.group
    }
    return {
      key: 'offline-fixture-' + data.app,
      group: { codex: cg, claude: ag, workbuddy: wg }[data.app].find(
        (g) => g.group === data.group,
      ),
    }
  }
  return true
}
app.on('session-created', (s) => {
  s.protocol.handle('https', async (req) => {
    if (req.url === 'https://moon.zkee.ai/api/desktop/v1/version')
      return Response.json({
        success: true,
        data: { protocol: 1, apps: ['codex', 'claude', 'workbuddy'], updates },
      })
    if (process.env.SWITCH_WEB_TEST_DIST) {
      const u = new URL(req.url)
      if (u.origin !== 'https://moon.zkee.ai')
        return new Response('blocked', { status: 403 })
      if (u.pathname.startsWith('/api/')) {
        const now = Math.floor(Date.now() / 1000)
        const user = {
          id: 1,
          username: 'workspace',
          display_name: 'Workspace',
          role: 1,
          status: 1,
          quota: 300,
          group: 'default',
        }
        const responses = {
          '/api/status': {
            setup: true,
            system_name: 'Zkee',
            quota_per_unit: 500000,
            password_login: true,
          },
          '/api/setup': { status: true, root_init: true },
          '/api/user/auth/refresh': {
            user,
            access_token: 'local-only',
            token_type: 'Bearer',
            access_expires_at: now + 900,
            session: {
              sid: 'test',
              current: true,
              login_method: 'password',
              ip: '127.0.0.1',
              user_agent: 'fixture',
              created_at: now,
              last_active_at: now,
              expires_at: now + 86400,
            },
          },
          '/api/user/self': user,
          '/api/desktop/v1/authorize': { authorized: true },
        }
        if (u.pathname === '/api/desktop/v1/authorize') {
          const payload = await req.json()
          assert.equal(payload.digest, digest)
          assert.equal(payload.platform, process.platform)
          assert.equal(payload.version, version)
          assert.equal(req.headers.get('authorization'), 'Bearer local-only')
        }
        return Response.json({
          success: true,
          data: responses[u.pathname] || {},
          message: '',
        })
      }
      const dir = path.resolve(process.env.SWITCH_WEB_TEST_DIST)
      let file = path.join(dir, u.pathname)
      if (!file.startsWith(dir + path.sep))
        return new Response('not found', { status: 404 })
      if (!fs.existsSync(file)) file = path.join(dir, 'index.html')
      const mime = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript',
        '.css': 'text/css',
        '.woff2': 'font/woff2',
        '.png': 'image/png',
        '.svg': 'image/svg+xml',
      }
      return new Response(fs.readFileSync(file), {
        headers: {
          'Content-Type':
            mime[path.extname(file)] || 'application/octet-stream',
        },
      })
    }
    if (req.url !== 'https://moon.zkee.ai/desktop-connect')
      return new Response('blocked', { status: 403 })
    return new Response(
      '<!doctype html><title>Offline fixture</title><p>授权</p>',
      { headers: { 'content-type': 'text/html;charset=utf-8' } },
    )
  })
})
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const poll = async (query, label) => {
  for (let i = 0; i < 150; i++) {
    const result = await query()
    if (result) return result
    await sleep(100)
  }
  throw Error('Timed out at ' + label)
}
BrowserWindow.prototype.show = function () {}
require('../desktop/main.cjs')
app.whenReady().then(async () => {
  const win = await poll(() => BrowserWindow.getAllWindows()[0], 'main window')
  const js = (src) => win.webContents.executeJavaScript(src)
  const visible = async (label) =>
    poll(
      () => js(`document.body?.innerText.includes(${JSON.stringify(label)})`),
      label,
    )
  const click = (action) =>
    js(
      `Array.from(document.querySelectorAll('button')).filter(b=>b.dataset.action===${JSON.stringify(action)} && b.offsetWidth).at(-1).click()`,
    )
  try {
    await visible('使用 Zkee 账号登录')
    await visible('Moon 测试环境')
    updates = {
      repository: 'example/switch',
      [process.platform]: {
        latest: '0.4.0',
        minimum: '0.4.0',
        notes: '测试强制更新',
      },
    }
    await click('login')
    await visible('请更新后继续使用')
    assert.equal(
      await js("document.querySelector('#modal [data-action=close]')===null"),
      true,
    )
    assert.equal(
      await js(
        "(async()=>{const r=await window.switchApp.run('view');return r.error})()",
      ),
      'desktop_update_required',
    )
    await click('downloadUpdate')
    await visible('已在浏览器打开下载链接')
    assert.equal(
      external,
      'https://github.com/example/switch/releases/download/v0.4.0/Zkee-Switch-Moon-0.4.0-' +
        (process.platform === 'win32'
          ? 'win-x64.exe'
          : 'mac-' + process.arch + '.dmg'),
    )
    updates = {}
    await click('checkUpdates')
    await visible('使用 Zkee 账号登录')
    await click('pref:dark')
    await poll(
      () => js("document.documentElement.dataset.theme==='dark'"),
      'dark login',
    )
    const reload = new Promise((ok) =>
      win.webContents.once('did-finish-load', ok),
    )
    win.reload()
    await reload
    await visible('使用 Zkee 账号登录')
    assert.equal(await js('document.documentElement.dataset.theme'), 'dark')
    await click('login')
    const auth = await poll(
      () =>
        BrowserWindow.getAllWindows().find(
          (w) =>
            w !== win &&
            w.webContents
              .getURL()
              .startsWith('https://moon.zkee.ai/desktop-connect'),
        ),
      'auth window',
    )
    if (process.env.SWITCH_WEB_TEST_DIST) {
      try {
        await poll(
          () =>
            auth.webContents.executeJavaScript(
              '!!document.querySelector("section button")',
            ),
          'React consent',
        )
      } catch (e) {
        console.log(
          auth.webContents.getURL(),
          await auth.webContents.executeJavaScript(
            'document.body.innerText.slice(-300)',
          ),
        )
        throw e
      }
      console.log(
        await auth.webContents.executeJavaScript(
          'document.body.innerText.slice(0,180)',
        ),
      )
    } else
      await poll(
        () => auth.webContents.getTitle() === 'Offline fixture',
        'fixture',
      )
    const req = await auth.webContents.executeJavaScript(
      'window.zkeeConnect.device()',
    )
    assert.equal(req.installation.length, 64)
    digest = req.digest
    if (process.env.SWITCH_WEB_TEST_DIST)
      await auth.webContents.executeJavaScript(
        'document.querySelector("section button").click()',
      )
    else
      await auth.webContents
        .executeJavaScript('window.zkeeConnect.finish()')
        .catch(() => {})
    await visible('GPT <标准>')
    await click('nav:settings')
    updates = {
      repository: 'example/switch',
      [process.platform]: { latest: '0.4.1', notes: '测试可选更新' },
    }
    await click('checkUpdates')
    await visible('发现新版本')
    await click('close')
    updates = {}
    await click('nav:home')
    await click('setup:codex')
    await visible('配置完成')
    assert.ok(fs.existsSync(path.join(tmp, 'codex', 'config.toml')))
    await click('close')
    await click('group:codex')
    await click('pick:codex:1')
    await click('apply:codex')
    await visible('配置完成')
    await click('launch:codex')
    await poll(() => launched === 'codex', 'launch')
    assert.equal(group, 'cheap')
    await visible('已请求启动 Codex')
    await click('install:claude')
    await visible('请完成官方安装')
    await click('check:claude')
    await visible('配置完成')
    assert.ok(
      fs.existsSync(
        path.join(
          process.platform === 'darwin'
            ? path.join(tmp, 'Library', 'Application Support')
            : path.join(tmp, 'local'),
          'Claude-3p',
          'configLibrary',
          '_meta.json',
        ),
      ),
    )
    assert.ok(
      !fs
        .readFileSync(path.join(base, 'moon', 'switch.v1'))
        .includes('offline-fixture'),
    )
    await click('close')
    await click('pref:dark')
    await poll(
      () => js("document.documentElement.dataset.theme==='light'"),
      'light workspace',
    )
    await click('details:workbuddy')
    await visible('https://moon.zkee.ai/v1/responses')
    await click('close')
    await click('setup:workbuddy')
    await visible('配置完成')
    const models = () => JSON.parse(fs.readFileSync(workfile, 'utf8')).models
    assert.deepEqual(
      models().map((m) => m.id),
      ['gpt-4o', 'deepseek-chat'],
    )
    assert.equal(models()[0].apiKey, 'sk-offline-fixture-workbuddy')
    assert.equal(models()[0].url, 'https://moon.zkee.ai/v1/responses')
    assert.equal(models()[0].api, 'openai-responses')
    assert.equal(models()[1].url, 'https://moon.zkee.ai/v1/chat/completions')
    assert.equal(models()[1].api, undefined)
    assert.equal(
      await js("document.body.innerText.includes('offline-fixture')"),
      false,
    )
    await click('close')
    await click('group:workbuddy')
    await click('pick:workbuddy:1')
    await click('apply:workbuddy')
    await visible('配置完成')
    assert.deepEqual(
      models().map((m) => m.id),
      ['qwen-turbo'],
    )
    assert.equal(models()[0].url, 'https://moon.zkee.ai/v1/chat/completions')
    assert.equal(models()[0].api, undefined)
    assert.equal(group, 'cheap')
    await click('launch:workbuddy')
    await poll(() => launched === 'workbuddy', 'workbuddy launch')
    await visible('已请求启动 WorkBuddy')
    await click('nav:backups')
    await js(
      'document.querySelector(\'button[data-action^="backup:"]\').click()',
    )
    await visible('恢复 WorkBuddy 配置')
    await js(
      'document.querySelector(\'button[data-action^="restore:"]\').click()',
    )
    await visible('配置已恢复')
    assert.deepEqual(
      models().map((m) => m.id),
      ['gpt-4o', 'deepseek-chat'],
    )
    assert.equal(workgroup, 'chat')
    await click('filter:workbuddy')
    await js(
      'Array.from(document.querySelectorAll(\'button[data-action^="backup:"]\')).at(-1).click()',
    )
    await visible('恢复 WorkBuddy 配置')
    await js(
      'document.querySelector(\'button[data-action^="restore:"]\').click()',
    )
    await poll(
      () => fs.readFileSync(workfile, 'utf8') === '[]',
      'recover original WorkBuddy array',
    )
    await poll(
      () => js('!document.querySelector("dialog[open]")'),
      'WorkBuddy restore closed',
    )
    console.log(
      'PASS WorkBuddy setup from [], group switch and exact restore to []',
    )
    for (const key of [
      'backups',
      'usage',
      'devices',
      'settings',
      'help',
      'home',
    ])
      await click('nav:' + key)
    await click('account')
    await click('logout')
    await visible('使用 Zkee 账号登录')
    updates = {
      repository: 'example/switch',
      [process.platform]: { latest: '0.4.2', minimum: '0.4.2' },
    }
    const restarted = new Promise((ok) =>
      win.webContents.once('did-finish-load', ok),
    )
    win.reload()
    await restarted
    await visible('请更新后继续使用')
    assert.equal(await js("!!document.querySelector('.login-body')"), false)
    console.log(
      'PASS mandatory startup, download, main process lock, withdrawal and optional prompt',
    )
    console.log(
      'PASS native sandbox, consent IPC, OS vault, group switch, theme persistence, three clients, WorkBuddy restore, launch and logout',
    )
  } catch (e) {
    console.error(e.message)
    console.error(await js('document.body.innerText.slice(-450)'))
    failed = true
  } finally {
    app.exit(failed ? 1 : 0)
  }
})
