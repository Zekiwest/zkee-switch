'use strict'
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

const MACHO_MAGICS = new Set([
  0xfeedface,
  0xcefaedfe,
  0xfeedfacf,
  0xcffaedfe,
])
const FAT_MAGICS = new Set([0xcafebabe, 0xcafebabf])
const NESTED_BUNDLE_EXTS = new Set([
  '.framework',
  '.app',
  '.xpc',
  '.appex',
  '.bundle',
])

function defaultRun(command, args) {
  const res = spawnSync(command, args, { encoding: 'utf8' })
  if (res.error) throw res.error
  const output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim()
  if (res.status !== 0) {
    throw Error(
      `${path.basename(command)} ${args.join(' ')} failed (exit ${res.status})${output ? ': ' + output : ''}`,
    )
  }
  return output
}

function isMachOBinary(filePath) {
  let fd
  try {
    fd = fs.openSync(filePath, 'r')
    const buf = Buffer.alloc(8)
    const bytesRead = fs.readSync(fd, buf, 0, 8, 0)
    if (bytesRead < 4) return false
    const magicBE = buf.readUInt32BE(0)
    if (MACHO_MAGICS.has(magicBE)) return true
    if (FAT_MAGICS.has(magicBE) && bytesRead === 8) {
      const arches = buf.readUInt32BE(4)
      return arches >= 1 && arches <= 8
    }
    return false
  } catch {
    return false
  } finally {
    if (fd !== undefined) fs.closeSync(fd)
  }
}

function isBundleMainBinary(filePath) {
  const parts = filePath.split(path.sep)
  const fileName = parts[parts.length - 1]
  // <Name>.app/Contents/MacOS/<Name>
  if (
    parts.length >= 4 &&
    parts[parts.length - 2] === 'MacOS' &&
    parts[parts.length - 3] === 'Contents'
  ) {
    const bundleDir = parts[parts.length - 4]
    const ext = path.extname(bundleDir)
    if (NESTED_BUNDLE_EXTS.has(ext) && path.basename(bundleDir, ext) === fileName) {
      return true
    }
  }
  // <Name>.framework/Versions/<Ver>/<Name>
  if (parts.length >= 4 && parts[parts.length - 3] === 'Versions') {
    const fwDir = parts[parts.length - 4]
    if (
      fwDir.endsWith('.framework') &&
      path.basename(fwDir, '.framework') === fileName
    ) {
      return true
    }
  }
  return false
}

function pathDepth(p) {
  return p.split(path.sep).length
}

function collectSignTargets(appPath) {
  const resolvedApp = path.resolve(appPath)
  const contentsDir = path.join(resolvedApp, 'Contents')
  if (
    !resolvedApp.endsWith('.app') ||
    !fs.existsSync(path.join(contentsDir, 'Info.plist'))
  ) {
    throw Error('无效的 macOS 应用包路径: ' + appPath)
  }

  const binaries = []
  const bundles = []

  function walk(dir) {
    for (const entry of fs.readdirSync(dir)) {
      const fullPath = path.join(dir, entry)
      const stat = fs.lstatSync(fullPath)
      if (stat.isSymbolicLink()) continue
      if (stat.isFile()) {
        if (entry.endsWith('.cstemp')) {
          fs.unlinkSync(fullPath)
          continue
        }
        if (!isBundleMainBinary(fullPath) && isMachOBinary(fullPath)) {
          binaries.push(fullPath)
        }
      } else if (stat.isDirectory()) {
        if (entry === '_CodeSignature') continue
        walk(fullPath)
        const ext = path.extname(entry)
        if (NESTED_BUNDLE_EXTS.has(ext)) {
          bundles.push(fullPath)
        }
      }
    }
  }

  walk(contentsDir)

  binaries.sort((a, b) => pathDepth(b) - pathDepth(a) || a.localeCompare(b))
  bundles.sort((a, b) => {
    const depthDiff = pathDepth(b) - pathDepth(a)
    if (depthDiff !== 0) return depthDiff
    // Sign .framework bundles before sibling Helper .app bundles that link them.
    const aIsFw = a.endsWith('.framework') ? 0 : 1
    const bIsFw = b.endsWith('.framework') ? 0 : 1
    if (aIsFw !== bIsFw) return aIsFw - bIsFw
    return a.localeCompare(b)
  })

  return [...binaries, ...bundles, resolvedApp]
}

function hasSealedResources(appPath) {
  const sealPath = path.join(appPath, 'Contents', '_CodeSignature', 'CodeResources')
  try {
    const stat = fs.lstatSync(sealPath)
    return stat.isFile() && stat.size > 0
  } catch {
    return false
  }
}

