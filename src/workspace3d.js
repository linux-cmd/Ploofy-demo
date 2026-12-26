// The workspace borrows Aarav's actual robot geometry. UI stays in the DOM; only the
// physical replay lives in WebGL, so the readings remain readable with any camera angle.
import {THREE, makeRobot, makeText, createRenderer, quality, damp, palette} from './scene.js'
import {motion} from './motion.js'
const C={floor:0x0b1017,lane:0x17232b,grid:0x35434d,edge:0x53626d,signal:0x78d7b6,alert:0xe6ad6c}
const LENGTH=12
function plane(w,h,color,y,z=0){
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshStandardMaterial({color,roughness:.88,metalness:.04}))
  mesh.rotation.x=-Math.PI/2;mesh.position.set(0,y,z);mesh.receiveShadow=true
  return mesh
}
function lineBox(color,w=.02,h=.015,d=.02){
  return new THREE.Mesh(new THREE.BoxGeometry(w,h,d),new THREE.MeshBasicMaterial({color,toneMapped:false}))
}
function studioLane(scale){
  const group=new THREE.Group()
  const toX=m=>-LENGTH/2+LENGTH*m/scale
  group.add(plane(13.2,2.8,C.lane,.012))
  for(const z of [-1.4,1.4]){
    const edge=lineBox(C.edge,13.2,.014,.025);edge.position.set(0,.024,z);group.add(edge)
  }
  const center=new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-6.6,.029,0),new THREE.Vector3(6.6,.029,0)]),new THREE.LineDashedMaterial({color:C.edge,dashSize:.16,gapSize:.16}))
  center.computeLineDistances();group.add(center)
  for(let n=0;n<=5;n++){
    const m=scale*n/5,x=toX(m)
    const tick=lineBox(C.edge,.018,.012,.38);tick.position.set(x,.035,1.21);group.add(tick)
    const text=makeText(Number(m.toFixed(1))+' m',{size:.24,color:'#9eabb6',weight:600})
    text.position.set(x,.12,1.64);group.add(text)
  }
  const trail=lineBox(C.signal,1,.022,.085),gap=lineBox(C.alert,1,.023,.105)
  trail.position.set(0,.036,-.83);gap.position.set(0,.038,-.83);group.add(trail,gap)
  function segment(mesh,a,b){
    mesh.position.x=(a+b)/2;mesh.scale.x=Math.max(.001,Math.abs(a-b));mesh.visible=Math.abs(a-b)>.015
  }
  return {group,toX,update(expected,observed,lastKnown){
    const end=observed??lastKnown
    segment(trail,toX(0),toX(end));trail.material.color.set(observed===null?C.edge:C.signal)
    segment(gap,toX(end),toX(expected));gap.visible=gap.visible&&observed!==null
  }}
}
export function mount(host,onLost,onViewChange){
  const q=quality(),canvas=document.createElement('canvas')
  canvas.setAttribute('aria-hidden','true')
  const renderer=createRenderer(canvas,{...q,dpr:Math.min(q.dpr,1.65),softShadows:true},{opaque:true})
  renderer.setClearColor(0x10151b,1);host.prepend(canvas)
  const scene=new THREE.Scene()
  scene.background=new THREE.Color(0x10151b)
  scene.add(new THREE.HemisphereLight(0xd9e8ed,0x24313a,1.55))
  const key=new THREE.DirectionalLight(0xf5fff8,2.4);key.position.set(-3,9,6);key.castShadow=q.shadows
  if(q.shadows){key.shadow.mapSize.set(1536,1536);Object.assign(key.shadow.camera,{left:-8,right:8,top:8,bottom:-8,near:.1,far:30});key.shadow.normalBias=.04}
  scene.add(key,key.target)
  const fill=new THREE.DirectionalLight(0xa4c2d2,.85);fill.position.set(6,3,-5);scene.add(fill)
  scene.add(plane(36,36,C.floor,0))
  const grid=new THREE.GridHelper(34,34,C.grid,C.grid)
  grid.position.y=.006;grid.material.transparent=true;grid.material.opacity=.36;scene.add(grid)
  const camera=new THREE.OrthographicCamera(-8,8,4,-4,.1,80)
  const bot=makeRobot({halo:false}),ghost=makeRobot({ghost:true,halo:false})
  // Changing a local material leaves the cinematic film's original look intact.
  bot.group.traverse(o=>{
    if(o.isMesh&&o.material?.color?.getHex()===palette.blue){o.material.color.set(0x529e88);o.material.roughness=.56;o.material.metalness=.26}
  })
  bot.group.scale.setScalar(1.65);ghost.group.scale.setScalar(1.65);scene.add(bot.group,ghost.group)
  let lane,frames=[],events=[],index=0,targetX=0,targetG=0,x=0,gx=0,lastKnown=0,view='iso',az=.25,elevation=.65
  let raf=0,lastTime=0,time=0,drag=null,lost=false,visible=true
  function dropLane(){
    if(!lane)return
    scene.remove(lane.group)
    lane.group.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()})
  }
  function load(f,e,scale){
    frames=f;events=e;dropLane();lane=studioLane(scale);scene.add(lane.group);update(Math.min(index,f.length-1),true)
  }
  function update(i,snap=false){
    if(!lane||lost)return
    index=i;const f=frames[index]
    lastKnown=0;for(let k=index;k>=0;k--)if(frames[k].observed!==null){lastKnown=frames[k].observed;break}
    targetX=lane.toX(f.observed??lastKnown);targetG=lane.toX(f.expected)
    if(snap||motion.reduced){x=targetX;gx=targetG}
    const active=events.find(e=>e.start<=i&&i<=e.end)
    bot.setStatus(active?.kind??(f.observed===null?'unknown':'ok'))
    lane.update(f.expected,f.observed,lastKnown)
    kick()
  }
  function cameraPose(){
    const aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight)
    // Wide consoles frame the full track; narrow screens keep the same scale along the lane.
    const narrow=aspect<1.6&&view!=='top'
    const width=narrow?10.7:Math.max(14.7,aspect*4.75),height=width/aspect
    const focus=narrow?(x+gx)*.5:0
    Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2})
    const e=view==='top'?Math.PI/2-.003:elevation
    const a=view==='top'?0:az,r=16
    camera.position.set(focus+Math.sin(a)*Math.cos(e)*r,Math.sin(e)*r,Math.cos(a)*Math.cos(e)*r)
    camera.lookAt(focus,.05,0);camera.updateProjectionMatrix()
  }
  function resize(){
    if(lost||!canvas.clientWidth||!canvas.clientHeight)return
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);kick()
  }
  function kick(){if(!lost&&visible&&!raf)raf=requestAnimationFrame(frame)}
  function frame(now){
    raf=0;if(!lane||lost||!visible)return
    const dt=lastTime?Math.min(.05,(now-lastTime)/1000):.016;lastTime=now
    const still=motion.reduced;time+=still?0:dt
    x=still?targetX:damp(x,targetX,13,dt);gx=still?targetG:damp(gx,targetG,13,dt)
    bot.group.position.x=x;ghost.group.position.x=gx
    const f=frames[index],moving=Math.abs(x-targetX)+Math.abs(gx-targetG)>.002
    bot.setOpacity(f.observed===null?.34:1)
    bot.tick(time,still?0:dt,moving?(f.encoder_mps??0):0);ghost.tick(time,still?0:dt,moving?f.expected_mps:0)
    cameraPose();renderer.render(scene,camera)
    if(moving&&!still)kick();else lastTime=0
  }
  function setView(v){view=v;if(v==='iso'){az=.25;elevation=.65}kick()}
  canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,az,elevation};canvas.setPointerCapture(e.pointerId)})
  canvas.addEventListener('pointermove',e=>{
    if(!drag)return
    if(view!=='iso'){view='iso';onViewChange?.('iso')}
    az=Math.max(-.95,Math.min(.95,drag.az+(e.clientX-drag.x)*.006))
    elevation=Math.max(.35,Math.min(1.23,drag.elevation+(e.clientY-drag.y)*.004));kick()
  })
  canvas.addEventListener('pointerup',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null)
  canvas.addEventListener('webglcontextlost',()=>{
    lost=true;cancelAnimationFrame(raf);canvas.remove();onLost?.()
  })
  new ResizeObserver(resize).observe(host)
  new IntersectionObserver(([e])=>{visible=e.isIntersecting;kick()}).observe(host)
  motion.on(()=>{if(lane)update(index,true)})
  resize()
  return {load,update,setView}
}
