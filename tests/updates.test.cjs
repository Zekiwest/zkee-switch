'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { releaseFor, compare, UpdateGate } = require('../desktop/updates.cjs')
const { version } = require('../package.json')
const { api } = require('../desktop/manager.cjs')
const release = {
  latest: '0.12.0',
  minimum: '0.10.0',
  notes: '安全性与兼容性修复',
}
const policy = {
  repository: 'Example/client-downloads',
  win32: release,
  darwin: release,
}

test('numeric versions, different minimums, optional update, downgrade prevention', () => {
  assert.ok(compare('0.10.0', '0.9.9') > 0)
  assert.equal(releaseFor(policy, 'win32', 'x64', '0.9.9').mandatory, true)
  assert.equal(releaseFor(policy, 'win32', 'x64', '0.10.0').mandatory, false)
  assert.equal(releaseFor(policy, 'win32', 'x64', '0.12.0'), null)
  assert.equal(releaseFor(policy, 'win32', 'x64', '1.0.0'), null)
  assert.equal(
    releaseFor({ ...policy, darwin: undefined }, 'darwin', 'x64'),
    null,
  )
  for (const latest of [
    '0.3',
    'latest',
    '01.0.0',
    '0.3.1-rc',
    '0.3.0/../../',
    '0.4.0',
  ]) {
    assert.throws(
      () => releaseFor({ ...policy, win32: { ...release, latest } }, 'win32'),
      /bad_update/,
    )
  }
})
test('only GitHub release assets for the correct OS and architecture are offered', () => {
  for (const [os, arch, file] of [
    ['win32', 'x64', 'win-x64.exe'],
    ['darwin', 'arm64', 'mac-arm64.dmg'],
    ['darwin', 'x64', 'mac-x64.dmg'],
  ]) {
    assert.equal(
      releaseFor(policy, os, arch).url,
      'https://github.com/Example/client-downloads/releases/download/v0.12.0/Zkee-Switch-Moon-0.12.0-' +
        file,
    )
  }
  assert.match(
    releaseFor(
      { ...policy, darwin: { ...release, universal: true } },
      'darwin',
      'arm64',
    ).url,
    /mac-universal\.dmg$/,
  )
  for (const repository of [
    'https://bad.invalid/foo',
    'a/b@bad',
    'a/../b',
    'a/b?url=',
    'a/b.git',
    'x/ab%2fc',
  ]) {
    assert.throws(
      () => releaseFor({ ...policy, repository }, 'win32'),
      /bad_update/,
    )
  }
})
test('mandatory policy survives restart and network failure, withdrawn by a valid response', async () => {
  const vault = { state: {}, persist() {} }
  let online = true,
    updates = policy
  const request = async (url, opts) => {
    assert.equal(url, 'https://moon.zkee.ai/api/desktop/v1/version')
    assert.equal(opts.headers['X-Zkee-Version'], version)
    assert.equal(opts.redirect, 'error')
    if (!online) throw Error('offline')
    return Response.json({
      success: true,
      data: { protocol: 1, apps: ['codex', 'claude', 'workbuddy'], updates },
    })
  }
  const first = new UpdateGate(vault, request)
  await first.check()
  assert.equal(first.required, true)
  online = false
  const second = new UpdateGate(vault, request)
  await assert.rejects(second.check(), /network_error/)
  assert.equal(second.required, true)
  online = true
  updates = undefined
  await assert.rejects(second.check(), /server_missing/)
  assert.equal(second.required, true)
  updates = {}
  assert.equal(await second.check(), null)
  assert.equal(second.required, false)
  assert.equal(vault.state.requiredPolicy, undefined)
  await assert.rejects(second.download({}), /bad_update/)
})
test('management API sends the current build version and propagates an update notice', async () => {
  await assert.rejects(
    api(
      async (url, opts) => {
        assert.equal(opts.headers['X-Zkee-Version'], version)
        return Response.json(
          { code: 'desktop_update_required', updates: policy },
          { status: 426 },
        )
      },
      'fixture',
      'state',
    ),
    (err) =>
      err.message === 'desktop_update_required' &&
      err.updates.repository === policy.repository,
  )
})
