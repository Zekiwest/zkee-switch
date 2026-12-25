'use strict'
const {
  app,
  BrowserWindow,
  ipcMain,
  net,
  safeStorage,
  nativeTheme,
  session,
  shell,
  dialog,
  Menu,
} = require('electron')
const { pathToFileURL } = require('node:url')
const path = require('node:path')
const { configPaths, hash } = require('./config.cjs')
const { Manager, Vault, api, site, random, apps } = require('./manager.cjs')
const { platformTools } = require('./platform.cjs')
const { UpdateGate } = require('./updates.cjs')
const { version } = require('../package.json')
const html = path.join(__dirname, 'index.html')
let main,
  login,
  manager,
  updates,
  pending,
  busy = false
if (process.platform === 'win32')
  app.setAppUserModelId(
    require('../package.json').build?.appId || 'ai.zkee.switch.moon',
  )
function protect(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-attach-webview', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb) =>
    cb(false),
  )
}
function isConsent(e) {
  if (
    !login ||
    login.isDestroyed() ||
    !pending ||
    e.sender !== login.webContents ||
    e.senderFrame !== e.sender.mainFrame
  )
    return false
  const uri = new URL(e.senderFrame.url)
  return uri.origin === site && uri.pathname === '/desktop-connect'
}
function syncTheme() {
  nativeTheme.themeSource = manager.state.prefs.dark ? 'dark' : 'light'
}
async function loginFlow() {
  if (login) {
    login.focus()
    throw Error('busy')
  }
  await updates.check()
  if (updates.required) throw Error('desktop_update_required')
  return new Promise((resolve, reject) => {
    const secret = random()
    pending = { secret, resolve, reject }
    const authSession = session.fromPartition('zkee-login-' + random())
    const win = (login = new BrowserWindow({
      parent: main,
      modal: true,
      width: 510,
      height: 765,
      minWidth: 375,
      minHeight: 520,
      title: '登录 Zkee',
      autoHideMenuBar: true,
      webPreferences: {
        nodeIntegration: false,
        sandbox: true,
        contextIsolation: true,
        session: authSession,
        preload: path.join(__dirname, 'login.cjs'),
      },
    }))
    protect(win)
    const navigation = (event, url) => {
      if (!url.startsWith('https://')) event.preventDefault()
    }
    win.webContents.on('will-navigate', navigation)
    win.webContents.on('will-redirect', navigation)
    win.webContents.on('did-finish-load', () => {
      const u = new URL(win.webContents.getURL())
      if (u.origin === site && u.pathname.startsWith('/dashboard'))
        void win.loadURL(site + '/desktop-connect')
    })
    win.on('closed', () => {
      login = null
      if (pending?.secret === secret) {
        pending = null
        reject(Error('cancelled'))
      }
      void authSession.clearStorageData()
    })
    win.loadURL(site + '/desktop-connect').catch(() => {
      reject(Error('network_error'))
      if (!win.isDestroyed()) win.close()
    })
  })
}
ipcMain.handle('switch:device', (e) => {
  if (!isConsent(e)) throw Error('unsupported')
  return {
    installation: manager.state.installation,
    version,
    platform: process.platform,
    digest: hash(pending.secret),
  }
})
ipcMain.handle('switch:authorized', async (e) => {
  if (!isConsent(e) || pending.finishing) throw Error('unsupported')
  const active = pending
  active.finishing = true
  try {
    const data = await manager.connect(active.secret)
    if (pending !== active) {
      manager.forget()
      return
    }
    pending = null
    active.resolve(data)
    login.close()
  } catch (error) {
    if (error.message === 'desktop_update_required') {
      pending = null
      active.reject(error)
      login.close()
      return
    }
    active.finishing = false
    throw Error('authorization_failed')
  }
})
ipcMain.handle('switch:cancel', (e) => {
  if (isConsent(e)) login.close()
})
async function command(op, id, param) {
  if (op === 'checkUpdates') return updates.check()
  if (op === 'downloadUpdate') return updates.download(shell)
  if (op === 'quit') {
    app.quit()
    return true
  }
  if (
    ['install', 'launch', 'configure', 'restore'].includes(op) &&
    Date.now() - updates.lastCheck > 60000
  )
    await updates.check()
  if (updates.required) throw Error('desktop_update_required')
  switch (op) {
    case 'view':
      return manager.refresh()
    case 'login':
      return loginFlow()
    case 'logout':
      await manager.call('logout', {})
      manager.forget()
      return manager.view()
    case 'forget':
      manager.forget()
      return manager.view()
    case 'configure':
      if (typeof param !== 'string') throw Error('invalid_group')
      manager.installed = await manager.system.detect()
      return manager.configure(id, param)
    case 'restore': {
      const item = manager.account.backups.find((b) => b.ref === id)
      if (!item) throw Error('wrong_backup')
      return manager.configure(item.id, null, id)
    }
    case 'install':
      if (!apps.includes(id) || !manager.remote) throw Error('invalid_app')
      await manager.system.install(id)
      return true
    case 'detect':
      manager.installed = await manager.system.detect()
      return manager.view()
    case 'launch':
      return manager.launch(id)
    case 'revoke':
      return manager.remove(id)
    case 'preference':
      if (!Object.hasOwn(manager.state.prefs, id) || typeof param !== 'boolean')
        throw Error('invalid_preference')
      manager.state.prefs[id] = param
      manager.vault.persist()
      if (id === 'dark') syncTheme()
      return manager.view()
    case 'billing':
      await shell.openExternal(site + '/wallet')
      return true
    case 'website':
      await shell.openExternal(site)
      return true
    default:
      throw Error('invalid_command')
  }
}
ipcMain.handle('switch:command', async (e, op, ...args) => {
  if (
    !main ||
    e.sender !== main.webContents ||
    e.senderFrame !== main.webContents.mainFrame ||
    e.senderFrame.url !== pathToFileURL(html).href
  )
    return { error: 'blocked' }
  if (busy) return { error: 'busy' }
  busy = true
  try {
    return { data: await command(op, ...args) }
  } catch (e) {
    if (e.message === 'desktop_update_required' && e.updates) {
      try {
        updates.apply(e.updates)
      } catch {
        return { error: 'bad_update' }
      }
    }
    const safe = /^[a-z_]{2,50}$/.test(e.message)
      ? e.message
      : 'operation_failed'
    return { error: safe, required: updates.required ? updates.info : null }
  } finally {
    busy = false
  }
})
function create() {
  main = new BrowserWindow({
    width: 1280,
    height: 850,
    minWidth: 780,
    minHeight: 620,
    backgroundColor: manager.state.prefs.dark ? '#1e1e1e' : '#ffffff',
    title: 'Zkee Switch Moon',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  protect(main)
  main.webContents.on('will-navigate', (e) => e.preventDefault())
  main.once('ready-to-show', () => main?.show())
  main.on('closed', () => {
    main = null
  })
  void main.loadFile(html)
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (main?.isMinimized()) main.restore()
    ;(login || main)?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  app
    .whenReady()
    .then(() => {
      if (process.platform !== 'darwin') Menu.setApplicationMenu(null)
      const home = app.getPath('home'),
        local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
      const vault = new Vault(app.getPath('userData'), safeStorage)
      updates = new UpdateGate(vault, (url, opts) => net.fetch(url, opts))
      const paths = configPaths({
        home,
        local,
        platform: process.platform,
        codexHome: process.env.CODEX_HOME,
        workbuddyHome: process.env.WORKBUDDY_CONFIG_DIR,
      })
      manager = new Manager(
        vault,
        paths,
        platformTools(shell, home, local),
        (secret, route, body) =>
          api((url, opts) => net.fetch(url, opts), secret, route, body),
      )
      syncTheme()
      create()
    })
    .catch(() => {
      dialog.showErrorBox(
        'Zkee Switch',
        '无法打开本机加密存储，请检查系统钥匙串及应用数据目录。',
      )
      app.quit()
    })
}
