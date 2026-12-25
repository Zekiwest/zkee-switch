function groups(id, n) {
  const rows = view.catalog[id],
    current = chosen(id)
  if (!rows.length || view.status[id].blocked) return details(id)
  focusGroup = n ?? rows.indexOf(current)
  const g = rows[focusGroup]
  show(
    '选择 ' + names[id] + ' 分组',
    `<p>默认模型和计费倍率会随分组变化。</p><div class="options">${rows
      .map((r, i) =>
        btn(
          'pick:' + id + ':' + i,
          `<i class="radio"></i><div class="grow"><h4>${esc(r.label)}${i === 0 ? '<span class="mini-tag">推荐</span>' : ''}${view.status[id].group === r.group ? '<small>当前</small>' : ''}</h4><small>${esc(r.model)} · ${esc(r.description || r.group)}</small></div><b>${esc(r.ratio)}×</b>`,
          'option ' + (focusGroup === i ? 'picked' : ''),
        ),
      )
      .join('')}</div>` +
      hint(
        (view.status[id].installed
          ? '保存后将更新本机配置，请重新打开应用。'
          : '会先保存专属密钥的分组，安装后再写入配置。') +
          '计费倍率 ' +
          esc(g.ratio) +
          '×。',
      ),
    btn('close', '取消') + btn('apply:' + id, '确认切换', 'btn primary'),
  )
}
function details(id) {
  const s = view.status[id],
    g = chosen(id)
  const issue = s.blocked
    ? messages.desktop_key_unavailable
    : !g
      ? '没有可用的兼容分组。请联系管理员检查分组权限与模型。'
      : s.unavailable
        ? '原分组已不可用，请选择新分组。'
        : '应用直连 Zkee，密钥会保存在应用配置中。修改前自动备份。'
  show(
    names[id] + ' 应用详情',
    info([
      ['安装状态', s.installed ? '已安装' : '未安装'],
      ['分组', g?.label || '—'],
      ['默认模型', g?.model || '—'],
      [
        id === 'workbuddy' ? '默认模型接口' : '接口地址',
        id === 'workbuddy'
          ? s.endpoint || '—'
          : env.endpoint + (id === 'codex' ? '/v1' : ''),
      ],
      ['专属密钥', s.blocked ? '不可用' : s.bound ? '已绑定本机' : '尚未创建'],
      [
        '配置方式',
        {
          codex: 'Codex · config.toml',
          claude: 'Claude Desktop · 3P',
          workbuddy: 'WorkBuddy 国内版 · models.json',
        }[id],
      ],
    ]) +
      hint(issue) +
      (id === 'workbuddy'
        ? hint(
            'GPT 和 Codex 使用 Responses，其他模型使用 Chat Completions。原有自定义模型会保留。配置后请重启 WorkBuddy。',
          )
        : '') +
      (id === 'codex' && view.platform === 'win32'
        ? hint('开始菜单中该应用可能显示为 ChatGPT。')
        : ''),
    btn('nav:backups', '配置备份') +
      (g && !s.blocked
        ? btn(
            (s.installed ? 'setup:' : 'install:') + id,
            s.installed ? '重新配置' : '安装并配置',
            'btn primary',
          )
        : btn('refresh', '刷新', 'btn primary')),
  )
}
async function configure(id, group, selectedOnly = false) {
  loading(
    '配置 ' + names[id],
    selectedOnly ? '正在同步分组和默认模型' : '正在核对授权、备份并应用配置',
  )
  view = await run('configure', id, group)
  draw()
  close()
  if (!view.status[id].installed) {
    notify('已保存预设分组')
    return
  }
  if (view.prefs.autoLaunch && !selectedOnly) {
    await launch(id)
    return
  }
  show(
    '配置完成',
    `<div class="centered">${mark(id, 58)}<h3>${names[id]} 已就绪</h3><p>${esc(chosen(id).label)} · ${esc(chosen(id).model)}</p></div>` +
      hint(
        id === 'workbuddy'
          ? '已写入本机模型列表。请重启 WorkBuddy，在模型列表中选择 Zkee 下的 ' +
              esc(chosen(id).model) +
              '。'
          : '配置已写入并通过本机检查。若应用正在运行，请保存工作并完全退出后再打开。',
        'CircleCheck',
      ),
    btn('close', '稍后启动') +
      btn(
        'launch:' + id,
        '启动 ' + names[id] + icon('ArrowUpRight', 16),
        'btn primary',
      ),
  )
}
async function install(id) {
  const g = chosen(id)
  loading('检查安装状态', '正在检测本机应用')
  view = await run('detect')
  if (view.status[id].installed) return configure(id, g.group)
  await run('install', id)
  const token = ++waiting
  show(
    '安装 ' + names[id],
    `<div class="centered">${mark(id, 52)}<h3>请完成官方安装</h3>
 <p>${id === 'workbuddy' ? '已打开 WorkBuddy 官网，请先下载国内版。' : '已在浏览器打开官方下载链接。'}${view.platform === 'darwin' ? '打开 DMG，将应用拖入“应用程序”。' : '请运行下载的官方安装程序并确认系统提示。'}</p></div>` +
      `<div class="step ongoing">${icon('LoaderCircle', 17)}检测到安装后将自动配置 ${esc(g.label)}</div>` +
      hint('如果安装后已自动打开，请先退出该应用。'),
    btn('close', '停止检测') +
      btn('check:' + id, '已安装，立即检查', 'btn primary'),
  )
  for (let i = 0; i < 120; i++) {
    await new Promise((ok) => setTimeout(ok, 4200))
    if (waiting !== token) return
    const updated = await run('detect')
    if (waiting !== token) return
    view = updated
    if (view.status[id].installed) {
      close()
      await configure(id, g.group)
      return
    }
  }
  if (waiting === token) {
    close()
    throw Error('not_installed')
  }
}
async function launch(id) {
  loading('启动 ' + names[id], '正在核对本机配置并打开应用')
  view = await run('launch', id)
  close()
  draw()
  notify('已请求启动 ' + names[id])
}
async function refresh() {
  loading('同步 Zkee', '正在获取设备、分组与配置状态')
  view = await run('view')
  close()
  draw()
}
let updateOffer = null,
  lastPrompt = '',
  lastPoll = 0,
  checking = false
