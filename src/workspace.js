import {analyze,findings} from './analyze.js'
import {validate} from './log.js'
import {simulateRun} from './sim.js'
import {downloadReport,formatReport} from './report.js'
import {motion} from './motion.js'

const $=id=>document.getElementById(id)
const runs={'normal':'Normal drive','motor-stall':'Motor stall','missing-encoder':'Encoder dropout'}
const colors={signal:'#70d0b1',command:'#a0adba',current:'#a7a4e6',alert:'#e8ac6c',grid:'#303945',muted:'#8b98a4'}
const rules={'encoder-gap':'Encoder gap','severe-stall':'Severe stall','sustained-lag':'Sustained lag'}
const selectors=[...document.querySelectorAll('[data-run]')]
const seconds=i=>(i/10).toFixed(1)+' s'
const distance=m=>m===null?'Unknown':m.toFixed(2)+' m'
const chart=$('chart'),ctx=chart.getContext('2d')
let capture,frames=[],events=[],index=0,selected=null,scale=1,engine='built-in',request=0,playing=0,replay3d=null,plot=null

function stop(){
  cancelAnimationFrame(playing);playing=0
  $('play').setAttribute('aria-label','Play')
  $('play-icon').setAttribute('d','M7 4l9 6-9 6z')
}
function displayError(message){
  $('error').hidden=!message;$('error').textContent=message||''
}
function status(text){$('notice').textContent=text}
function fallback(){
  replay3d=null;$('scene').querySelector('canvas')?.remove();$('fallback-track').hidden=false
  $('iso').disabled=$('top').disabled=true;$('drag-hint').hidden=true
  $('viewport-mode').textContent='2D VIEW'
  if(frames.length)render(index)
}

