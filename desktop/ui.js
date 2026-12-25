const root = document.getElementById('app'),
  modal = document.getElementById('modal'),
  toast = document.getElementById('toast')
let view = {
    prefs: { dark: matchMedia('(prefers-color-scheme: dark)').matches },
  },
  page = 'home',
  filter = 'all',
  period = 'today',
  focusGroup = 0,
  waiting = 0,
  toastTimeout
const names = { codex: 'Codex', claude: 'Claude', workbuddy: 'WorkBuddy' }
const vendors = { codex: 'OpenAI', claude: 'Anthropic', workbuddy: 'Tencent' }
const apps = Object.keys(names)
const badge = () =>
  `<span class="demo-tag" title="${env.site}">${env.label}</span>`
const themeButton = () =>
  btn(
    'pref:dark',
    icon(view.prefs.dark ? 'Sun' : 'Moon', 18),
    'icon-button theme-button',
    view.prefs.dark ? '切换到白色主题' : '切换到黑色主题',
  )
const nav = {
  home: ['LayoutGrid', '工作台'],
  usage: ['ChartNoAxesColumn', '用量明细'],
  backups: ['History', '配置备份'],
  devices: ['Laptop', '设备管理'],
  help: ['CircleHelp', '帮助中心'],
  settings: ['Settings', '设置'],
}
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (char) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        char
      ],
  )
const icon = (name, size = 18) =>
  `<svg class="icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><use href="#i${name}"></use></svg>`
const btn = (cmd, label, style = 'btn', hint = '') =>
  `<button data-action="${esc(cmd)}" class="${style}" ${hint ? `aria-label="${esc(hint)}" title="${esc(hint)}"` : ''}>${label}</button>`
const mark = (id, n = 54) =>
  `<span class="mark ${id}" style="--mark:${n}px"><img alt="" src="${marks[id]}"></span>`
const brand = () =>
  `<div class="brand"><img src="${zLogo}" width="34" alt=""><span>ZKee <b>Switch</b></span></div>`
const sys = (os) => (os === 'darwin' ? 'macOS' : 'Windows')
const user = () => esc(view.user.name || view.user.username)
const money = (n) =>
  !view.prefs.amounts ? '••••••' : '$' + (n / (view.user.unit || 1)).toFixed(2)
const navBtn = (k) =>
  btn(
    'nav:' + k,
    icon(nav[k][0], 19) + '<span>' + nav[k][1] + '</span>',
    'nav-item ' + (page === k ? 'active' : ''),
    nav[k][1],
  )
const format = (t) =>
  new Date(t).toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
const empty = (t) => `<div class="empty">${icon('Inbox', 30)}<p>${t}</p></div>`
const hint = (t, i = 'Info') =>
  `<div class="hint">${icon(i, 16)}<div>${t}</div></div>`
const info = (rows) =>
  `<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`
const title = (name, act = '') =>
  `<div class="section-title"><h2>${name}</h2>${act}</div>`
const tabs = (obj, val, op) =>
  `<div class="tabs">${Object.entries(obj)
    .map(([k, v]) => btn(op + ':' + k, v, k === val ? 'chosen' : ''))
    .join('')}</div>`
const chosen = (id) =>
  view.catalog[id].find((g) => g.group === view.status[id].group) ||
  view.catalog[id][0]
