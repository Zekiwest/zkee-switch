// Render the packaged UI offline using a read-only IPC fixture.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
async function capture() {
  const browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || 'chrome',
    headless: true,
  })
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 850 },
      reducedMotion: 'reduce',
    })
    const requests = [],
      errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.route(/^https?:/, (route) => {
      requests.push(route.request().url())
      return route.abort()
    })
    await page.addInitScript(() => {
      const state = { prefs: { dark: false, amounts: true }, platform: 'win32' }
      const catalog = {
        codex: [
          { group: 'default', label: 'GPT 标准组', model: 'gpt-5.4', ratio: 1 },
        ],
        claude: [
          {
            group: 'default',
            label: 'Claude 标准组',
            model: 'claude-sonnet-4-6',
            ratio: 1,
          },
        ],
        workbuddy: [
          {
            group: 'default',
            label: '通用对话组',
            model: 'gpt-5.4',
            ratio: 1,
            description: '日常问答和办公任务',
          },
          {
            group: 'lite',
            label: '轻量组',
            model: 'deepseek-chat',
            ratio: 0.5,
            description: '日常对话和文档摘要',
          },
          {
            group: 'code',
            label: '编程组',
            model: 'qwen-coder',
            ratio: 1.2,
            description: '编写和修改代码',
          },
        ],
      }
      const time = Date.now()
      const sample = {
        user: { name: '林舟', username: 'demo', quota: 12860, unit: 100 },
        usage_available: true,
        today: [{ calls: 326, units: 128 }],
        catalog,
        status: {
          codex: { installed: true, configured: true, group: 'default' },
          claude: { installed: false, configured: false, group: 'default' },
          workbuddy: { installed: true, configured: false, group: 'default', endpoint: 'https://moon.zkee.ai/v1/responses' },
        },
        log: [
          {
            id: 'setup',
            title: 'Codex 配置已更新',
            detail: 'GPT 标准组',
            time: time - 120000,
          },
          {
            id: 'group',
            title: '已预选分组',
            detail: 'Claude 标准组',
            time: time - 180000,
          },
          {
            id: 'auth',
            title: '已登录 Zkee',
            detail: '已同步应用分组与设备授权',
            time: time - 300000,
          },
        ],
      }
      window.switchApp = {
        run: async (op, id, val) => {
          if (op === 'checkUpdates') return { data: window.demoRelease || null }
          if (op === 'login') Object.assign(state, sample)
          else if (op === 'preference') state.prefs[id] = val
          else if (op !== 'view') throw Error('Unexpected action ' + op)
          return { data: structuredClone(state) }
        },
      }
    })
    await page.goto(pathToFileURL(path.resolve('desktop/index.html')).href)
    page.setDefaultTimeout(4000)
    const click = (key) =>
      page
        .locator('[data-action="' + key + '"]')
        .first()
        .click()
    const shot = async (name) => {
      await page.mouse.move(0, 0)
      await page.waitForTimeout(270)
      await page.screenshot({
        path: 'release/Zkee-Switch-Moon-' + name + '.png',
      })
    }
    await page.locator('.login-body').waitFor()
    await shot('login')
    await click('pref:dark')
    await shot('login-dark')
    await click('login')
    await page.locator('.card-grid').waitFor()
    await page.waitForFunction(() => !document.querySelector('#toast.show'))
    await shot('dark')
    await click('group:workbuddy')
    await shot('workbuddy')
    await click('close')
    await click('pref:dark')
    await shot('light')
    await page.evaluate(() => {
      window.demoRelease = {
        current: env.version,
        latest: '0.3.3',
        minimum: '0.3.3',
        mandatory: true,
        notes: '优化 WorkBuddy 的分组切换。\n修复部分设备配置恢复失败的问题。',
        platform: 'win32',
        repository: 'example/zkee-switch-releases',
      }
    })
    await click('nav:settings')
    await click('checkUpdates')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('dialog[open]').count(), 1)
    await shot('required')
    await page.evaluate(() => {
      window.demoRelease = null
    })
    await click('checkUpdates')
    await click('nav:home')
    for (const width of [
      780, 865, 866, 920, 991, 1024, 1091, 1161, 1231, 1280, 1440,
    ]) {
      await page.setViewportSize({ width, height: 800 })
      for (const theme of ['light', 'dark']) {
        const issues = await page.evaluate(() => {
          const bad = []
          if (document.documentElement.scrollWidth > innerWidth)
            bad.push('body')
          for (const el of document.querySelectorAll(
            'button,.app-head, .client-card, .hero, .metrics',
          )) {
            if (el.clientWidth && el.scrollWidth > el.clientWidth + 2)
              bad.push(el.className)
          }
          if (
            !document
              .querySelector('.top-tools')
              .textContent.includes('Windows')
          )
            bad.push('platform')
          return bad
        })
        assert.deepEqual(
          issues,
          [],
          width + ' ' + theme + ' ' + issues.join(','),
        )
        await click('pref:dark')
      }
    }
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
    console.log(
      'PASS desktop UI preview, 11 widths and both themes, no network',
    )
  } finally {
    await browser.close()
  }
}
capture().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
