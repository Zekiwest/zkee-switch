function pop(title,body,footer='',cls=''){
 if(!modal.open)liveButton=document.activeElement?.dataset.do
 modal.className=cls
 modal.innerHTML=`<div class="dialog-head"><h2 id="dialog-title">${title}</h2>${button('close',icon('X',19),'icon-button','关闭')}</div>
 <div class="dialog-main">${body}</div>${footer?`<div class="dialog-foot">${footer}</div>`:''}`
 if(!modal.open)modal.showModal()
 modal.scrollTop=0
}
function closePop(){
 clearInterval(jobTimer);jobTimer=null
 if(modal.open)modal.close()
 if(liveButton)document.querySelector(`[data-do="${liveButton}"]`)?.focus({preventScroll:true})
 liveButton=null
}
const cancel=()=>button('close','取消','btn')
const confirmBtn=(action,text,css='primary')=>button(action,text,'btn '+css)
const hint=(text,name='Info')=>`<div class="hint">${icon(name,16)}<div>${text}</div></div>`
const note=text=>`<p class="note">${text}</p>`
const infoRows=rows=>`<dl>${rows.map(([name,value])=>`<div><dt>${name}</dt><dd>${value}</dd></div>`).join('')}</dl>`
function switchGroup(id){
 const c=clients[id],d=active(id)
 const g=c.groups[selection],same=selection===d.group
 pop('选择 '+c.name+' 分组',note('可用分组来自你的 Zkee 账户，默认模型会随分组更新。')+
  `<div class="options">${c.groups.map(([label,price,model,desc],n)=>button('select:'+id+':'+n,
    `<i class="radio"></i><div class="grow"><h4>${label}${n===0?'<span class="mini-tag">推荐</span>':''}${d.group===n?'<small>当前</small>':''}</h4><small>${model} · ${desc}</small></div><b>${price}</b>`,
    'option '+(selection===n?'picked':''))).join('')}</div>`+
   hint(same?'倍率为分组计费系数，实际费用还取决于模型和用量。':`${d.configured?'新请求将使用':'配置时将使用'} ${g[2]}，计费倍率由 ${c.groups[d.group][1]} 变为 ${g[1]}。${d.configured?'正在运行的应用可能需要重启。':''}`),
   cancel()+confirmBtn('apply:'+id,same?'保留当前分组':d.configured?'确认切换':'保存分组'),'wide')
}
function detail(id){
 const c=clients[id],d=active(id),g=c.groups[d.group]
 const responses=id==='workbuddy'&&/^(?:GPT-|Codex)/i.test(g[2])
 const restoreIndex=current().backups.findIndex(b=>b.id===id)
 pop(c.name+' 应用详情',
 `<div class="app-head">${mark(id,46)}<div><h3>${c.name}</h3><small>${c.vendor} · ${system().name}</small></div>${status(id)}</div>`+
 infoRows([['分组',g[0]+' · '+g[1]],['默认模型',g[2]],['连接方式','直连 · '+(responses?'Responses API':c.protocol)],['接口地址',responses?env.endpoint+'/v1/responses':c.endpoint],['专属密钥',d.key?'已关联此设备':'配置时自动创建'],['下载来源',official(id)]])+
 (id==='codex'?hint((platform==='win'?'部分版本在开始菜单中显示为 ChatGPT。':'')+'无需登录官方账号，模型列表可能只显示部分选项。') :id==='workbuddy'?hint('国内版使用 models.json，保留已有模型。重启后在模型列表中选择 Zkee 模型。'):hint('使用 Claude 桌面版的第三方网关配置。切换后如果应用仍在运行，请重新打开。'))+
 (restoreIndex>=0?button('restore:'+restoreIndex,icon('History',16)+'恢复上一份配置','detail-link'):'')+
 (!d.installed?button('detect:'+id,icon('Monitor',16)+'模拟检测到已有安装','detail-link'):''),
 button('group:'+id,'选择分组','btn')+confirmBtn('run:'+id,d.configured?'重新配置':d.installed?'一键配置':'一键安装并配置'))
}
function official(id){return platform==='mac'?clients[id].vendor+' 官网 · DMG':clients[id].source}
function topUp(){
 pop('账户充值',note('当前可用余额　'+money(db.balance))+
 `<div class="amounts">${[10,20,50,100].map(v=>button('amount:'+v,'$'+v,'option '+(v===amount?'picked':''))).join('')}</div>`+
  hint('仅预览余额变化，不会发起支付。','Wallet'),
  cancel()+confirmBtn('pay','模拟充值 $'+amount))
}
function confirmRestore(index){
 const b=current().backups[index],d=active(b.id)
 pop('恢复 '+clients[b.id].name+' 配置',infoRows([['当前配置',snapshotName({...d,id:b.id})],['恢复到',snapshotName(b)],['备份时间',b.time]])+
  hint('恢复前会自动保存当前配置。'+(b.configured?'恢复后请重新打开应用。':'恢复后，该应用将停止使用当前 Zkee 配置，专属密钥仍保留。'),'History'),
  cancel()+confirmBtn('undo:'+index,'确认恢复'))
}
function scanResult(){
 pop('环境检测',note('当前设备 · '+system().title+'　模拟检测结果')+
  `<div class="diagnostics">${[
    ['Zkee 账号授权','正常',true],['中转站连接','正常',true],
    ...ids.map(id=>[clients[id].name,active(id).configured?'已配置':active(id).installed?'待配置':'未安装',active(id).configured,id])
  ].map(([label,text,ready,id])=>`<div class="check-row">${icon(ready?'CircleCheck':'CircleAlert',18)}<span class="grow">${label}</span>${ready?`<small>${text}</small>`:button('run:'+id,(active(id).installed?'一键配置':'安装并配置')+icon('ChevronRight',15),'text-button')} </div>`).join('')}</div>`+
  hint('此演示不访问网络，也不产生模型调用费用。','ShieldCheck'),confirmBtn('close','完成'))
}
function extras(action,arg){
 switch(action){
 case 'platform':
  pop('切换演示系统',note('分组、安装状态和备份按设备分别保存。')+`<div class="options">${Object.entries(systems).map(([k,s])=>button('os:'+k,s.icon+`<div class="grow"><h4>${s.name}</h4><small>${s.device}</small></div>`+(platform===k?icon('Check',18):''),'option '+(platform===k?'picked':''))).join('')}</div>`)
  break
 case 'activity':pop('全部活动',`<div class="log-list history">${current().activity.map(row).join('')}</div>`,button('nav:backups','查看配置备份','btn'),'wide');break
 case 'alerts':
  current().seen=true;render()
  pop('通知中心',`<div class="notice"><h4>桌面应用支持一键配置</h4><p>使用推荐分组即可接入。切换分组前会保存原配置，方便随时恢复。</p></div><div class="notice"><h4>关于 Codex 模型列表</h4><p>部分模型可能不会出现在列表中。请在 Zkee 分组里查看当前默认模型。</p></div>`,button('nav:help','打开帮助中心','btn'))
  break
 case 'account':
  pop('我的账户',`<div class="identity"><span class="avatar">林</span><span>林舟<small>linzhou@example.com</small></span><span class="demo-tag">演示账号</span></div>`+
   infoRows([['可用余额',money(db.balance)],['当前设备',system().title]])+
   hint('退出登录仅关闭管理页面。要停止本机的应用调用，请在设备管理中撤销授权。'),
   button('nav:devices','设备管理','btn')+button('logout',icon('LogOut',16)+'退出登录','btn danger-text'))
  break
 case 'revoke':
  pop('撤销设备授权',note('将停用“'+systems[arg].device+'”的 Codex、Claude 和 WorkBuddy 专属密钥，并退出该设备的 Zkee 账号。其他设备不受影响。'),cancel()+confirmBtn('remove:'+arg,'撤销授权','danger'));break
 case 'reset':
  pop('重置演示',note('将还原初始安装状态、演示余额和使用偏好。'),cancel()+confirmBtn('resetok','重置演示'));break
 }
}
function completeLaunch(id){
 const c=clients[id],g=c.groups[active(id).group]
 log('start','已启动 '+c.name,g[0]);render()
 pop('启动预览',`<div class="centered">${mark(id,64)}<h3>${c.name} 已启动</h3><p>正式版会打开官方桌面应用。<br>关闭 Zkee 后仍可使用当前配置。</p></div>`+
 infoRows([['当前分组',g[0]+' · '+g[1]],['默认模型',g[2]],['连接方式','直连 '+new URL(env.endpoint).hostname]])+hint('仅模拟启动，不会打开软件或发出请求。'),confirmBtn('close','返回工作台'))
}
// Jobs only commit state on completion. Closing the dialog cancels the simulation.
function progress(title,steps,done,id='',each=590){
 let index=0
 clearInterval(jobTimer)
 pop(title,`<div class="progress-top">${id?mark(id,46):`<img width="42" src="${zLogo}" alt="">`}<div class="grow"><strong>${id?clients[id].name:'Zkee Switch'} · ${system().name}</strong><small>本地演示</small></div><b id="percent"></b></div>
 <div class="track"><div></div></div><div class="steps"></div>`,button('close','取消','btn tiny'))
 function frame(){
   const pct=Math.round((index+.5)*100/steps.length)
   modal.querySelector('.track div').style.width=pct+'%'
   modal.querySelector('#percent').textContent=pct+'%'
   modal.querySelector('.steps').innerHTML=steps.map((label,n)=>`<div class="step ${n===index?'ongoing':n<index?'done':''}">${n<index?icon('CircleCheck',19):n===index?icon('LoaderCircle',19):'<i></i>'}${label}</div>`).join('')
 }
 frame()
 jobTimer=setInterval(()=>{
   index++
   if(index<steps.length){frame();return}
   clearInterval(jobTimer);jobTimer=null;closePop();done()
 },each)
}
