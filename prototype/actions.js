function saveBackup(id,label){
 const {configured,group,custom}=active(id)
 current().backups.unshift({id,label,group,configured,custom,time:'今天 '+new Date().toTimeString().slice(0,5)})
}
function setup(id){
 const d=active(id), c=clients[id],g=c.groups[d.group],installed=d.installed
 progress(installed?'配置 '+c.name:'安装并配置 '+c.name,[
  ...(installed?['检查现有安装和配置']:['从 '+official(id)+' 获取安装包',platform==='mac'?'将 '+c.name+' 放入“应用程序”':'安装 '+c.name+' 桌面版']),
  d.key?'关联本机专属密钥':'自动创建本机专属密钥',
  '保存原配置并应用 '+g[0],'验证 Zkee 连接'
 ],()=>{
  saveBackup(id,d.configured?'重新配置前':'首次接入前')
  Object.assign(d,{key:true,installed:true,configured:true,custom:false})
  log('setup',c.name+(installed?' 配置已更新':' 安装并配置完成'),g[0]);render()
  if(prefs.autoLaunch){start(id);return}
  pop('配置完成',`<div class="centered"><div class="success-mark">${mark(id,64)}${icon('CircleCheck',22)}</div>
  <h3>${c.name} 已就绪</h3><p>已应用 ${g[0]}，无需再登录官方账号。</p></div>`+
  infoRows([['默认模型',g[2]],['配置备份','已保存至本机'],['连接检查','通过 · 模拟结果']]),
  button('close','稍后启动','btn')+confirmBtn('launch:'+id,'启动 '+c.name+icon('ArrowUpRight',16)))
 },id)
}
function start(id){
 if(!active(id).configured||!active(id).key){detail(id);return}
 if(!prefs.safeLaunch){completeLaunch(id);return}
 progress('正在打开 '+clients[id].name,['确认设备授权与当前分组','连接 Zkee'],()=>completeLaunch(id),id,390)
}
function authorize(){
 const pending=ids.filter(id=>!active(id).key)
 progress('登录 Zkee',['确认网站授权','同步账户可用分组',pending.length?'按推荐分组创建专属密钥':'确认本机专属密钥','检测已安装的应用'],()=>{
   current().online=true
   ids.forEach(id=>active(id).key=true)
   log('auth','已登录 Zkee',system().title)
   if(pending.length)log('ready','专属密钥已就绪','Codex、Claude 和 WorkBuddy')
   page='home';render(true);flash('登录成功，已同步可用分组')
 },'',490)
}
function changeGroup(id){
 const d=active(id),c=clients[id],n=selection
 if(n===d.group){closePop();return}
 const apply=()=>{
   const prev=c.groups[d.group][0]
   if(d.configured)saveBackup(id,'切换分组前')
   d.group=n
   log('group',(d.configured?'已切换 ':'已预选 ')+c.name+' 分组',prev+' → '+c.groups[n][0])
   render();flash(c.name+(d.configured?' 已切换至 ':' 已预选 ')+c.groups[n][0])
 }
 if(d.configured)progress('切换分组',['自动备份当前配置','更新分组与默认模型'],apply,id,435)
 else{closePop();apply()}
}
function restore(index){
 const b=current().backups[index],state=active(b.id)
 saveBackup(b.id,'恢复操作前')
 Object.assign(state,{configured:b.configured,group:b.group,custom:b.custom})
 log('backup','已恢复 '+clients[b.id].name+' 配置',snapshotName(b))
 closePop();render();flash('已恢复至'+snapshotName(b)+'，当前版本已备份')
}
function openPage(key){
 closePop();page=key;render(true)
}
function resetFilters(){usageFilter=backupFilter='all';period='today'}
function handle(cmd){
 const [op,arg,n]=cmd.split(':')
 switch(op){
 case 'nav':openPage(arg);break
 case 'first':
   first=true;db={win:sampleDevice('win',true),mac:sampleDevice('mac',true),balance:128.60,topups:[]}
   resetFilters();openPage('home');break
 case 'normal':first=false;db=regular;resetFilters();openPage('home');break
 case 'os':platform=arg;resetFilters();openPage('home');break
 case 'login':authorize();break
 case 'logout':current().online=false;openPage('home');break
 case 'close':closePop();break
 case 'money':prefs.amounts=!prefs.amounts;render();break
 case 'topup':amount=20;topUp();break
 case 'amount':amount=Number(arg);topUp();break
 case 'pay':
  db.balance+=amount;db.topups.unshift(amount);log('ready','模拟充值成功',amount)
  closePop();render();flash('演示余额已更新');break
 case 'group':selection=active(arg).group;switchGroup(arg);break
 case 'select':selection=Number(n);switchGroup(arg);modal.querySelector('.picked').focus();break
 case 'apply':changeGroup(arg);break
 case 'details':detail(arg);break
 case 'detect':
   Object.assign(active(arg),{installed:true,custom:true})
   log('ready','发现已安装的 '+clients[arg].name,'原配置待备份')
   closePop();render();flash('已跳过下载，点击一键配置即可接入');break
 case 'run':setup(arg);break
 case 'launch':start(arg);break
 case 'scan':progress('环境检测',['检查 Zkee 授权','检测本机安装情况','核对分组与连接状态'],scanResult,'',365);break
 case 'filter':usageFilter=arg;render();break
 case 'period':period=arg;render();break
 case 'backfilter':backupFilter=arg;render();break
 case 'restore':confirmRestore(Number(arg));break
 case 'undo':restore(Number(arg));break
 case 'pref':prefs[arg]=!prefs[arg];if(arg==='dark')try{localStorage.setItem('switch-demo-theme',prefs.dark?'dark':'light')}catch{}render();break
 case 'remove':
  db[arg].online=false
  for(const id of ids){Object.assign(db[arg][id],{configured:false,key:false})}
  closePop();render();flash('设备授权已撤销');break
 case 'resetok':location.reload();break
 default:extras(op,arg)
 }
}
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-do]')
 if(b&&!b.disabled)handle(b.dataset.do)
})
modal.addEventListener('cancel',e=>{e.preventDefault();closePop()})
modal.addEventListener('click',event=>{
 if(event.target!==modal)return
 const r=modal.getBoundingClientRect()
 if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closePop()
})
render()