function checkExternal(log,result){
  if(!result||!Array.isArray(result.frames)||result.frames.length!==log.samples.length||!Array.isArray(result.events))throw Error('External result must have one frame per sample and an event list.')
  for(const [i,f] of result.frames.entries()){
    const s=log.samples[i]
    if(!f||['t_ms','expected_mps','encoder_mps','current_a'].some(k=>f[k]!==s[k])||
       !Number.isFinite(f.expected)||f.expected<0||!(f.observed===null||Number.isFinite(f.observed)&&f.observed>=0))throw Error('Invalid external frame '+(i+1)+'.')
  }
  // The exporter checks window kinds/bounds too. Reject before replacing the visible run.
  formatReport(log,result.events,'external')
  return result
}
function load(log,name,run=null,provided=null){
  validate(log)
  const result=provided==null?analyze(log):checkExternal(log,provided)
  stop();displayError('')
  capture=log;({frames,events}=result);engine=provided==null?'built-in':'external'
  selected=null
  scale=Math.max(1,Math.ceil(Math.max(...frames.map(f=>Math.max(f.expected,f.observed??0)))/5)*5)
  $('source').textContent=log.source==='simulated'?'SIMULATED':'RECORDED*'
  $('source').title=log.source==='simulated'?'Declared simulated by the log':'Recorded by declaration; origin not verified'
  $('capture').textContent=frames.length+' samples · 10 Hz'
  $('run-title').textContent=name
  $('run-title').title=name
  $('engine').textContent=engine==='built-in'?'Persistence rules v1':'External analysis · unverified'
  selectors.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.run===run)))
  $('seek').max=frames.length-1;$('seek').disabled=false;$('play').disabled=false;$('save-report').disabled=false
  const end=frames.length-1,parts=['#303946 0%']
  for(const e of events){
    const a=100*e.start/end,b=100*Math.min(end,e.end+1)/end
    parts.push('#303946 '+a+'%',colors.alert+' '+a+'% '+b+'%','#303946 '+b+'%')
  }
  parts.push('#303946 100%')
  $('seek').style.background='linear-gradient(to right,'+parts.join(',')+')'
  $('ticks').replaceChildren(...Array.from({length:6},(_,i)=>{const t=document.createElement('span');t.textContent=Number((scale*i/5).toFixed(1))+' m';return t}))
  $('badge').textContent=events.length+' alert'+(events.length===1?'':'s')
  $('badge').classList.toggle('ok',!events.length)
  $('events').replaceChildren(...events.map((event,i)=>{
    const b=document.createElement('button'),label=document.createElement('span'),number=document.createElement('span'),range=document.createElement('span')
    b.type='button';b.setAttribute('aria-pressed','false');label.className='event-type';number.className='event-idx';number.textContent=String(i+1).padStart(2,'0')
    label.append(number,document.createTextNode(event.kind==='stall'?' Stall':' Dropout'))
    range.textContent=seconds(event.start)+' – '+seconds(event.end);b.append(label,range)
    b.onclick=()=>{stop();choose(event);render(event.start)}
    return b
  }))
  replay3d?.load(frames,events,scale)
  const first=events[0]
  choose(first??null)
  render(first?Math.floor((first.start+first.end+1)/2):Math.floor(end/2),true)
}
function choose(event){
  selected=event
  const external=engine==='external'
  const f=event?{...findings[event.kind],...(external?{detail:'An externally supplied alert window. Its cause and confirmation have not been independently verified.'}:{}),...event}:external?{...findings.normal,title:'No alerts reported',detail:'The external analysis supplied no alert windows. This does not establish healthy drive behavior.',check:'Compare the raw traces and review the external analysis.'}:findings.normal
  $('title').textContent=f.title
  $('finding-status').textContent=event?'PROVISIONAL ALERT':external?'NO ALERT REPORTED':'NO RULE MATCH'
  $('finding-status').classList.toggle('ok',!event)
  $('detail').textContent=f.detail;$('check').textContent=f.check
  $('confirmation').hidden=!event
  if(event){
    $('onset').textContent=seconds(event.start);$('offset').textContent=seconds(event.end)
    const trusted=engine==='built-in'&&Number.isInteger(event.confirmedAt)
    $('confirmed').textContent=trusted?seconds(event.confirmedAt):'—'
    $('rule-name').textContent=trusted?(rules[event.evidence?.rule]??'Persistence rule'):'External result'
  }
  Array.from($('events').children).forEach((b,k)=>b.setAttribute('aria-pressed',String(events[k]===event)))
}
function render(i,snap=false){
  if(!frames.length)return
  index=Math.max(0,Math.min(frames.length-1,i))
  const f=frames[index],active=events.find(e=>e.start<=index&&index<=e.end)
  if(active&&active!==selected)choose(active)
  const lost=f.observed===null,delta=lost?null:f.expected-f.observed
  $('cursor-state').textContent=active?findings[active.kind].title:lost?'Position unknown':'No alert at cursor'
  $('cursor-state').classList.toggle('warn',!!active||lost)
  $('ex').textContent=distance(f.expected);$('ob').textContent=distance(f.observed)
  $('position-gap').textContent=delta===null?'Unknown':(delta<-.005?'−':delta>.005?'+':'')+Math.abs(delta).toFixed(2)+' m'
  $('position-gap').classList.toggle('warn',delta!==null&&Math.abs(delta)>.08&&!!active)
  $('a').textContent=f.current_a.toFixed(2)+' A';$('amps').textContent=f.current_a.toFixed(2)
  $('v').textContent=f.encoder_mps?.toFixed(2)??'Missing';$('target').textContent='Command '+f.expected_mps.toFixed(2)
  $('time').textContent=seconds(index)+' / '+seconds(frames.length-1)
  $('seek').value=index;$('seek').setAttribute('aria-valuetext',seconds(index))
  $('fallback-bot').hidden=lost;$('fallback-bot').style.left=100*(f.observed??0)/scale+'%'
  $('fallback-ghost').style.left=100*f.expected/scale+'%'
  $('fallback-trail').style.width=100*(f.observed??0)/scale+'%'
  $('fallback-gap').style.left=100*Math.min(f.expected,f.observed??f.expected)/scale+'%'
  $('fallback-gap').style.width=lost?'0%':100*Math.abs(delta)/scale+'%'
  replay3d?.update(index,snap)
  draw()
}
function draw(){
  if(!frames.length)return
  const w=chart.clientWidth,h=chart.clientHeight,d=Math.min(2,devicePixelRatio||1)
  if(w<50||h<70)return
  if(chart.width!==Math.round(w*d)||chart.height!==Math.round(h*d)){chart.width=Math.round(w*d);chart.height=Math.round(h*d)}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h)
  const L=33,R=w-11,bottom=h-22,top=11,half=(bottom-top-16)/2
  const end=frames.length-1,x=i=>L+(R-L)*i/end
  plot={L,R}
  const speedMax=Math.max(.5,Math.ceil(Math.max(...frames.map(f=>Math.max(f.expected_mps,f.encoder_mps??0)))*2)/2)
  const currentMax=Math.max(1,Math.ceil(Math.max(...frames.map(f=>f.current_a))))
  const rows=[{start:top,max:speedMax,series:[['expected_mps',colors.command,true],['encoder_mps',colors.signal,false]]},{start:top+half+16,max:currentMax,series:[['current_a',colors.current,false]]}]
  const line=(x1,y1,x2,y2,c)=>{ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()}
  ctx.lineWidth=1;ctx.font='10px '+getComputedStyle(document.documentElement).getPropertyValue('--mono')
  ctx.textBaseline='middle';ctx.textAlign='center'
  const steps=w<350?4:8
  for(let k=0;k<=steps;k++){
    const i=Math.round(end*k/steps),xx=x(i)
    line(xx,top,xx,bottom,colors.grid)
    ctx.fillStyle=colors.muted;ctx.fillText(Number((i/10).toFixed(1))+'s',xx,h-8)
  }
  for(const e of events){
    ctx.fillStyle='#a3773c27';ctx.fillRect(x(e.start),top,x(Math.min(end,e.end+1))-x(e.start),bottom-top)
    if(engine==='built-in'&&Number.isInteger(e.confirmedAt)){
      ctx.setLineDash([3,4]);line(x(e.confirmedAt),top,x(e.confirmedAt),bottom,'#ab8654');ctx.setLineDash([])
    }
  }
  ctx.textAlign='right'
  for(const row of rows){
    const y=v=>row.start+half*(1-v/row.max)
    for(const val of [0,row.max/2,row.max]){
      line(L,y(val),R,y(val),colors.grid);ctx.fillStyle=colors.muted;ctx.fillText(Number(val.toFixed(2)),L-5,y(val))
    }
    for(const [key,color,dashed] of row.series){
      ctx.beginPath();ctx.lineWidth=dashed?1.4:2.1;ctx.strokeStyle=color;ctx.setLineDash(dashed?[5,4]:[])
      frames.forEach((f,i)=>{
        if(f[key]===null)return
        if(i===0||frames[i-1][key]===null)ctx.moveTo(x(i),y(f[key]))
        if(i<end){
          ctx.lineTo(x(i+1),y(f[key]))
          if(frames[i+1][key]!==null)ctx.lineTo(x(i+1),y(frames[i+1][key]))
        }
      })
      ctx.stroke();ctx.setLineDash([]);ctx.lineWidth=1
    }
  }
  line(x(index),top,x(index),bottom,'#e3e9ed')
  for(const row of rows){
    for(const [key,color] of row.series){
      const v=frames[index][key]
      if(v===null)continue
      ctx.beginPath();ctx.fillStyle=color;ctx.arc(x(index),row.start+half*(1-v/row.max),3.3,0,Math.PI*2);ctx.fill()
    }
  }
}
new ResizeObserver(draw).observe(chart)
function scrub(e){
  if(!frames.length||!plot)return
  stop()
  const p=(e.clientX-chart.getBoundingClientRect().left-plot.L)/(plot.R-plot.L)
  render(Math.round(p*(frames.length-1)),true)
}
chart.onpointerdown=e=>{if(e.button!==0)return;chart.setPointerCapture(e.pointerId);scrub(e)}
chart.onpointermove=e=>{if(chart.hasPointerCapture(e.pointerId))scrub(e)}
$('seek').oninput=e=>{stop();render(+e.target.value,true)}
$('reset').onclick=()=>{stop();render(0,true)}
function play(){
  if(!frames.length)return
  if(playing){stop();return}
  if(index===frames.length-1)render(0,true)
  let previous=performance.now(),position=index
  $('play').setAttribute('aria-label','Pause');$('play-icon').setAttribute('d','M6 4h3v12H6zM12 4h3v12h-3z')
  function tick(now){
    position+=(now-previous)*Number($('speed').value)/100;previous=now
    const i=Math.min(frames.length-1,Math.floor(position))
    if(i!==index)render(i)
    if(i===frames.length-1){stop();return}
    playing=requestAnimationFrame(tick)
  }
  playing=requestAnimationFrame(tick)
}
$('play').onclick=play
async function openRun(run,file){
  const ticket=++request;displayError('')
  try{
    if(file?.size>2097152)throw Error('File exceeds 2 MiB.')
    const data=file?await file.text():await (async()=>{const response=await fetch('./samples/'+run+'.json');if(!response.ok)throw Error('Sample unavailable.');return response.text()})()
    if(ticket!==request)return
    load(JSON.parse(data),file?.name??runs[run],file?null:run)
    status('Loaded '+(file?.name??runs[run]))
  }catch(err){if(ticket===request)displayError('Cannot load log. '+(err instanceof SyntaxError?'Invalid JSON.':err.message))}
}
selectors.forEach(b=>b.onclick=()=>openRun(b.dataset.run))
$('import').onclick=()=>$('file').click()
$('file').onchange=e=>{if(e.target.files.length)openRun(null,e.target.files[0]);e.target.value=''}
$('save-report').onclick=()=>{
  if(!capture)return
  try{downloadReport(formatReport(capture,events,engine));status('Report download requested.')}
  catch(err){displayError('Cannot save report. '+err.message)}
}
$('sim-form').onsubmit=e=>{
  e.preventDefault();request++
  const kind=$('fault').value,start=+$('fault-start').value,length=+$('fault-length').value
  load(simulateRun(kind,{start:10*start,length:10*length}),'Injected '+runs[kind].toLowerCase()+' · '+start+'–'+(start+length)+' s')
  render(0,true);play();status('Synthetic fault run started.')
}
function updateMotion(){ $('motion').textContent=motion.reduced?'Motion off':'Motion on';$('motion').setAttribute('aria-pressed',String(!motion.reduced)) }
motion.on(updateMotion);updateMotion();$('motion').onclick=()=>motion.set(!motion.reduced)
function camera(v){replay3d?.setView(v);$('iso').setAttribute('aria-pressed',String(v==='iso'));$('top').setAttribute('aria-pressed',String(v==='top'))}
$('iso').onclick=()=>camera('iso');$('top').onclick=()=>camera('top')
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.metaKey||e.altKey||e.repeat||e.target.closest('input,select,button,a,textarea'))return
  const k=e.key.toLowerCase()
  if(k==='k'||k===' '){e.preventDefault();play()}
  else if(k==='j'||k==='l'){stop();render(index+(k==='j'?-1:1),true)}
  else if(k==='i')$('import').click()
  else if(k==='r')$('save-report').click()
  else if('123'.includes(k)&&k.length===1)selectors[+k-1].click()
})
// Optional external integration uses the same log and result contract as the original film.
window.ploofy={loadLog(log,{label='Model output',result}={}){request++;load(log,label,null,result??null)}}
// A log handed to the intro's ploofy.loadLog arrives here after the hand-off.
let pending=null
try{pending=JSON.parse(sessionStorage.getItem('ploofy-pending-log')||'null');sessionStorage.removeItem('ploofy-pending-log')}catch{}
if(pending?.log){try{window.ploofy.loadLog(pending.log,pending.options||{})}catch(e){displayError(e.message);openRun('motor-stall')}}
else openRun('motor-stall')
import('./scene.js').then(({webglAvailable})=>{
  if(!webglAvailable())throw Error('WebGL unavailable')
  return import('./workspace3d.js')
}).then(m=>{
  replay3d=m.mount($('scene'),fallback,v=>{$('iso').setAttribute('aria-pressed',String(v==='iso'));$('top').setAttribute('aria-pressed',String(v==='top'))});$('fallback-track').hidden=true;$('drag-hint').hidden=false
  $('iso').disabled=$('top').disabled=false
  if(frames.length){replay3d.load(frames,events,scale);replay3d.update(index,true)}
}).catch(fallback)