const messages = {
  bad_update: '更新信息格式异常，请联系管理员检查发布设置。',
  desktop_update_required: '当前版本已停止使用，请检查更新并安装新版。',
  network_error: `暂时无法连接 ${new URL(env.site).hostname}。请检查网络后重试。`,
  server_missing:
    '站点的桌面接口尚未就绪，请确认已发布支持 WorkBuddy 的新版 New API 和网页。',
  server_error: '网站服务暂时不可用，请稍后重试。',
  desktop_login_required: '设备授权已过期或被撤销，请重新登录 Zkee。',
  desktop_group_changed: '此分组已由其他操作更新，请刷新工作台后重试。',
  desktop_group_unavailable: '该分组或模型已不可用，请刷新后选择可用分组。',
  desktop_key_unavailable:
    '专属密钥已停用、过期或受限，请在网站检查密钥或撤销本机授权后重新登录。',
  desktop_key_limit: '令牌数量已达到上限，请先在网站清理不用的令牌。',
  desktop_store_unavailable: '暂时无法读取账户或分组，请稍后重试。',
  workbuddy_conflict:
    'WorkBuddy 已有同名默认模型，原配置已保留。请选择其他分组，或在 WorkBuddy 中处理同名模型后重试。',
  workbuddy_invalid_config:
    '无法读取 WorkBuddy 的 models.json，原文件未改动。请检查模型列表是否为数组，以及每个模型是否都有 id。空列表 [] 可以直接使用。',
  invalid_config: '现有配置格式不正确，已停止修改。请检查配置文件。',
  config_changed: '其他程序刚刚修改了配置，已停止写入。请关闭应用后重试。',
  verify_failed: '当前配置与 Zkee 分组不一致，请先重新配置。',
  wrong_backup: '备份已失效或配置目录已改变，未恢复文件。',
  restore_required: '未能完整回滚。请刷新分组并在“配置备份”中恢复上一个版本。',
  detect_failed: '未能读取系统应用列表，请稍后重试。',
  not_installed: '尚未检测到应用，请完成官方安装后重试。',
  launch_failed: '未能启动应用。请从系统应用列表打开。',
  vault_locked: '系统加密存储暂不可用，请解锁系统钥匙串。',
  busy: '上一个操作还在进行，请稍候。',
  rate_limit: '操作太频繁，请稍后重试。',
  unsafe_config: '配置路径异常或文件过大，未执行修改。',
}
function notify(text) {
  clearTimeout(toastTimeout)
  toast.innerHTML = icon('CircleCheck', 19) + esc(text)
  toast.classList.add('show')
  toastTimeout = setTimeout(() => toast.classList.remove('show'), 3000)
}
function close() {
  waiting++
  if (modal.open) modal.close()
}
function show(label, body, foot = '', locked = false) {
  modal.dataset.locked = String(locked)
  modal.innerHTML = `<div class="dialog-head"><h2 id="dialog-title">${label}</h2>${locked ? '' : btn('close', icon('X'), 'icon-button', '关闭')}</div><div class="dialog-main">${body}</div>${foot ? `<div class="dialog-foot">${foot}</div>` : ''}`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function loading(label, desc) {
  show(
    label,
    `<div class="step ongoing">${icon('LoaderCircle', 18)}${desc}</div>`,
    '',
    true,
  )
}
async function run(op, ...args) {
  const reply = await window.switchApp.run(op, ...args)
  if (reply.error)
    throw Object.assign(Error(reply.error), { required: reply.required })
  return reply.data
}
function report(err) {
  if (err.required || updateOffer?.mandatory) {
    return showUpdate(
      err.required || updateOffer,
      err.message === 'desktop_update_required'
        ? ''
        : messages[err.message] || '操作未完成，请重新检查。',
    )
  }
  close()
  if (err.message === 'cancelled') return
  if (err.message === 'desktop_login_required') {
    view = { prefs: view.prefs }
    draw()
  }
  if (!view.user) draw()
  show(
    '操作未完成',
    hint(
      messages[err.message] ||
        '请检查文件权限、配置格式和网络连接后重试。如需还原，可在配置备份中查找之前的版本。',
      'CircleAlert',
    ),
    btn('close', '知道了') + btn('refresh', '重新检查', 'btn primary'),
  )
}
function accountName() {
  return `<span class="avatar">${esc(Array.from(view.user.name || view.user.username)[0])}</span><span class="user-name">${user()}<small>${esc(view.user.username)}</small></span>${icon('ChevronsUpDown', 16)}`
}
function loginPage() {
  return `<div class="login-page"><div class="login-top">${brand()}<div class="top-tools">${badge()}${themeButton()}${btn('website', icon('ExternalLink', 15) + '打开官网', 'muted-link')}</div></div>
 <div class="login-wrap"><div class="login-box"><div class="login-art"></div><div class="login-body">
 <div class="login-icons">${apps.map((id) => mark(id, 50)).join('')}</div>
 <h1>登录 Zkee</h1><p>一次登录，配置 Codex、Claude 和 WorkBuddy。</p>
 <p class="login-desc">登录后会为本机自动匹配可用分组，创建或复用专属密钥。应用调用使用你的 Zkee 账户额度。</p>
 ${btn('login', '使用 Zkee 账号登录' + icon('ArrowRight', 18), 'btn primary full')}
 <div class="login-hint">${icon('ShieldCheck', 15)} 在 ${new URL(env.site).hostname} 完成授权，无需手动填写密钥</div>
 </div></div></div></div>`
}
function draw(top = false) {
  document.documentElement.dataset.theme = view.prefs.dark ? 'dark' : 'light'
  if (!view.user) {
    root.innerHTML = loginPage()
    return
  }
  const sources = { home, usage, backups, devices, settings, help }
  root.innerHTML = `<div class="shell"><aside>${brand()}<nav>${['home', 'usage', 'backups', 'devices'].map(navBtn).join('')}</nav>
 <div class="aside-end">${navBtn('help')}${navBtn('settings')}${btn('account', accountName(), 'profile', '我的账户')}</div></aside>
 <main><div class="main-inner"><header><div class="page-heading"><h1>${nav[page][1]}</h1>${badge()}</div>
 <div class="top-tools">${btn('refresh', icon('RefreshCw', 15) + '刷新', 'muted-link')}<span class="vline"></span><span class="platform-label" title="由客户端自动识别当前系统">${icon('Monitor', 16)}${sys(view.platform)}</span>${themeButton()}${btn('notices', icon('Bell', 19), 'icon-button', '使用提示')}</div></header>
 ${sources[page]()}</div></main></div>`
  if (top) window.scrollTo(0, 0)
}
function card(id) {
  const s = view.status[id],
    g = chosen(id),
    ready = s.configured && s.installed
  const [css, status] = s.blocked
    ? ['warn', '密钥受限']
    : !g
      ? ['warn', '暂无分组']
      : ready
        ? ['good', '已就绪']
        : s.installed
          ? ['warn', '待配置']
          : ['gray', '未安装']
  const command =
    s.blocked || !g
      ? 'details'
      : ready
        ? 'launch'
        : s.installed
          ? 'setup'
          : 'install'
  const action = {
    details: '查看详情',
    launch: icon('ArrowUpRight') + '启动 ' + names[id],
    setup: icon('Settings2') + '一键配置',
    install: icon('Download') + '一键安装并配置',
  }[command]
  return `<article class="client-card" data-client="${id}">
 <div class="app-head">${mark(id)}<div><h3>${names[id]}</h3><small>${vendors[id]}</small></div><span class="status ${css}">${status}</span></div>
 <div class="group-label"><span>${ready ? '当前分组' : '预设分组'}</span><span title="${esc(g?.model)}">${esc(g?.model)}</span></div>
 ${btn('group:' + id, g ? `<span>${esc(g.label)}</span>${view.catalog[id][0] === g ? '<b>推荐</b>' : ''}<small>${esc(g.ratio)}×</small>${icon('ChevronDown', 16)}` : '暂无兼容分组', 'group-picker')}
 <div class="actions">${btn(command + ':' + id, action, 'btn ' + (ready ? 'primary' : 'soft'))}${btn('details:' + id, icon('Ellipsis', 21), 'btn square', '更多 ' + names[id] + ' 操作')}</div></article>`
}
function logs(data) {
  return `<div class="log-list">${data.map((l) => `<div class="log-row"><span class="glyph blue">${icon({ setup: 'FileCheck2', group: 'ArrowDownUp', auth: 'ShieldCheck', start: 'ArrowUpRight', backup: 'History' }[l.id] || 'Check', 16)}</span><div class="log-content"><strong>${esc(l.title)}</strong><span>${esc(l.detail)}</span></div><time>${format(l.time)}</time></div>`).join('')}</div>`
}
function home() {
  const sum = (key) => view.today.reduce((n, row) => n + row[key], 0)
  return `<div class="hero"><h2>你好，${user()}</h2><div class="metrics">
 <div><div class="metric-label">账户余额 ${btn('pref:amounts', icon(view.prefs.amounts ? 'Eye' : 'EyeOff', 15), 'eye', '显示或隐藏金额')}</div>
 <div class="metric-value">${money(view.user.quota)}${btn('billing', '充值' + icon('ArrowUpRight', 13), 'topup')}</div></div>
 <div><div class="metric-label">今日消费</div><div class="metric-value">${view.usage_available ? money(sum('units')) : '—'}</div></div>
 <div><div class="metric-label">今日请求</div><div class="metric-value">${view.usage_available ? sum('calls') : '—'}<span>次</span></div></div>
 </div></div>
 <section>${title('我的应用', btn('scan', icon('ScanLine', 16) + '环境检测', 'muted-link'))}<div class="card-grid">${apps.map(card).join('')}</div></section>
 <section>${title('最近活动', btn('history', '查看全部' + icon('ChevronRight', 15), 'muted-link'))}${logs(view.log.slice(0, 3))}</section>`
}
function usage() {
  const rows = view[period]
  return `<div class="page-bar"><p>全账户用量，按服务器时间统计，数据可能延迟。</p>${tabs({ today: '今天', week: '近 7 天' }, period, 'period')}</div>
 <div class="panel scroll">${
   !view.usage_available
     ? empty('用量暂不可用')
     : !rows.length
       ? empty('暂无用量记录')
       : `<table><thead><tr><th>分组</th><th>模型</th><th>请求次数</th><th>消费金额</th></tr></thead><tbody>
 ${rows.map((r) => `<tr><td>${esc(r.group)}</td><td>${esc(r.model)}</td><td>${esc(r.calls)}</td><td>${money(r.units)}</td></tr>`).join('')}</tbody></table>`
 }</div>`
}
function backups() {
  const rows = view.backups.filter((b) => filter === 'all' || b.id === filter)
  return `<div class="page-bar"><p>备份仅保存在本机，恢复前会保存当前配置。</p>${tabs({ all: '全部', ...names }, filter, 'filter')}</div><div class="panel list-panel">${rows.length ? rows.map((b) => `<div class="list-row">${mark(b.id, 40)}<div class="grow"><h4>${names[b.id]} · ${esc(b.group || (b.empty ? '初始状态' : '原有配置'))}</h4><small>${format(b.time)} · ${esc(b.label)}</small></div>${btn('backup:' + b.ref, icon('History', 16) + '恢复', 'btn tiny')}</div>`).join('') : empty('暂无配置备份')}</div>`
}
function devices() {
  return `<p>撤销设备授权会停用这台设备的专属密钥，不影响其他设备。</p>${view.devices
    .map(
      (d) => `<section class="panel list-panel device">
 <div class="list-row">${icon('Laptop', 22)}<div class="grow"><h4>${sys(d.platform)} #${Number(d.id)}${d.current ? '<span class="mini-tag">本机</span>' : ''}</h4></div>${btn('revoke:' + Number(d.id), '撤销授权', 'btn tiny danger-text')}</div>
 ${apps.map((id) => `<div class="list-row compact">${mark(id, 30)}<span class="grow">${names[id]}</span><small>${esc(d.apps[id].group || '无分组')}</small><span class="secure">${d.apps[id].valid ? '已授权' : '不可用'}</span></div>`).join('')}</section>`,
    )
    .join('')}`
}
function settings() {
  return `<div class="panel list-panel">${[
    ['dark', '黑色主题'],
    ['autoLaunch', '配置完成后自动启动'],
    ['safeLaunch', '启动前同步设备授权与分组'],
  ]
    .map(
      ([k, v]) =>
        `<div class="list-row"><h4 class="grow">${v}</h4><button class="switch" aria-label="${v}" aria-checked="${view.prefs[k]}" role="switch" data-action="pref:${k}"></button></div>`,
    )
    .join('')}
 <div class="list-row"><div class="grow"><h4>${env.productName} ${env.version}</h4><small>桌面版 · 本机加密备份 · 直连 ${new URL(env.endpoint).hostname}</small></div>${btn('checkUpdates', icon('RefreshCw', 15) + '检查更新', 'btn tiny')}</div></div>`
}
function help() {
  return `<div class="panel list-panel">${[
    [
      '如何接入应用？',
      '只登录 Zkee，使用推荐分组或自行选择。安装时请确认官方安装程序的提示。系统检测到安装后会继续写入配置。',
    ],
    [
      '如何使用 WorkBuddy？',
      '国内版 WorkBuddy 通过 models.json 连接。GPT 和 Codex 使用 Responses。旧版配置请重新应用，重启 WorkBuddy 后选择 Zkee 模型。默认模型重名时请换组。',
    ],
    [
      '为什么只有部分模型？',
      '应用版本会影响模型列表。请优先选择当前分组的默认模型。Zkee 不要求填写官方账号。',
    ],
    [
      '应用仍然使用旧配置？',
      '保存正在进行的工作，完全退出并重开应用。如果同时使用 CC Switch 等工具，配置可能被其他工具覆盖，请回到工作台重新配置。',
    ],
    [
      '如何恢复之前的接入方式？',
      '退出对应应用，从配置备份选择接入前的版本进行恢复。配置文件会恢复为备份时的内容。',
    ],
    [
      '密钥如何保存？',
      '设备凭证和备份由系统加密存储。为使官方客户端能独立运行，专属密钥会写入它自己的本地配置。请勿分享这些文件。退出 Zkee 后仍可调用，如需停用请撤销设备授权。',
    ],
  ]
    .map(
      ([q, a]) =>
        `<details><summary>${q}${icon('ChevronDown', 16)}</summary><p>${a}</p></details>`,
    )
    .join('')}</div>`
}
