'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createHash } = require('node:crypto')
const { releaseFor } = require('../desktop/updates.cjs')
const { version } = require('../package.json')
const { prepare, repo, tag } = require('../.github/scripts/publish.cjs')

test('release assets match the updater and exclude other build files', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zkee-publish-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const files = []
  const sums = []
  for (const [platform, arch, target] of [
    ['win32', 'x64', 'win'],
    ['darwin', 'arm64', 'mac'],
    ['darwin', 'x64', 'mac'],
  ]) {
    const { file, url } = releaseFor(
      { repository: repo, [platform]: { latest: version } }, platform, arch, '0.0.0',
    )
    assert.equal(url, 'https://github.com/199100214/zkee-switch-package/releases/download/' + tag + '/' + file)
    const folder = path.join(dir, 'Zkee-Switch-' + target)
    fs.mkdirSync(folder, { recursive: true })
    const asset = path.join(folder, file)
    fs.writeFileSync(asset, file)
    fs.writeFileSync(asset + '.blockmap', 'private')
    files.push(asset)
    sums.push(createHash('sha256').update(file).digest('hex') + '  ' + file)
  }
  const manifest = path.join(dir, 'SHA256SUMS.txt')
  assert.deepEqual(await prepare(dir), [...files, manifest])
  assert.equal(fs.readFileSync(manifest, 'utf8'), sums.join('\n') + '\n')
  fs.truncateSync(files[1])
  await assert.rejects(prepare(dir), /无效安装包/)
  fs.unlinkSync(files[1])
  await assert.rejects(prepare(dir), { code: 'ENOENT' })
})
