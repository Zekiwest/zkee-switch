function tabs(options,value,action){
 return `<div class="tabs">${Object.entries(options).map(([id,label])=>button(action+':'+id,label,id===value?'chosen':'')).join('')}</div>`
}
const filterOptions={all:'全部',codex:'Codex',claude:'Claude',workbuddy:'WorkBuddy'}
function empty(text){return `<div class="empty">${icon('Inbox',32)}<p>${text}</p></div>`}
const spend=[
 ['codex',0,106,.42],['claude',0,84,.31],['codex',1,71,.26],['claude',1,39,.17],['workbuddy',0,26,.12]
]
function usage(){
 const mult=period==='today'?1:6
 const rows=spend.filter(r=>usageFilter==='all'||r[0]===usageFilter)
 const used=rows.reduce((n,r)=>n+r[3],0)*mult, calls=rows.reduce((n,r)=>n+r[2],0)*mult
 return `<div class="page-bar">${tabs(filterOptions,usageFilter,'filter')}${tabs({today:'今天',week:'近 7 天'},period,'period')}</div>
  <div class="panel bubble summary">
   <div><small>消费合计</small><b>${money(used)}</b></div>
   <div><small>请求次数</small><b>${calls}</b></div>
   <div><small>账户余额</small><b>${money(db.balance)}</b></div>${button('topup','账户充值'+icon('ArrowUpRight',15),'btn soft')}
  </div>
  <section><div class="section-title"><h2>分组用量</h2><small>所有设备 · 演示数据</small></div>
  <div class="panel scroll"><table><thead><tr><th>分组</th><th>默认模型</th><th>倍率</th><th>请求次数</th><th>消费金额</th></tr></thead>
  <tbody>${rows.map(([id,n,num,cost])=>{const g=clients[id].groups[n];return `<tr><td><div class="cell">${mark(id,30)}${g[0]}</div></td><td>${g[2]}</td><td>${g[1]}</td><td>${num*mult}</td><td>${money(cost*mult)}</td></tr>`}).join('')}</tbody></table></div></section>
  ${db.topups.length?`<section><div class="section-title"><h2>模拟充值记录</h2></div><div class="log-list">${db.topups.map(v=>row(activity('auth','账户充值','+'+money(v)))).join('')}</div></section>`:''}`
}
function backups(){
 const rows=current().backups.map((b,i)=>({...b,i})).filter(b=>backupFilter==='all'||b.id===backupFilter)
 return `<div class="page-bar"><p>只备份本机受影响的配置，恢复前会保存当前版本。</p>${tabs(filterOptions,backupFilter,'backfilter')}</div>
  <div class="panel list-panel">${rows.length?rows.map(b=>`<div class="list-row">${mark(b.id,42)}
   <div class="grow"><h4>${clients[b.id].name} · ${snapshotName(b)}</h4><small>${b.time}　·　${b.label}</small></div>
   ${button('restore:'+b.i,icon('History',16)+'恢复','btn tiny')}</div>`).join(''):empty('暂无配置备份。配置有变动时会自动保存。')}</div>`
}
function snapshotName(b){return b.configured?clients[b.id].groups[b.group][0]:b.custom?'原有配置':'初始状态'}
function devices(){
 return `<div class="page-bar"><p>每台设备单独管理应用密钥。撤销授权后，对应设备将停止使用你的账户额度。</p></div>
 ${[platform,platform==='win'?'mac':'win'].map(os=>{
   const other=os!==platform,d=db[os],auth=ids.filter(id=>d[id].key)
   if(other&&!auth.length&&!d.online)return ''
   return `<section class="panel list-panel device">
    <div class="list-row">${glyph(os==='win'?'Monitor':'Laptop','blue',22)}
     <div class="grow"><h4>${systems[os].device} ${!other?'<span class="mini-tag">本机</span>':''}</h4>
       <small>${systems[os].title} · ${auth.length} 个应用已授权</small></div>
     ${button('revoke:'+os,'撤销授权','btn tiny danger-text')}</div>
    ${auth.map(id=>`<div class="list-row compact">${mark(id,30)}<span class="grow">${clients[id].name}</span><small>${clients[id].groups[d[id].group][0]}</small><span class="secure">${icon('KeyRound',14)} 专属密钥</span></div>`).join('')}
    </section>`
 }).join('')}`
}
function settings(){
 const switches=[['dark','黑色主题','关闭后使用白色主题，偏好会保存在本机。'],['autoLaunch','配置完成后自动启动','安装或重新配置后，直接打开对应应用。'],['safeLaunch','启动前检查连接','打开应用前，检查当前授权和分组是否可用。'],['notify','通知提醒','在工作台提醒你查看新公告。']]
 return `<div class="section-title"><h2>使用偏好</h2></div>
   <div class="panel list-panel">${switches.map(([key,title,help])=>`<div class="list-row"><div class="grow"><h4>${title}</h4><small>${help}</small></div><button class="switch" role="switch" aria-label="${title}" aria-checked="${prefs[key]}" data-do="pref:${key}"></button></div>`).join('')}</div>
   <section><div class="section-title"><h2>关于 Zkee Switch</h2></div>
     <div class="account-small">${button('account',icon('CircleUserRound',16)+'我的账户','btn tiny')}</div>
     <div class="panel list-panel"><div class="list-row"><img width="38" src="${zLogo}" alt=""><div class="grow"><h4>Zkee Switch · 交互原型</h4><small>所有账户、安装和模型调用均为演示，仅保留主题偏好。</small></div>${button('reset','重置演示','btn tiny')}</div>
     <div class="list-row"><div class="grow"><h4>演示系统</h4><small>切换视图可分别体验两台设备的应用配置。</small></div>${button('platform',system().icon+system().title+icon('ChevronDown',15),'btn tiny')}</div></div>
   </section>`
}
function help(){
 const qa=[
  ['第一次如何开始？','在 Zkee 登录后，选择需要的应用，点击“一键安装并配置”。已安装的应用会直接进入配置步骤。你可以使用推荐分组，也可以在安装前先选分组。'],
  ['我需要登录 OpenAI 或 Anthropic 吗？','本流程只登录 Zkee。模型请求使用 Zkee 的应用专属密钥。某些版本可能隐藏部分模型或官方云端功能，仍可优先使用分组的默认模型。'],
  ['切换分组会怎样计费？','不同分组支持的模型和计费倍率可能不同。切换前可以查看倍率和默认模型。新请求使用新分组，已经发出的请求不变。'],
  ['电脑上已经有 CC Switch 怎么办？','应用会在修改配置前自动备份。多个配置工具同时切换可能互相覆盖，请选择一个工具管理当前应用。如需撤回修改，可在“配置备份”中恢复。'],
  ['为什么 Windows 菜单里是 ChatGPT？','部分 Windows 版本会把 Codex 显示为 ChatGPT。识别到对应的软件包后，Zkee 会直接使用已安装的应用。'],
  ['关闭 Zkee 后还能使用应用吗？','配置成功后，桌面应用直接连接 Zkee。关掉管理窗口即可继续使用。若要停止设备消费，请在“设备管理”中撤销授权。'],
  ['macOS 和 Windows 的安装有何区别？','Windows 使用官方安装程序或 Microsoft Store，macOS 使用官网安装包。系统可能会要求你确认安装。当前原型仅演示这些步骤。']
 ]
 return `<div class="page-bar"><h2>常见问题</h2>${button('scan',icon('ScanLine',16)+'环境检测','btn tiny')}</div>
   <div class="panel list-panel">${qa.map(([q,a])=>`<details><summary>${q} ${icon('ChevronDown',17)}</summary><p>${a}</p></details>`).join('')}</div>`
}