function verifyAppBundle(appPath, options = {}) {
  const run = options.run || defaultRun
  const expectedId = options.expectedId
  if (!hasSealedResources(appPath)) {
    throw Error('缺少 Contents/_CodeSignature/CodeResources 签名封套: ' + appPath)
  }
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', '--verbose=2', appPath])
  const details = run('/usr/bin/codesign', ['--display', '--verbose=4', appPath])
  if (expectedId && !details.includes('Identifier=' + expectedId)) {
    throw Error(`签名标识不匹配（期望 Identifier=${expectedId}）:\n${details}`)
  }
  if (/\blinker-signed\b/.test(details)) {
    throw Error(`应用仍残留裸二进制 linker-signed 签名:\n${details}`)
  }
  if (/Sealed Resources=none\b/.test(details) || !details.includes('Sealed Resources')) {
    throw Error(`应用资源封套未生效:\n${details}`)
  }
  return details
}

function adhocSignBundle(appPath, options = {}) {
  const run = options.run || defaultRun
  const targets = collectSignTargets(appPath)
  for (const target of targets) {
    run('/usr/bin/codesign', ['--force', '--sign', '-', '--timestamp=none', target])
  }
  return targets
}

async function afterSign(context, options = {}) {
  const platformName = context?.electronPlatformName
  const hostPlatform = options.hostPlatform || process.platform
  if (platformName && platformName !== 'darwin') return false
  if (hostPlatform !== 'darwin') return false

  const productFilename =
    context?.packager?.appInfo?.productFilename || 'ZKee Switch'
  const expectedId =
    context?.packager?.appInfo?.id ||
    require('../package.json').build?.appId ||
    'ai.zkee.switch'
  const appPath = path.join(context.appOutDir, productFilename + '.app')
  const run = options.run || defaultRun

  let mode = 'certificate'
  if (!hasSealedResources(appPath)) {
    mode = 'adhoc'
    adhocSignBundle(appPath, { run })
  }
  verifyAppBundle(appPath, { run, expectedId })
  console.log(`[mac-sign] Verified ${mode} bundle signature for ${appPath}`)
  return { mode, appPath }
}

function verifyDmgFiles(dmgPaths, options = {}) {
  const hostPlatform = options.hostPlatform || process.platform
  if (hostPlatform !== 'darwin') {
    throw Error('DMG 挂载与 codesign 校验仅支持在 macOS 上运行')
  }
  if (!Array.isArray(dmgPaths) || dmgPaths.length === 0) {
    throw Error('未提供待校验的 DMG 文件')
  }
  const run = options.run || defaultRun
  const pkg = require('../package.json')
  const productName = options.productName || pkg.productName || 'ZKee Switch'
  const expectedId = options.expectedId || pkg.build?.appId || 'ai.zkee.switch'

  for (const rawPath of dmgPaths) {
    const dmgPath = path.resolve(rawPath)
    const stat = fs.statSync(dmgPath)
    if (!stat.isFile() || stat.size === 0) {
      throw Error('无效的 DMG 文件: ' + dmgPath)
    }
    const mountDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-dmg-verify-'))
    let attached = false
    try {
      run('/usr/bin/hdiutil', [
        'attach',
        '-nobrowse',
        '-readonly',
        '-mountpoint',
        mountDir,
        dmgPath,
      ])
      attached = true
      const mountedApp = path.join(mountDir, productName + '.app')
      if (!fs.existsSync(mountedApp)) {
        throw Error(`DMG 内未找到 ${productName}.app: ${dmgPath}`)
      }
      const appsLink = path.join(mountDir, 'Applications')
      if (!fs.lstatSync(appsLink).isSymbolicLink()) {
        throw Error(`DMG 内缺少 Applications 软链接: ${dmgPath}`)
      }
      verifyAppBundle(mountedApp, { run, expectedId })
      console.log(`[mac-sign] Verified mounted DMG signature: ${path.basename(dmgPath)}`)
    } finally {
      if (attached) {
        try {
          run('/usr/bin/hdiutil', ['detach', mountDir, '-force'])
        } catch {
          // Best-effort detach before removing temp mountpoint.
        }
      }
      fs.rmSync(mountDir, { recursive: true, force: true })
    }
  }
}

if (require.main === module) {
  const args = process.argv.slice(2)
  if (args[0] === '--verify-dmg') {
    try {
      verifyDmgFiles(args.slice(1))
    } catch (error) {
      console.error('[mac-sign]', error.message)
      process.exitCode = 1
    }
  } else {
    console.error('用法: node scripts/mac-sign.cjs --verify-dmg <file.dmg...>')
    process.exitCode = 1
  }
}

module.exports = afterSign
module.exports.afterSign = afterSign
module.exports.isMachOBinary = isMachOBinary
module.exports.isBundleMainBinary = isBundleMainBinary
module.exports.collectSignTargets = collectSignTargets
module.exports.hasSealedResources = hasSealedResources
module.exports.adhocSignBundle = adhocSignBundle
module.exports.verifyAppBundle = verifyAppBundle
module.exports.verifyDmgFiles = verifyDmgFiles
