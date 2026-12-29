'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {
  afterSign,
  isMachOBinary,
  collectSignTargets,
  verifyAppBundle,
  verifyDmgFiles,
} = require('../scripts/mac-sign.cjs')

const MACHO_64_LE = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x0c, 0x00, 0x00, 0x01])
const FAT_UNIVERSAL = Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0x00, 0x00, 0x00, 0x02])
const JAVA_CLASS = Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0x00, 0x00, 0x00, 0x37])

function makeFixtureApp(rootDir, productName = 'ZKee Switch') {
  const appPath = path.join(rootDir, productName + '.app')
  const contents = path.join(appPath, 'Contents')
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true })
  fs.mkdirSync(path.join(contents, 'Resources'), { recursive: true })
  fs.writeFileSync(
    path.join(contents, 'Info.plist'),
    '<plist><dict><key>CFBundleIdentifier</key><string>ai.zkee.switch</string></dict></plist>',
  )
  fs.writeFileSync(path.join(contents, 'MacOS', productName), MACHO_64_LE)
  fs.writeFileSync(path.join(contents, 'Resources', 'app.asar'), 'not-macho-data')
  fs.writeFileSync(path.join(contents, 'Resources', 'stale.cstemp'), 'temp')

  const efVersionA = path.join(
    contents,
    'Frameworks',
    'Electron Framework.framework',
    'Versions',
    'A',
  )
  fs.mkdirSync(path.join(efVersionA, 'Helpers'), { recursive: true })
  fs.mkdirSync(path.join(efVersionA, 'Libraries'), { recursive: true })
  fs.mkdirSync(path.join(efVersionA, 'Resources'), { recursive: true })
  fs.writeFileSync(path.join(efVersionA, 'Electron Framework'), MACHO_64_LE)
  fs.writeFileSync(path.join(efVersionA, 'Helpers', 'chrome_crashpad_handler'), MACHO_64_LE)
  fs.writeFileSync(path.join(efVersionA, 'Libraries', 'libffmpeg.dylib'), MACHO_64_LE)
  fs.writeFileSync(path.join(efVersionA, 'Resources', 'Info.plist'), '<plist/>')
  fs.symlinkSync(
    'A',
    path.join(contents, 'Frameworks', 'Electron Framework.framework', 'Versions', 'Current'),
  )
  fs.symlinkSync(
    'Versions/Current/Electron Framework',
    path.join(contents, 'Frameworks', 'Electron Framework.framework', 'Electron Framework'),
  )
  fs.symlinkSync(
    'Versions/Current/Libraries',
    path.join(contents, 'Frameworks', 'Electron Framework.framework', 'Libraries'),
  )

  const sqVersionA = path.join(
    contents,
    'Frameworks',
    'Squirrel.framework',
    'Versions',
    'A',
  )
  fs.mkdirSync(path.join(sqVersionA, 'Resources'), { recursive: true })
  fs.writeFileSync(path.join(sqVersionA, 'Squirrel'), MACHO_64_LE)
  fs.writeFileSync(path.join(sqVersionA, 'Resources', 'ShipIt'), FAT_UNIVERSAL)

  for (const helper of [
    productName + ' Helper',
    productName + ' Helper (Renderer)',
  ]) {
    const helperDir = path.join(contents, 'Frameworks', helper + '.app', 'Contents')
    fs.mkdirSync(path.join(helperDir, 'MacOS'), { recursive: true })
    fs.writeFileSync(path.join(helperDir, 'Info.plist'), '<plist/>')
    fs.writeFileSync(path.join(helperDir, 'MacOS', helper), MACHO_64_LE)
  }

  return appPath
}

test('Mach-O detection distinguishes thin/universal binaries from non-Mach-O files', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-macho-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))

  const thin = path.join(dir, 'thin')
  const fat = path.join(dir, 'fat')
  const java = path.join(dir, 'Test.class')
  const text = path.join(dir, 'note.txt')
  fs.writeFileSync(thin, MACHO_64_LE)
  fs.writeFileSync(fat, FAT_UNIVERSAL)
  fs.writeFileSync(java, JAVA_CLASS)
  fs.writeFileSync(text, 'plain text')

  assert.equal(isMachOBinary(thin), true)
  assert.equal(isMachOBinary(fat), true)
  assert.equal(isMachOBinary(java), false)
  assert.equal(isMachOBinary(text), false)
  assert.equal(isMachOBinary(path.join(dir, 'missing')), false)
})

test('collectSignTargets orders Electron components inside-out without symlink duplicates', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-sign-order-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const appPath = makeFixtureApp(dir)

  const targets = collectSignTargets(appPath)
  const rel = targets.map((p) => path.relative(appPath, p) || '.')
  assert.equal(
    fs.existsSync(path.join(appPath, 'Contents', 'Resources', 'stale.cstemp')),
    false,
  )
  assert.deepEqual(rel, [
    path.join(
      'Contents',
      'Frameworks',
      'Electron Framework.framework',
      'Versions',
      'A',
      'Helpers',
      'chrome_crashpad_handler',
    ),
    path.join(
      'Contents',
      'Frameworks',
      'Electron Framework.framework',
      'Versions',
      'A',
      'Libraries',
      'libffmpeg.dylib',
    ),
    path.join(
      'Contents',
      'Frameworks',
      'Squirrel.framework',
      'Versions',
      'A',
      'Resources',
      'ShipIt',
    ),
    path.join('Contents', 'Frameworks', 'Electron Framework.framework'),
    path.join('Contents', 'Frameworks', 'Squirrel.framework'),
    path.join('Contents', 'Frameworks', 'ZKee Switch Helper (Renderer).app'),
    path.join('Contents', 'Frameworks', 'ZKee Switch Helper.app'),
    '.',
  ])
})