function showUpdate(release, message = '') {
  updateOffer = release
  lastPrompt = release.latest
  const { mandatory, latest, current, repository, notes, platform } = release
  const install =
    platform === 'darwin'
      ? '下载后退出本程序，打开 DMG，将新版拖入“应用程序”并替换旧版。'
      : '下载后退出本程序，运行 EXE 覆盖安装，再打开 Zkee Switch。'
  close()
  if (mandatory)
    root.innerHTML = `<div class="login-page"><div class="login-top">${brand()}${badge()}</div></div>`
  show(
    mandatory ? '请更新后继续使用' : '发现新版本',
    `<div class="release-heading"><img src="${zLogo}" alt="" width="48"><div><h3>${esc(env.productName)}</h3><small>v${esc(current)}　→　v${esc(latest)}</small></div></div>` +
      (mandatory
        ? `<p>低于 v${esc(release.minimum)} 的版本已停止支持，请安装新版后继续。</p>`
        : '') +
      (notes
        ? `<div class="release-notes"><h4>更新内容</h4>${esc(notes)}</div>`
        : '') +
      `<small class="release-source">GitHub Releases · ${esc(repository)}</small>` +
      hint(install, 'Download') +
      (message
        ? `<p role="status" class="release-message">${esc(message)}</p>`
        : ''),
    (mandatory
      ? btn('quit', '退出') + btn('checkUpdates', '重新检查')
      : btn('close', '稍后提醒')) +
      btn(
        'downloadUpdate',
        icon('Download', 16) +
          (platform === 'darwin' ? '下载 DMG' : '下载 EXE'),
        'btn primary',
      ),
    mandatory,
  )
  modal
    .querySelector('[data-action="downloadUpdate"]')
    .focus({ preventScroll: true })
}
async function checkUpdates(mode = 'manual') {
  if (checking) return
  checking = true
  lastPoll = Date.now()
  const locked = !!updateOffer?.mandatory
  const startup = mode === 'startup'
  if (mode === 'manual' || startup) loading('检查更新', '正在确认可用版本')
  try {
    let release
    try {
      release = await run('checkUpdates')
    } catch (err) {
      if (err.required || locked || mode === 'manual') return report(err)
      if (!startup) return
    }
    if (release?.mandatory) {
      if (
        !locked ||
        mode === 'manual' ||
        JSON.stringify(updateOffer) !== JSON.stringify(release)
      )
        showUpdate(release)
      return
    }
    const showingOffer =
      !!modal.querySelector('[data-action="downloadUpdate"]') && modal.open
    if (showingOffer && !locked && mode === 'background') {
      if (!release) close()
      else if (JSON.stringify(release) !== JSON.stringify(updateOffer))
        showUpdate(release)
    }
    updateOffer = release
    if (locked || startup) await refresh()
    else if (mode === 'manual') close()
    if (
      release &&
      (mode === 'manual' || (!modal.open && release.latest !== lastPrompt))
    )
      showUpdate(release)
    else if (mode === 'manual') notify('已是最新版本 v' + env.version)
  } finally {
    checking = false
  }
}
async function execute(cmd) {
  const [op, id, idx] = cmd.split(':')
  switch (op) {
    case 'checkUpdates':
      return checkUpdates()
    case 'downloadUpdate': {
      const selected = updateOffer
      if (!selected) return checkUpdates()
      try {
        await run('downloadUpdate')
        showUpdate(selected, '已在浏览器打开下载链接。请完成安装后重新启动。')
      } catch {
        showUpdate(selected, '无法打开下载链接，请检查默认浏览器后重试。')
      }
      return
    }
    case 'quit':
      return run('quit')
    case 'close':
      return close()
    case 'login':
      loading('登录 Zkee', '请在网站窗口中确认设备授权')
      view = await run('login')
      page = 'home'
      close()
      draw(true)
      notify('授权成功，已同步可用分组')
      break
    case 'website':
    case 'billing':
      await run(op)
      break
    case 'refresh':
      return refresh()
    case 'nav':
      if (!Object.hasOwn(nav, id)) return
      close()
      page = id
      filter = 'all'
      draw(true)
      break
    case 'period':
      period = id
      draw()
      break
    case 'filter':
      filter = id
      draw()
      break
    case 'pref':
      view = await run('preference', id, !view.prefs[id])
      draw()
      break
    case 'history':
      show('本机活动', logs(view.log))
      break
    case 'account':
      show(
        '我的账户',
        info([
          ['账号', view.user.username],
          ['账户余额', money(view.user.quota)],
          ['当前设备', sys(view.platform)],
        ]) + hint('退出管理账号会保留应用密钥。要停止调用，请撤销设备授权。'),
        btn('nav:devices', '设备管理') +
          btn('logout', '退出登录', 'btn danger-text'),
      )
      break
    case 'logout':
      try {
        view = await run('logout')
        close()
        draw()
      } catch {
        show(
          '未能连接服务器',
          hint('仅退出本机会清除本机管理凭证，服务器上的设备授权仍有效。'),
          btn('close', '取消') + btn('forget', '仅退出本机', 'btn primary'),
        )
      }
      break
    case 'forget':
      view = await run('forget')
      close()
      draw()
      break
    case 'revoke':
      show(
        '撤销授权',
        hint(
          '将立即停用设备 #' +
            Number(id) +
            ' 的 Codex、Claude 和 WorkBuddy 专属密钥。重新登录后会创建新密钥。',
          'TriangleAlert',
        ),
        btn('close', '取消') + btn('remove:' + id, '撤销授权', 'btn danger'),
      )
      break
    case 'remove':
      view = await run('revoke', Number(id))
      close()
      draw()
      notify('已撤销设备授权')
      break
    case 'notices':
      show(
        '使用提示',
        hint('使用推荐分组即可接入。不同客户端版本的模型列表可能不完整。') +
          hint('请勿分享备份、密钥和客户端配置文件。', 'ShieldCheck'),
        btn('nav:help', '帮助中心'),
      )
      break
    case 'group':
      groups(id)
      break
    case 'pick':
      groups(id, Number(idx))
      break
    case 'details':
      details(id)
      break
    case 'launch':
      return launch(id)
    case 'install':
      return install(id)
    case 'check':
      close()
      view = await run('detect')
      if (!view.status[id].installed) throw Error('not_installed')
      return configure(id, chosen(id).group)
    case 'apply':
      return configure(id, view.catalog[id][focusGroup].group, true)
    case 'setup':
      return configure(id, chosen(id).group)
    case 'backup': {
      const b = view.backups.find((b) => b.ref === id)
      if (!b) return
      show(
        '恢复 ' + names[b.id] + ' 配置',
        info([
          ['时间', format(b.time)],
          ['目标', b.group || (b.empty ? '初始状态' : '原有配置')],
        ]) +
          hint(
            '请先退出应用。将备份当前文件并恢复该时间点的完整配置，包括其他设置。恢复已托管分组时会重新校验模型和密钥。',
            'History',
          ),
        btn('close', '取消') + btn('restore:' + id, '确认恢复', 'btn primary'),
      )
      break
    }
    case 'restore':
      loading('恢复配置', '正在保存当前版本并恢复备份')
      view = await run('restore', id)
      close()
      draw()
      notify('配置已恢复，请重新打开应用')
      break
    case 'scan':
      await refresh()
      show(
        '环境检测',
        info([
          ['Zkee 设备授权', '有效'],
          ...apps.map((id) => {
            const s = view.status[id]
            return [
              names[id],
              s.blocked
                ? '密钥不可用'
                : !chosen(id)
                  ? '无兼容分组'
                  : !s.installed
                    ? '未安装'
                    : s.configured
                      ? '已就绪'
                      : '待配置',
            ]
          }),
        ]) + hint('已检查服务器授权与本机配置，未发起计费请求。'),
        btn('close', '完成', 'btn primary'),
      )
      break
  }
}
document.addEventListener('click', (event) => {
  const el = event.target.closest('button[data-action]')
  if (el && !el.disabled) execute(el.dataset.action).catch(report)
})
modal.addEventListener('cancel', (event) => {
  event.preventDefault()
  if (modal.dataset.locked !== 'true') close()
})
document.documentElement.dataset.theme = view.prefs.dark ? 'dark' : 'light'
checkUpdates('startup').catch(report)
const backgroundCheck = () => {
  if (
    Date.now() - lastPoll >= 60000 &&
    (!modal.open || modal.dataset.locked !== 'true' || updateOffer?.mandatory)
  )
    checkUpdates('background').catch(report)
}
window.addEventListener('focus', backgroundCheck)
setInterval(backgroundCheck, 10 * 60 * 1000)
