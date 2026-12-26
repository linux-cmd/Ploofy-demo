import {analyze,findings} from './analyze.js'
import {downloadReport,formatReport} from './report.js'
const $=id=>document.getElementById(id)
const buttons=document.querySelectorAll('[data-run]')
const seconds=i=>(i/10).toFixed(1)+' s'
const meters=m=>m===null?'Unknown':m.toFixed(2)+' m'
const chart=$('chart'), ctx=chart.getContext('2d')
let frames, events, last, scale, index, selected, animation, request=0, track3d=null

function load(log,name,run){
  const result=analyze(log)
  pause()
  ;({frames,events}=result)
  last=frames.length-1
  scale=Math.max(1,Math.ceil(Math.max(...frames.map(f=>Math.max(f.expected,f.observed)))/5)*5)
  $('ticks').innerHTML=Array.from({length:6},(_,i)=>'<span>'+Number((scale*i/5).toFixed(1))+' m</span>').join('')
  $('source').textContent=(log.source==='simulated'?'Simulated':'Recorded')+(run?' run':' · '+name)
  buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.run===run))
  $('seek').max=last
  track3d?.load(frames,events,scale)
  const bands=events.map(e=>'#ff8a3d '+100*e.start/last+'% '+100*Math.min(last,e.end+1)/last+'%')
  $('seek').style.background='linear-gradient(to right,#26304f 0%,'+
    events.map((e,i)=>'#26304f '+100*e.start/last+'%,'+bands[i]+',#26304f '+100*Math.min(last,e.end+1)/last+'%,').join('')+'#26304f 100%)'
  $('report').innerHTML='<div class="row"><h2>Run analysis</h2><span class="badge '+(events.length?'':'ok')+'">'+
    events.length+' alert'+(events.length===1?'':'s')+'</span></div><h3 id="title"></h3><div id="events"></div><p id="detail"></p><div class="check"><b>Next check</b><p id="check"></p></div><button id="save-report">Save report</button>'
  $('save-report').onclick=()=>downloadReport(formatReport(log,result.events,'built-in'))
  $('events').hidden=!events.length
  events.forEach(e=>{
    const b=document.createElement('button')
    b.textContent='▶  '+seconds(e.start)+' – '+seconds(e.end)
    b.title='Jump to '+findings[e.kind].title
    b.onclick=()=>{pause(); render(e.start)}
    $('events').append(b)
  })
  selected=null
  const first=events[0]
  render(first?Math.floor((first.start+first.end+1)/2):Math.floor(last/2))
}

function render(i){
  index=i
  const f=frames[i], active=events.find(e=>e.start<=i && i<=e.end)
  const event=active || selected || events[0]
  if(selected!==event){
    selected=event
    const finding={...findings[event?.kind??'normal'],...event}
    for(const id of ['title','detail','check']) $(id).textContent=finding[id]
    Array.from($('events').children).forEach((b,k)=>b.classList.toggle('active',events[k]===event))
  }
  $('ex').textContent=meters(f.expected)
  $('ob').textContent=meters(f.observed)
  $('bot').hidden=f.observed===null
  $('ghost').style.left=100*f.expected/scale+'%'
  $('bot').style.left=$('trail').style.width=100*f.observed/scale+'%'
  $('distance').style.width=f.observed===null?'0':100*f.expected/scale+'%'
  $('note').textContent=active?findings[active.kind].title:f.observed===null?'Position unknown':''
  $('time').textContent=seconds(i)+' / '+seconds(last)
  $('seek').value=i
  $('seek').setAttribute('aria-valuetext',seconds(i))
  $('v').textContent=f.encoder_mps?.toFixed(2)??'—'
  $('a').textContent=f.current_a.toFixed(2)
  document.getElementById("target").textContent=f.expected_mps.toFixed(2)+" m/s"
  track3d?.update(i)
  draw()
}

