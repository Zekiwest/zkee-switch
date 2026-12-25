const app=document.getElementById('app'), modal=document.getElementById('modal'), toast=document.getElementById('toast')
const icon=(name,size=18)=>`<svg class="icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24"><use href="#i${name}"></use></svg>`
const button=(action,label,style='',help='')=>`<button type="button" class="${style}" data-do="${action}" ${help?`title="${help}" aria-label="${help}"`:''}>${label}</button>`
const windows=`<svg width="15" height="15" viewBox="0 0 16 16" fill="#2079eb" aria-hidden="true"><path d="M0 0h7.4v7.4H0zm8.6 0H16v7.4H8.6zM0 8.6h7.4V16H0zm8.6 0H16V16H8.6z"/></svg>`
const apple=`<img width="17" alt="" src="${marks.apple}">`
const systems={win:{name:'Windows',title:'Windows 11',device:'我的电脑',icon:windows},mac:{name:'macOS',title:'macOS',device:'MacBook Pro',icon:apple}}
const clients={
 codex:{name:'Codex',vendor:'OpenAI',endpoint:env.endpoint+'/v1',protocol:'Responses API',source:'Microsoft Store',groups:[
   ['GPT 标准组','1.0×','GPT-5.4','兼顾速度和质量，适合日常编程'],
   ['GPT 经济组','0.5×','GPT-5.4 mini','适合简单修改和高频问答'],
   ['GPT 高速组','1.5×','GPT-5.4','优先处理，适合复杂任务']
 ]},
 claude:{name:'Claude',vendor:'Anthropic',endpoint:env.endpoint,protocol:'Messages API',source:'Claude 官网',groups:[
   ['Claude 标准组','1.0×','Claude Sonnet 4.6','适合日常开发、文档和代码审查'],
   ['Claude 经济组','0.6×','Claude Haiku 4.5','适合快速问答和简单任务'],
   ['Claude 高阶组','2.0×','Claude Opus 4.6','适合复杂推理和大型项目']
 ]},
 workbuddy:{name:'WorkBuddy',vendor:'Tencent',endpoint:env.endpoint+'/v1/chat/completions',protocol:'Chat Completions',source:'WorkBuddy 官网',groups:[
   ['通用对话组','1.0×','GPT-5.4','适合日常问答和办公任务'],
   ['轻量组','0.5×','DeepSeek Chat','适合高频问答和文档摘要'],
   ['编程组','1.2×','Qwen Coder','适合编写和修改代码']
 ]}
}
const ids=Object.keys(clients)
const brand=()=>`<div class="brand"><img src="${zLogo}" alt="" width="34"><span>ZKee <b>Switch</b></span></div>`
const mark=(id,size=54)=>`<span class="mark ${id}" style="--mark:${size}px"><img src="${marks[id]}" alt=""></span>`
const glyph=(name,tone='blue',size=18)=>`<span class="glyph ${tone}">${icon(name,size)}</span>`
const nav={home:['LayoutGrid','工作台'],usage:['ChartNoAxesColumn','用量明细'],backups:['History','配置备份'],devices:['Laptop','设备管理'],help:['CircleHelp','帮助中心'],settings:['Settings','设置']}
const navButton=key=>button('nav:'+key,icon(nav[key][0],19)+'<span>'+nav[key][1]+'</span>','nav-item '+(page===key?'active':''),nav[key][1])
const tags={setup:['FileCheck2','blue'],group:['ArrowDownUp','purple'],start:['ArrowUpRight','teal'],auth:['ShieldCheck','green'],backup:['History','orange'],alert:['TriangleAlert','orange'],ready:['Check','green']}
const activity=(type,title,desc='',time='刚刚')=>({type,title,desc,time})
const defaultRecords=[
  activity('setup','Codex 配置已更新','GPT 标准组','10 分钟前'),
  activity('group','已切换 Codex 分组','GPT 经济组 → GPT 标准组','1 小时前'),
  activity('auth','已登录 Zkee','Windows 11','今天 09:30')
]
function sampleDevice(platform,first){
 const ready=platform==='win'?'codex':'claude'
 const state={online:!first,seen:false,activity:[],backups:[]}
 for(const id of ids)state[id]={group:0,installed:!first&&(ready===id||id==='workbuddy'),configured:!first&&ready===id,key:!first,custom:false}
 if(!first){
  state.backups=[{id:ready,time:'今天 10:20',group:1,configured:true,custom:false,label:'切换分组前'},{id:ready,time:'昨天 17:42',group:0,configured:false,custom:true,label:'首次接入前'}]
  state.activity=platform==='win'?[...defaultRecords]:[activity('setup','Claude 配置已更新','Claude 标准组','15 分钟前'),activity('auth','已登录 Zkee','macOS','今天 09:30')]
 }
 return state
}
const prefs={amounts:true,autoLaunch:false,notify:true,safeLaunch:true,dark:false}
try{prefs.dark=localStorage.getItem('switch-demo-theme')==='dark'}catch{}
const sample=()=>({win:sampleDevice('win',false),mac:sampleDevice('mac',false),balance:128.60,topups:[]})
const regular=sample()
let db=regular,first=false,platform='win',page='home',usageFilter='all',period='today',backupFilter='all'
let selection=0,jobTimer=null,toastTimer=null,liveButton=null,amount=20
const current=()=>db[platform], active=id=>current()[id], system=()=>systems[platform]
const money=n=>prefs.amounts?'$'+n.toFixed(2):'••••••'
function log(type,title,detail=''){current().activity.unshift(activity(type,title,detail))}
function flash(text){
 clearTimeout(toastTimer)
 toast.innerHTML=icon('CircleCheck',19)+text;toast.classList.add('show')
 toastTimer=setTimeout(()=>toast.classList.remove('show'),2900)
}
function sidebar(){
 return `<aside>${brand()}<nav aria-label="功能">${['home','usage','backups','devices'].map(navButton).join('')}</nav>
   <div class="aside-end">${navButton('help')}${navButton('settings')}
   ${button('account',`<span class="avatar">林</span><span class="user-name">林舟<small>linzhou@example.com</small></span>${icon('ChevronsUpDown',16)}`,'profile','账号和退出登录')}
   </div></aside>`
}
function prototypeBar(){
 return `<div class="top-tools">
   ${button(first?'normal':'first',icon(first?'Undo2':'CirclePlay',16)+(first?'退出体验':'首次使用'),'text-button demo',first?'退出体验，返回原有演示':'首次使用，体验登录和安装流程')}
   <span class="vline"></span>${button('platform',system().icon+system().name+icon('ChevronDown',14),'text-button os','切换演示系统')}
   ${button('pref:dark',icon(prefs.dark?'Sun':'Moon',18),'icon-button theme-button',prefs.dark?'切换到白色主题':'切换到黑色主题')}
   ${current().online?button('alerts',icon('Bell',19)+((!current().seen&&prefs.notify)?'<i></i>':''),'icon-button bell','通知中心'):''}
  </div>`
}
function header(){
 return `<header><div class="page-heading"><h1>${nav[page][1]}</h1><span class="demo-tag">${env.label} · 原型</span></div>${prototypeBar()}</header>`
}
function metrics(){
 return `<div class="hero">
   <h2>你好，林舟</h2>
   <div class="metrics">
    <div><div class="metric-label">账户余额 ${button('money',icon(prefs.amounts?'Eye':'EyeOff',15),'eye',prefs.amounts?'隐藏金额':'显示金额')}</div>
     <div class="metric-value">${money(db.balance)}${button('topup','充值'+icon('ArrowUpRight',13),'topup')}</div></div>
    <div><div class="metric-label">今日消费</div><div class="metric-value">${money(1.28)}</div></div>
    <div><div class="metric-label">今日请求</div><div class="metric-value">326<span>次</span></div></div>
   </div>
 </div>`
}
function status(id){
 const d=active(id)
 const [style,text]=d.configured&&d.key?['good','已就绪']:d.installed?['warn','待配置']:['gray','未安装']
 return `<span class="status ${style}">${text}</span>`
}
function clientCard(id){
 const spec=clients[id],d=active(id),g=spec.groups[d.group],isReady=d.configured&&d.key
 const primary=isReady?icon('ArrowUpRight',19)+'启动 '+spec.name:d.installed?icon('Settings2',17)+'一键配置':icon('Download',17)+'一键安装并配置'
 return `<article class="client-card" data-client="${id}">
   <div class="app-head">${mark(id)}<div><h3>${spec.name}</h3><small>${spec.vendor}</small></div>${status(id)}</div>
   <div class="group-label"><span>${isReady?'当前分组':'预设分组'}</span><span>${g[2]}</span></div>
   ${button('group:'+id,`<span>${g[0]}</span>${d.group===0?'<b>推荐</b>':''}<small>${g[1]}</small>${icon('ChevronDown',16)}`,'group-picker','选择 '+spec.name+' 分组')}
   <div class="actions">${button((isReady?'launch:':'run:')+id,primary,'btn '+(isReady?'primary':'soft'))}
   ${button('details:'+id,icon('Ellipsis',21),'btn square','更多 '+spec.name+' 操作')}</div>
 </article>`
}
function activityList(){
 const list=current().activity.slice(0,3)
 return `<section><div class="section-title"><h2>最近活动</h2>${button('activity','查看全部'+icon('ChevronRight',15),'muted-link')}</div>
 <div class="log-list">${list.map(row).join('')}</div></section>`
}
function row(r){
 const detail=typeof r.desc==='number'?money(r.desc):r.desc
 return `<div class="log-row">${glyph(...tags[r.type],16)}<div class="log-content"><strong>${r.title}</strong>${detail?`<span>${detail}</span>`:''}</div><time>${r.time}</time></div>`
}
function home(){
 return `${metrics()}
   <section><div class="section-title"><h2>我的应用</h2>
   ${button('scan',icon('ScanLine',16)+'环境检测','muted-link')}</div>
   <div class="card-grid">${ids.map(clientCard).join('')}</div></section>
   ${activityList()}`
}
function login(){
 return `<div class="login-page"><div class="login-top">${brand()}${prototypeBar()}</div>
  <div class="login-wrap"><div class="login-box">
   <div class="login-art"></div>
   <div class="login-body"><div class="login-icons">${ids.map(id=>mark(id,50)).join('')}</div>
    <h1>登录 Zkee</h1><p>一次登录，配置 Codex、Claude 和 WorkBuddy。</p>
    <div class="identity"><span class="avatar">林</span><span>林舟<small>linzhou@example.com</small></span><span class="demo-tag">演示账号</span></div>
    ${button('login','使用 Zkee 账号登录'+icon('ArrowRight',18),'btn primary full')}
    <div class="login-hint">${icon('ShieldCheck',15)} 仅模拟网站授权，无需输入密码或密钥</div>
   </div>
  </div></div></div>`
}
function render(toTop=false){
 document.documentElement.dataset.theme=prefs.dark?'dark':'light'
 document.title='Zkee Switch · '+(current().online?nav[page][1]:'登录')+' · 交互原型'
 if(!current().online){app.innerHTML=login();window.scrollTo(0,0);return}
 const views={home,usage,backups,devices,settings,help}
 app.innerHTML=`<div class="shell">${sidebar()}<main><div class="main-inner">${header()}${views[page]()}</div></main></div>`
 if(toTop)window.scrollTo(0,0)
}