test('afterSign performs ad-hoc bundle signing when unsealed and preserves real certificates', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-aftersign-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const appPath = makeFixtureApp(dir)
  const calls = []

  const mockRun = (cmd, args) => {
    calls.push([cmd, ...args])
    if (args[0] === '--force' && args[args.length - 1] === appPath) {
      const sigDir = path.join(appPath, 'Contents', '_CodeSignature')
      fs.mkdirSync(sigDir, { recursive: true })
      fs.writeFileSync(path.join(sigDir, 'CodeResources'), '<plist/>')
    }
    if (args[0] === '--display') {
      return [
        'Identifier=ai.zkee.switch',
        'CodeDirectory v=20400 size=428 flags=0x2(adhoc) hashes=9+3 location=embedded',
        'Sealed Resources version=2 rules=13 files=58',
      ].join('\n')
    }
    return ''
  }

  // Non-darwin targets/hosts are safely ignored.
  assert.equal(
    await afterSign({ electronPlatformName: 'win32', appOutDir: dir }, { hostPlatform: 'darwin', run: mockRun }),
    false,
  )
  assert.equal(
    await afterSign({ electronPlatformName: 'darwin', appOutDir: dir }, { hostPlatform: 'win32', run: mockRun }),
    false,
  )

  const context = {
    electronPlatformName: 'darwin',
    appOutDir: dir,
    packager: { appInfo: { productFilename: 'ZKee Switch', id: 'ai.zkee.switch' } },
  }
  const first = await afterSign(context, { hostPlatform: 'darwin', run: mockRun })
  assert.equal(first.mode, 'adhoc')
  const signCalls = calls.filter((c) => c[1] === '--force')
  assert.equal(signCalls.length, 8)
  assert.equal(signCalls[signCalls.length - 1][5], appPath)

  // Once sealed (e.g. by Developer ID certificate), afterSign only verifies and does not overwrite.
  calls.length = 0
  const second = await afterSign(context, { hostPlatform: 'darwin', run: mockRun })
  assert.equal(second.mode, 'certificate')
  assert.equal(calls.filter((c) => c[1] === '--force').length, 0)
  assert.equal(calls.length, 2)

  // Broken linker-signed or unsealed output is rejected.
  assert.throws(
    () =>
      verifyAppBundle(appPath, {
        expectedId: 'ai.zkee.switch',
        run: (cmd, args) =>
          args[0] === '--display'
            ? 'Identifier=Electron\nflags=0x20002(adhoc,linker-signed)\nSealed Resources=none'
            : '',
      }),
    /签名标识不匹配/,
  )
  assert.throws(
    () =>
      verifyAppBundle(appPath, {
        expectedId: 'ai.zkee.switch',
        run: (cmd, args) =>
          args[0] === '--display'
            ? 'Identifier=ai.zkee.switch\nflags=0x20002(adhoc,linker-signed)\nSealed Resources version=2'
            : '',
      }),
    /linker-signed/,
  )
})

test('verifyDmgFiles mounts read-only, validates sealed bundle, and always detaches', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-dmg-test-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const dmg = path.join(dir, 'Zkee-Switch-0.3.3-mac-arm64.dmg')
  fs.writeFileSync(dmg, 'fake-dmg-payload')

  let attachedCount = 0
  let detachedCount = 0
  const runOk = (cmd, args) => {
    if (cmd.endsWith('hdiutil') && args[0] === 'attach') {
      attachedCount++
      const mountDir = args[4]
      const appPath = makeFixtureApp(mountDir)
      const sigDir = path.join(appPath, 'Contents', '_CodeSignature')
      fs.mkdirSync(sigDir, { recursive: true })
      fs.writeFileSync(path.join(sigDir, 'CodeResources'), '<plist/>')
      fs.symlinkSync('/Applications', path.join(mountDir, 'Applications'))
      return ''
    }
    if (cmd.endsWith('hdiutil') && args[0] === 'detach') {
      detachedCount++
      return ''
    }
    if (args[0] === '--display') {
      return 'Identifier=ai.zkee.switch\nflags=0x2(adhoc)\nSealed Resources version=2'
    }
    return ''
  }

  verifyDmgFiles([dmg], { hostPlatform: 'darwin', run: runOk })
  assert.equal(attachedCount, 1)
  assert.equal(detachedCount, 1)

  // Ensure detach still executes if codesign verification throws.
  assert.throws(
    () =>
      verifyDmgFiles([dmg], {
        hostPlatform: 'darwin',
        run: (cmd, args) => {
          if (cmd.endsWith('hdiutil') && args[0] === 'attach') {
            attachedCount++
            const mountDir = args[4]
            makeFixtureApp(mountDir)
            fs.symlinkSync('/Applications', path.join(mountDir, 'Applications'))
            return ''
          }
          if (cmd.endsWith('hdiutil') && args[0] === 'detach') {
            detachedCount++
            return ''
          }
          return ''
        },
      }),
    /缺少 Contents\/_CodeSignature\/CodeResources/,
  )
  assert.equal(attachedCount, 2)
  assert.equal(detachedCount, 2)
})
