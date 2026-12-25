'use strict'
const path = require('node:path')
const fs = require('node:fs')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const exec = promisify(execFile)
const { apps } = require('./manager.cjs')
const ids = {
  codex: 'OpenAI.Codex_2p2nqsd0c76g0!App',
  claude: 'Claude_pzs8sxrjxfjjc!Claude',
  workbuddy: 'WorkBuddy.WorkBuddy',
}
const downloads = {
  win32: {
    workbuddy: 'https://www.workbuddy.cn/',
    codex:
      'https://get.microsoft.com/installer/download/9PLM9XGG6VKS?cid=website_cta_psi',
    claude:
      'https://claude.ai/api/desktop/win32/' +
      (process.arch === 'arm64' ? 'arm64' : 'x64') +
      '/setup/latest/redirect',
  },
  darwin: {
    workbuddy: 'https://www.workbuddy.cn/',
    codex:
      'https://persistent.oaistatic.com/codex-app-prod/' +
      (process.arch === 'arm64' ? 'Codex.dmg' : 'Codex-latest-x64.dmg'),
    claude:
      'https://claude.ai/api/desktop/darwin/universal/dmg/latest/redirect',
  },
}
function platformTools(shell, home, local) {
  const platform = process.platform
  const appsDirs = [path.join(home, 'Applications'), '/Applications']
  const exe = {
    codex: [],
    workbuddy: [
      path.join(local, 'Programs', 'WorkBuddy', 'WorkBuddy.exe'),
      path.join(local, 'WorkBuddy', 'WorkBuddy.exe'),
    ],
    claude: [
      path.join(local, 'AnthropicClaude', 'claude.exe'),
      path.join(local, 'Programs', 'Claude', 'Claude.exe'),
    ],
  }
  async function detect() {
    const found = {}
    if (platform === 'win32') {
      const ps = path.join(
        process.env.SystemRoot || 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      )
      const script =
        "Get-StartApps | Where-Object { $_.AppID -in @('OpenAI.Codex_2p2nqsd0c76g0!App','Claude_pzs8sxrjxfjjc!Claude','WorkBuddy.WorkBuddy') } | ForEach-Object { $_.AppID }"
      let names = []
      try {
        names = (
          await exec(
            ps,
            ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', script],
            { windowsHide: true, timeout: 12500 },
          )
        ).stdout
          .trim()
          .toLowerCase()
          .split(/\s+/)
      } catch {
        throw Error('detect_failed')
      }
      for (const id of apps)
        found[id] = names.includes(ids[id].toLowerCase())
          ? ids[id]
          : exe[id].find((f) => fs.existsSync(f))
    } else if (platform === 'darwin') {
      for (const [id, bundle] of Object.entries({
        codex: 'com.openai.codex',
        claude: 'com.anthropic.claudefordesktop',
        workbuddy: 'com.tencent.workbuddy.mac',
      })) {
        const options = appsDirs.flatMap((dir) =>
          (id === 'codex'
            ? ['Codex', 'ChatGPT']
            : id === 'workbuddy'
              ? ['WorkBuddy']
              : ['Claude']
          ).map((n) => path.join(dir, n + '.app')),
        )
        for (const file of options)
          if (fs.existsSync(file)) {
            try {
              const plist = path.join(file, 'Contents', 'Info.plist')
              const actual = await exec('/usr/bin/plutil', [
                '-extract',
                'CFBundleIdentifier',
                'raw',
                '-o',
                '-',
                plist,
              ])
              if (actual.stdout.trim() === bundle) {
                found[id] = file
                break
              }
            } catch {
              continue
            }
          }
      }
    } else throw Error('unsupported')
    return found
  }
  async function launch(id) {
    if (!apps.includes(id)) throw Error('invalid_app')
    const target = (await detect())[id]
    if (!target) throw Error('not_installed')
    if (platform === 'win32' && target === ids[id]) {
      await exec(
        path.join(process.env.SystemRoot, 'explorer.exe'),
        ['shell:AppsFolder\\' + ids[id]],
        { windowsHide: true, timeout: 12000 },
      ).catch((e) => {
        if (e.code !== 1) throw e
      })
    } else if (platform === 'darwin') await exec('/usr/bin/open', [target])
    else if (await shell.openPath(target)) throw Error('launch_failed')
  }
  async function install(id) {
    if (!apps.includes(id)) throw Error('invalid_app')
    await shell.openExternal(downloads[platform][id])
  }
  return { platform, detect, launch, install }
}
module.exports = { platformTools, downloads }
