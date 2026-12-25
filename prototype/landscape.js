// Original illustration drawn locally, with a repeatable seed for the treeline.
function alpineLake(night=false){
  const canvas=document.createElement('canvas')
  const W=1280,H=230
  canvas.width=W*2;canvas.height=H*2
  const c=canvas.getContext('2d')
  c.scale(2,2)
  let seed=314
  function random(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
  function gradient(x,y,X,Y,...stops){
    const g=c.createLinearGradient(x,y,X,Y)
    stops.forEach((s,i)=>Array.isArray(s)?g.addColorStop(...s):g.addColorStop(i/(stops.length-1),s))
    return g
  }
  function box(x,y,w,h,style){c.fillStyle=style;c.fillRect(x,y,w,h)}
  function polygon(points,fill){
    c.beginPath();for(const p of points)c.lineTo(...p)
    c.closePath();c.fillStyle=fill;c.fill()
  }
  const sky=gradient(0,0,0,165,'#88b8fa','#bedcff','#fff0dc')
  box(0,0,W,H,sky)
  const sx=933,sy=72
  const glow=c.createRadialGradient(sx,sy,15,sx,sy,211)
  glow.addColorStop(0,'#fff6d7');glow.addColorStop(.25,'#ffdfbb9f');glow.addColorStop(1,'#fff2d100')
  box(620,0,620,170,glow)
  c.fillStyle='#fffdee';c.beginPath();c.arc(sx,sy,26,0,Math.PI*2);c.fill()
  function cloud(x,y,w,h,a){
    c.beginPath();c.moveTo(x,y)
    for(let i=0;i<11;i++){
      const k=h*Math.sin(i/11*Math.PI)*(.22+random()*.82)
      c.quadraticCurveTo(x+w*(i+.4)/11,y-k*1.85,x+w*(i+1)/11,y-k*.58)
    }
    c.lineTo(x+w,y+1); c.lineTo(x+w*.4,y+h*.15)
    c.fillStyle='rgba(255,255,255,'+a+')';c.fill()
  }
  cloud(408,53,280,15,.39);cloud(680,24,113,7,.46);cloud(1010,40,195,12,.4)
  cloud(860,86,154,4,.54);cloud(560,66,335,6,.28);cloud(963,52,113,3,.42)
  for(let i=0;i<36;i++)cloud(450+random()*800,12+random()*94,35+random()*128,1+random()*1.8,.14)
  function rough(points,scale){
    let out=[points[0]]
    function append(a,b){
      const dx=b[0]-a[0]
      if(dx<3){out.push(b);return}
      const m=[a[0]+dx*.49,(a[1]+b[1])/2+(random()-.5)*Math.pow(dx,.68)*scale]
      append(a,m);append(m,b)
    }
    for(let i=1;i<points.length;i++)append(points[i-1],points[i])
    return out
  }
  function ridge(points,color,bottom=163,noise=.54){
    const silhouette=rough(points,noise)
    polygon([...silhouette,[points.at(-1)[0],bottom],[points[0][0],bottom]],color)
    return silhouette
  }
  ridge([[300,119],[505,67],[566,84],[675,56],[730,93],[778,67],[826,97],[843,90],[900,109],[930,102],[951,110],[1003,72],[1038,79],[1115,57],[1279,106]],gradient(0,45,0,152,'#90b3e0','#c4d4ed','#ffeeda'),164,.96)
  // Faceted granite ranges and the snow catching the morning light.
  function summit(x,y,w,h){
    c.save();c.translate(x,y);c.scale(w/180,h/110)
    const skyline=rough([[-191,110],[-133,76],[-98,62],[-72,35],[-62,38],[-34,22],[-24,24],[0,0],[17,18],[26,16],[54,40],[67,39],[96,62],[124,69],[184,110]],.78)
    polygon(skyline,gradient(0,0,0,110,'#638dd3','#83ace9','#c3d4ef'));c.clip()
    polygon([[0,0],[14,48],[42,67],[75,97],[181,113],[168,41],[0,-20]],gradient(0,15,0,106,'#adc9f5','#dee6fb'))
    polygon([[-71,30],[-82,64],[-120,98],[-61,67],[-49,58],[-35,60],[-18,20]],'#a9c6ef')
    polygon([[-5,2],[-10,25],[-47,68],[-26,58],[-3,39],[14,48]],'#77a1da')
    polygon([[28,13],[32,41],[57,64],[82,72],[72,39]],'#84a6df')
    polygon([[-135,32],[-103,68],[-71,38],[-72,56],[-61,47],[-36,32],[-48,53],[-19,33],[-4,11],[4,38],[16,43],[31,62],[21,32],[47,47],[33,27],[74,62],[65,42],[152,83],[141,-10],[-130,-20]],'#f2f7ff')
    polygon([[3,-3],[-16,20],[-44,37],[-30,22],[-63,40],[-91,37],[-28,-4]],'#ccddf6')
    c.restore()
  }
  summit(1100,25,190,138);summit(740,54,171,111)
  ridge([[340,97],[520,89],[571,73],[660,118],[715,103],[792,125],[822,116],[888,135],[951,125],[984,113],[1030,108],[1062,83],[1118,96],[1198,43],[1280,64]],gradient(0,57,0,158,'#6392d7','#7fa8e8','#b7d4f1'),164,.7)
  ridge([[300,92],[528,80],[590,98],[687,112],[717,129],[773,132],[819,145],[867,142],[897,152],[1000,132],[1068,122],[1123,98],[1192,99],[1280,69]],gradient(0,90,0,162,'#487ecb','#759edc','#afc9ee'))
  box(0,160,1280,70,gradient(0,160,0,230,'#9ac1f2','#79bfec','#448cce'))
  const reflect=gradient(770,0,1095,0,'#ffefd300','#fff5dece','#ffefd300')
  box(770,160,325,70,reflect)
  for(let i=0;i<400;i++){
    const y=random()*70
    box(420+random()*810,160+y,random()*28+1,.25+random()*.85,random()>.45?'#ffffff61':'#729fc935')
  }
  for(let i=0;i<60;i++)box(sx-28+(random()-.5)*65,160+random()*65,random()*44+3,.5+random(), '#fff9dbb0')
  function pine(x,y,h,color){
    let pts=[[x,y-h]]
    const right=[]
    for(let i=0;i<9;i++){
      const t=.16+i*.095,w=h*(.035+.132*t)
      pts.push([x-w*(.55+random()*.58),y-(1-t)*h],[x-w*.46,y-(1-t+.027)*h])
      right.unshift([x+w*.48,y-(1-t+.03)*h],[x+w*(.6+random()*.53),y-(1-t)*h])
    }
    polygon([...pts,[x-1,y+2],[x+1,y+2],...right],color)
  }
  function grove(points,base,n,high,color,noise=.42){
    const path=ridge(points,color,base,noise)
    for(let i=0;i<n;i++){
      const [x,y]=path[Math.floor(random()*(path.length-1))]
      pine(x,y+2,high*(.18+random()*.93),color)
    }
  }
  grove([[950,161],[987,153],[1031,151],[1092,129],[1150,120],[1218,66],[1280,62]],162,330,7,'#4779be')
  grove([[326,108],[591,110],[694,134],[722,149],[792,160],[838,166]],166,450,9,'#5587ca')
  grove([[1018,175],[1082,162],[1111,146],[1157,144],[1217,118],[1280,79]],175,335,12,'#345fa4')
  grove([[320,93],[535,127],[633,143],[687,142],[741,165],[807,178]],179,260,16,'#3c6caf')
  // A single white sail on the lake.
  c.fillStyle='#355083'; c.fillRect(880,149,1.05,43)
  polygon([[879,151],[879,187],[856,187]],'#fffcf0')
  polygon([[883,159],[883,187],[898,187]],'#fff7d8')
  polygon([[854,189],[905,189],[898,194],[861,194]],'#29457c')
  polygon([[857,195],[901,195],[879,199]],'#3873a890')
  for(let i=0;i<14;i++)box(865+random()*23,197+random()*21,random()*15,.85,'#ffffff8a')
  grove([[978,234],[1068,205],[1130,184],[1211,165],[1280,139]],232,210,25,'#254f90')
  grove([[1034,234],[1115,217],[1193,196],[1280,151]],238,153,37,'#1a3e78')
  for(const [x,y,h] of [[1216,194,83],[1180,221,87],[1147,218,63],[1252,190,118],[1274,180,119],[1095,227,38]])pine(x,y,h,'#16386c')
  for(const [x,y,w] of [[794,44,13],[818,37,9],[807,56,8],[850,35,6]]){
    c.strokeStyle='#435c86';c.lineWidth=1.45;c.beginPath();c.moveTo(x-w*.5,y-2)
    c.quadraticCurveTo(x-1,y-2,x,y+1);c.quadraticCurveTo(x+1,y-3,x+w*.52,y-3);c.stroke()
  }
  box(0,0,W,H,gradient(0,0,815,0,'#edf4ff',[.34,'#e8f1ff'],[.57,'#e6f0fffa'],[.75,'#e3efffd1'],[.93,'#d1e6ff27'],'#d1e6ff00'))
  if(night){
    c.globalCompositeOperation='multiply'
    box(0,0,W,H,gradient(0,0,0,H,'#172449',[.47,'#6984b4'],[.71,'#627da8'],'#23385f'))
    c.globalCompositeOperation='source-over'
    const halo=c.createRadialGradient(sx,sy,8,sx,sy,110)
    halo.addColorStop(0,'#c2dcffab');halo.addColorStop(1,'#9fc7ff00')
    box(sx-110,sy-110,220,220,halo)
    c.fillStyle='#e5f1ff';c.beginPath();c.arc(sx,sy,26,0,Math.PI*2);c.fill()
    for(let i=0;i<105;i++){
      const x=540+random()*725,y=3+random()*58
      if(y>24 && (x>1020||x<790))continue
      c.fillStyle='rgba(255,255,255,'+(.28+random()*.61)+')'
      c.beginPath();c.arc(x,y,.35+random()*.84,0,Math.PI*2);c.fill()
    }
    box(0,0,W,H,gradient(0,0,830,0,'#1c273c',[.6,'#1f304a'],[.8,'#233554cb'],'#24395900'))
  }
  return canvas.toDataURL('image/png')
}
document.documentElement.style.setProperty('--scenery','url('+alpineLake()+')')
document.documentElement.style.setProperty('--night','url('+alpineLake(true)+')')
