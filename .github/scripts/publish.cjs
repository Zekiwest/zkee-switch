'use strict'
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const { version, name } = require('../../package.json')
const { id } = require('../../desktop/environment.json')

const repo =
  process.env.PACKAGE_RELEASE_REPO ||
  process.env.GITHUB_REPOSITORY ||
  'Zekiwest/zkee-switch'
const tag = 'zkee-v' + version
const notes = `本版本连接 [ZKee 正式站](https://zkee.ai/)。

| 系统 | 下载文件 |
| --- | --- |
| Windows 64 位 | Zkee-Switch-${version}-win-x64.exe |
| Mac（Apple 芯片） | Zkee-Switch-${version}-mac-arm64.dmg |
| Mac（Intel 芯片） | Zkee-Switch-${version}-mac-x64.dmg |

**签名提示**  Windows 安装包未进行代码签名；macOS 安装包已完成应用包级 Ad-hoc 签名以保证资源封套完整，尚未经过 Apple Developer ID 签名与公证。Mac 首次打开若提示无法验证开发者，请前往“系统设置 → 隐私与安全性”点击“仍要打开”。请核对下载来源和 SHA256SUMS.txt 中的校验值。

升级前请退出 ZKee Switch。Windows 可运行 EXE 覆盖安装，Mac 请打开对应的 DMG 并将应用拖入“应用程序”。`

async function prepare(dir) {
  if (name !== 'zkee-switch' || id !== 'zkee' ||
      !/^(0|[1-9]\d{0,5})(\.(0|[1-9]\d{0,5})){2}$/.test(version))
    throw Error('正式版环境或版本号无效')
  // Only these three files may leave the source repository.
  const files = ['win-x64.exe', 'mac-arm64.dmg', 'mac-x64.dmg'].map((suffix) =>
    path.join(dir, 'Zkee-Switch-' + suffix.split('-')[0], 'Zkee-Switch-' + version + '-' + suffix),
  )
  const sums = []
  for (const file of files) {
    const stat = fs.lstatSync(file)
    if (!stat.isFile() || !stat.size) throw Error('无效安装包 ' + file)
    const hash = createHash('sha256')
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
    sums.push(hash.digest('hex') + '  ' + path.basename(file))
  }
  const manifest = path.join(dir, 'SHA256SUMS.txt')
  fs.writeFileSync(manifest, sums.join('\n') + '\n')
  return [...files, manifest]
}

async function publish() {
  if (process.env.GITHUB_REF !== 'refs/heads/main') throw Error('只能从 main 发布')
  if (!process.env.GH_TOKEN)
    throw Error('缺少 GH_TOKEN（Actions 中默认使用 github.token 发布到当前仓库 Releases）')
  const files = await prepare('packages')
  // gh uploads to a draft before publishing. Never overwrite a released asset.
  execFileSync('gh', [
    'release', 'create', tag, '--repo', repo, '--target', 'main',
    '--title', 'ZKee Switch ' + version, '--notes', notes, ...files,
  ], { stdio: 'inherit' })
  const url = 'https://github.com/' + repo + '/releases/tag/' + tag
  if (process.env.GITHUB_STEP_SUMMARY)
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, '[下载 ZKee Switch ' + version + '](' + url + ')\n')
}

if (require.main === module)
  publish().catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
module.exports = { prepare, repo, tag }
