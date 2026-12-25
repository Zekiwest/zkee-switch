// Exercise the compiled New API settings page entirely in memory.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const dir = path.resolve(process.env.SWITCH_WEB_TEST_DIST || '.cache/moon-web')
async function run() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
  })
  const page = await browser.newPage({
    locale: 'zh-CN',
    viewport: { width: 1390, height: 940 },
  })
  const user = {
    id: 1,
    username: 'demo',
    display_name: 'Demo',
    role: 100,
    status: 1,
    quota: 1000000,
    group: 'default',
    setting: '{}',
  }
  let value = ''
  const writes = [],
    errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  try {
    page.setDefaultTimeout(6500)
    await page.addInitScript((u) => {
      localStorage.setItem('user', JSON.stringify(u))
      localStorage.setItem('uid', '1')
      localStorage.setItem('i18nextLng', 'zh')
      document.cookie = 'new_api_has_session=1; Path=/'
      localStorage.setItem('setup_status_checked', 'true')
      localStorage.setItem('newapi:default:cache-version', 'default-v1')
    }, user)
    await page.route('**/*', async (route) => {
      const req = route.request(),
        url = new URL(req.url())
      if (url.origin !== 'https://test.invalid') return route.abort()
      const p = url.pathname.replace(/\/$/, '')
      if (!p.startsWith('/api/')) {
        const file = path.join(dir, p)
        if (!file.startsWith(dir + path.sep)) return route.abort()
        return route.fulfill({
          path:
            fs.existsSync(file) && fs.statSync(file).isFile()
              ? file
              : path.join(dir, 'index.html'),
        })
      }
      let data = {}
      if (p === '/api/status')
        data = {
          setup: true,
          theme: 'default',
          system_name: 'Zkee',
          HeaderNavModules: '',
          SidebarModulesAdmin: '',
          quota_per_unit: 500000,
        }
      if (p === '/api/setup') data = { status: true, root_init: true }
      if (p === '/api/user/auth/refresh') {
        const now = (Date.now() / 1000) | 0
        data = {
          user,
          access_token: 'local-only',
          token_type: 'Bearer',
          access_expires_at: now + 900,
          session: {
            sid: 'sample',
            current: true,
            login_method: 'password',
            ip: '127.0.0.1',
            user_agent: 'fixture',
            created_at: now,
            last_active_at: now,
            expires_at: now + 86400,
          },
        }
      }
      if (p === '/api/user/self') data = user
      if (p === '/api/notice') data = ''
      if (p === '/api/option') {
        if (req.method() === 'PUT') {
          const payload = req.postDataJSON()
          writes.push(payload)
          value = payload.value
        }
        data = value ? [{ key: 'DesktopUpdatePolicy', value }] : []
      }
      await route.fulfill({ json: { success: true, message: '', data } })
    })
    await page.goto('https://test.invalid/system-settings/site/desktop-updates')
    const repo = page.getByPlaceholder('owner/zkee-switch-releases')
    await repo.pressSequentially('example/zkee-switch-releases')
    assert.equal(await repo.inputValue(), 'example/zkee-switch-releases')
    const windows = page.getByRole('switch', { name: 'Windows' })
    const save = page.getByRole('button', { name: '保存更改', exact: true })
    await windows.click()
    await page.getByPlaceholder('0.3.1').first().fill('0.3.1')
    await page.getByRole('button', { name: '强制更新至最新版' }).click()
    await page
      .locator('textarea')
      .first()
      .fill('优化 WorkBuddy 的分组切换。\n修复部分设备配置恢复失败的问题。')
    const exe = page.locator('a[href*="releases/download/"]')
    assert.equal(
      await exe.getAttribute('href'),
      'https://github.com/example/zkee-switch-releases/releases/download/v0.3.1/Zkee-Switch-Moon-0.3.1-win-x64.exe',
    )
    assert.ok(await save.isDisabled())
    await page.locator('input[type=checkbox]').last().check()
    await page.mouse.move(10, 10)
    await page.waitForTimeout(300)
    await page.screenshot({ path: 'release/Zkee-Switch-Moon-admin.png' })
    await save.click()
    await page.waitForResponse(
      (r) => r.url().includes('/api/option') && r.request().method() === 'GET',
    )
    assert.equal(writes[0].key, 'DesktopUpdatePolicy')
    assert.equal(writes[0].expected_value, '')
    assert.equal(JSON.parse(value).win32.minimum, '0.3.1')
    const previous = value
    await page.reload()
    await windows.click()
    await page.getByRole('switch', { name: 'macOS' }).click()
    await page.getByPlaceholder('0.3.1').first().fill('0.3.2')
    assert.equal(await page.locator('a[href$=".dmg"]').count(), 2)
    await page.getByText('Universal DMG', { exact: true }).click()
    assert.equal(await page.locator('a[href$="mac-universal.dmg"]').count(), 1)
    await save.click()
    await page.waitForResponse(
      (r) => r.url().includes('/api/option') && r.request().method() === 'GET',
    )
    assert.equal(writes[1].expected_value, previous)
    assert.equal(JSON.parse(value).win32, undefined)
    assert.equal(JSON.parse(value).darwin.universal, true)
    assert.deepEqual(errors, [])
    console.log(
      'PASS admin configure/save/reload/withdraw, Windows forced, Mac optional and universal',
    )
  } catch (err) {
    console.log(
      page.url(),
      (await page.locator('body').innerText()).slice(-640),
      errors.slice(0, 3),
    )
    throw err
  } finally {
    await browser.close()
  }
}
run().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