function draw(){
  if(!frames) return
  const w=chart.clientWidth,h=chart.clientHeight,d=devicePixelRatio
  chart.width=w*d
  chart.height=h*d
  ctx.scale(d,d)
  const x=i=>32+(w-50)*i/last
  ctx.font='12px "Segoe UI", system-ui, sans-serif'
  const line=(x1,y1,x2,y2,color)=>{
    ctx.strokeStyle=color
    ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke()
  }
  ctx.textAlign='center'
  const steps=Math.min(last,w<450?4:8)
  for(let k=0;k<=steps;k++){
    const i=Math.round(last*k/steps)
    line(x(i),10,x(i),h-30,'rgba(140,155,210,.10)')
    ctx.fillStyle='#8a96bd'
    ctx.fillText(Number((i/10).toFixed(1))+'s',x(i),h-6)
  }
  for(const e of events){
    ctx.fillStyle='rgba(255,138,61,.16)'
    ctx.fillRect(x(e.start),10,x(Math.min(last,e.end+1))-x(e.start),h-40)
  }
  ctx.textAlign='right'
  const dots=[]
  for(const [row,series] of [
    [['encoder_mps','#6f7dff'],['expected_mps','#8a95b8']],
    [['current_a','#b884ff']]
  ].entries()){
    const max=Math.max(1,Math.ceil(Math.max(...frames.map(f=>Math.max(...series.map(([key])=>f[key]))))*2)/2)
    const y=v=>10+row*110+84*(1-v/max)
    for(const v of [0,max]){
      line(32,y(v),w-18,y(v),'rgba(140,155,210,.22)')
      ctx.fillStyle='#8a96bd'
      ctx.fillText(v,26,y(v)+4)
    }
    for(const [key,color] of series){
      ctx.beginPath()
      ctx.strokeStyle=color
      ctx.lineWidth=key==='expected_mps'?2:2.5
      ctx.setLineDash(key==='expected_mps'?[6,5]:[])
      frames.forEach((f,i)=>{
        if(f[key]===null) return
        if(!i || frames[i-1][key]===null) ctx.moveTo(x(i),y(f[key]))
        if(i<last){
          ctx.lineTo(x(i+1),y(f[key]))
          if(frames[i+1][key]!==null) ctx.lineTo(x(i+1),y(frames[i+1][key]))
        }
      })
      ctx.stroke()
      ctx.lineWidth=1
      ctx.setLineDash([])
      if(frames[index][key]!==null) dots.push([y(frames[index][key]),color])
    }
  }
  line(x(index),4,x(index),h-24,'#e8ecff')
  for(const [y,color] of dots.reverse()){
    ctx.fillStyle=color;ctx.strokeStyle='#0b1124';ctx.lineWidth=2
    ctx.beginPath();ctx.arc(x(index),y,5,0,Math.PI*2);ctx.fill();ctx.stroke()
  }
}
new ResizeObserver(draw).observe(chart)
// The 3D replay loads on its own; if WebGL or the module is unavailable the 2D track stays.
import('./scene.js')
  .then(({webglAvailable})=>{ if(!webglAvailable()) throw Error('WebGL unavailable'); return import('./track3d.js') })
  .then(m=>{
    track3d=m.mount($('track'))
    $('track').classList.add('three')
    if(frames){ track3d.load(frames,events,scale); track3d.update(index) }
  })
  .catch(()=>{})
function pause(){
  cancelAnimationFrame(animation)
  animation=null
  $('play').textContent='▶'
  $('play').setAttribute('aria-label','Play')
}
$('play').onclick=()=>{
  if(!frames) return
  if(animation) return pause()
  if(index===last) render(0)
  let previous=performance.now(), position=index
  $('play').textContent='Ⅱ'
  $('play').setAttribute('aria-label','Pause')
  function tick(now){
    position+=(now-previous)*Number($('speed').value)/100
    previous=now
    const i=Math.min(last,Math.floor(position))
    if(i!==index) render(i)
    if(i===last) return pause()
    animation=requestAnimationFrame(tick)
  }
  animation=requestAnimationFrame(tick)
}
$('reset').onclick=()=>{pause();if(frames) render(0)}
$('seek').oninput=e=>{pause();if(frames) render(+e.target.value)}
function scrub(e){
  if(!frames) return
  pause()
  render(Math.max(0,Math.min(last,Math.round((e.offsetX-32)*last/(chart.clientWidth-50)))))
}
chart.onpointerdown=e=>{chart.setPointerCapture(e.pointerId);scrub(e)}
chart.onpointermove=e=>{if(chart.hasPointerCapture(e.pointerId)) scrub(e)}

async function openRun(run,file){
  const ticket=++request
  $('error').textContent=''
  try{
    if(file?.size>2097152) throw Error('File exceeds 2 MiB.')
    const data=file?await file.text():await (await fetch('./samples/'+run+'.json')).text()
    if(ticket===request) load(JSON.parse(data),file?.name,run)
  } catch(err){
    if(ticket===request) $('error').textContent='Cannot load log. '+(err instanceof SyntaxError?'Invalid JSON.':err.message)
  }
}
buttons.forEach(b=>b.onclick=()=>openRun(b.dataset.run))
$('import').onclick=()=>$('file').click()
$('file').onchange=e=>{
  if(e.target.files.length) openRun(null,e.target.files[0])
  e.target.value=''
}
openRun('motor-stall')
