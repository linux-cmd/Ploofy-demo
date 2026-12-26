// Larger set pieces: the hero turntable, the check-engine light, instrument gauges, start and
// finish gates, and the glass card behind the chapter text.
import {THREE} from '../scene.js'
import {Text3D} from './text3d.js'
import {Label} from './kit.js'
import {glowSprite, fxTime} from './fx.js'

export const NEON = {cyan: 0x70d0b1, magenta: 0xa7a4e6, violet: 0x7f8fa3, amber: 0xe8ac6c}
const glowMat = (color, k = 1.6) => new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(k), toneMapped: false})

// A dark metal turntable with neon rings and light beams, for the robot on the title set.
export function turntable(radius = 4.2) {
  const group = new THREE.Group()
  const metal = new THREE.MeshStandardMaterial({color: 0x12161c, roughness: 0.5, metalness: 0.7})
  const base = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius * 1.06, 0.36, 96), metal)
  base.position.y = 0.18
  base.receiveShadow = base.castShadow = true
  const top = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.9, radius * 0.9, 0.06, 96),
    new THREE.MeshStandardMaterial({color: 0x171d24, roughness: 0.55, metalness: 0.4}))
  top.position.y = 0.39
  top.receiveShadow = true
  const spinner = new THREE.Group()
  spinner.position.y = 0.42
  const ringA = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.0, 0.045, 10, 160), glowMat(NEON.cyan))
  const ringB = new THREE.Mesh(new THREE.TorusGeometry(radius * 0.72, 0.03, 10, 140), glowMat(NEON.magenta))
  for (const r of [ringA, ringB]) r.rotation.x = Math.PI / 2
  ringA.position.y = -0.06
  // Dashed segments around the deck that turn with it.
  const segMat = glowMat(NEON.violet, 1.3)
  for (let i = 0; i < 36; i++) {
    const a = i / 36 * Math.PI * 2, s = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.03, 0.08), segMat)
    s.position.set(Math.cos(a) * radius * 0.82, 0.02, Math.sin(a) * radius * 0.82)
    s.rotation.y = -a + Math.PI / 2
    spinner.add(s)
  }
  spinner.add(ringB)
  // Tall soft beams that rise from the rim.
  const beamMat = new THREE.ShaderMaterial({transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {uColor: {value: new THREE.Color(NEON.cyan)}, uTime: fxTime},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 uColor;uniform float uTime;varying vec2 vUv;void main(){float a=(1.-vUv.y)*(1.-vUv.y)*(.6+.4*sin(uTime*2.+vUv.x*6.28));gl_FragColor=vec4(uColor*a*.32,1.);}'})
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.02, radius * 1.02, 7, 96, 1, true), beamMat)
  beam.position.y = 3.9
  group.add(base, top, ringA, spinner, beam)
  group.userData.tick = (t, still) => { spinner.rotation.y = still ? 0 : t * 0.35 }
  group.userData.spinner = spinner
  return group
}

// The classic engine outline from a car's dashboard, extruded, on a round badge.
function engineShape() {
  const p = [[-0.35, -0.3], [0.3, -0.3], [0.3, -0.12], [0.42, -0.12], [0.55, -0.26], [0.55, 0.22], [0.42, 0.08], [0.3, 0.08],
    [0.3, 0.25], [0.05, 0.25], [0.05, 0.38], [0.15, 0.38], [0.15, 0.45], [-0.2, 0.45], [-0.2, 0.38], [-0.1, 0.38], [-0.1, 0.25],
    [-0.35, 0.25], [-0.35, 0.12], [-0.5, 0.12], [-0.5, 0.2], [-0.56, 0.2], [-0.56, -0.2], [-0.5, -0.2], [-0.5, -0.1], [-0.35, -0.1]]
  const s = new THREE.Shape()
  p.forEach(([x, y], i) => i ? s.lineTo(x, y - 0.07) : s.moveTo(x, y - 0.07))
  s.closePath()
  return s
}
let engineGeo = null
export function checkEngineLight(size = 1) {
  const group = new THREE.Group()
  engineGeo ??= new THREE.ExtrudeGeometry(engineShape(), {depth: 0.12, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.015, bevelSegments: 2})
  const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.14, 64),
    new THREE.MeshStandardMaterial({color: 0x0d1115, roughness: 0.3, metalness: 0.6}))
  badge.rotation.x = Math.PI / 2
  const rimMat = new THREE.MeshBasicMaterial({color: 0x3a2a10, toneMapped: false})
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.045, 10, 96), rimMat)
  const iconMat = new THREE.MeshBasicMaterial({color: 0x3a2a10, toneMapped: false})
  const icon = new THREE.Mesh(engineGeo, iconMat)
  icon.scale.setScalar(1.05)
  icon.position.z = 0.04
  const halo = glowSprite(NEON.amber, 3.2, 0)
  halo.position.z = -0.1
  group.add(halo, badge, rim, icon)
  group.scale.setScalar(size)
  const off = new THREE.Color(0x2e2412), on = new THREE.Color(NEON.amber).multiplyScalar(2.2), c = new THREE.Color()
  let level = 0
  group.userData.set = (lit, dt, still) => {
    level = still ? (lit ? 1 : 0) : level + ((lit ? 1 : 0) - level) * Math.min(1, dt * 10)
    const blink = lit && !still ? 0.75 + 0.25 * Math.sin(fxTime.value * 9) : 1
    c.copy(off).lerp(on, level * blink)
    iconMat.color.copy(c)
    rimMat.color.copy(off).lerp(on, level * 0.7)
    halo.material.opacity = level * 0.9 * blink
  }
  group.userData.set(false, 1, true)
  return group
}

// A round instrument with a tick ring, a live needle, an optional target needle and a value readout.
export function gauge({max, label, unit, color = NEON.cyan, ticks = 5, radius = 0.9}) {
  const group = new THREE.Group()
  const face = new THREE.Mesh(new THREE.CircleGeometry(radius, 64),
    new THREE.MeshStandardMaterial({color: 0x0c1014, roughness: 0.4, metalness: 0.5}))
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.05, 10, 96), new THREE.MeshStandardMaterial({color: 0x3c4550, roughness: 0.25, metalness: 0.8}))
  group.add(face, bezel)
  // Sweep runs from -135 to +135 degrees.
  const a0 = Math.PI * 1.25, sweep = Math.PI * 1.5
  const angle = v => a0 - sweep * Math.max(0, Math.min(1, v / max))
  group.userData.setMax = m => { max = m }
  const arc = new THREE.Mesh(new THREE.RingGeometry(radius * 0.8, radius * 0.86, 64, 1, a0 - sweep, sweep),
    new THREE.MeshBasicMaterial({color: 0x252d36}))
  arc.position.z = 0.01
  const live = new THREE.Mesh(new THREE.RingGeometry(radius * 0.79, radius * 0.87, 64, 1, a0, 0.001), glowMat(color, 1.4))
  live.position.z = 0.015
  group.add(arc, live)
  const tickMat = new THREE.MeshBasicMaterial({color: 0x9099a6})
  for (let k = 0; k <= ticks; k++) {
    const a = angle(max * k / ticks), t = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.14, 0.01), tickMat)
    t.position.set(Math.cos(a) * radius * 0.68, Math.sin(a) * radius * 0.68, 0.02)
    t.rotation.z = a - Math.PI / 2
    group.add(t)
  }
  const needle = (c, w, len) => {
    const pivot = new THREE.Group()
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, w, 0.03), glowMat(c, 1.5))
    m.position.x = len / 2
    pivot.add(m)
    pivot.position.z = 0.05
    group.add(pivot)
    return pivot
  }
  const target = needle(0xe2e6ea, 0.03, radius * 0.72)
  const hand = needle(color, 0.06, radius * 0.82)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 24), new THREE.MeshStandardMaterial({color: 0xe2e6ea, metalness: 0.6, roughness: 0.3}))
  hub.rotation.x = Math.PI / 2
  hub.position.z = 0.07
  group.add(hub)
  // The reading sits in the open lower part of the dial; the name sits under the dial.
  const title = new Text3D(label, {size: radius * 0.2, align: 'center', color: 0x9da7b3, flip: false})
  title.position.set(0, -radius - 0.12, 0.04)
  // The reading changes every sample, so it is a flat label rather than extruded text.
  const value = new Label('', {size: radius * 0.22, color: '#' + new THREE.Color(color).getHexString(), panel: null, border: null, pad: 0.02, align: 'center', valign: 'middle'})
  value.position.set(0, -radius * 0.42, 0.06)
  group.add(title, value)
  let shown = 0, lastA = a0
  group.userData.set = (v, goal, dt, still) => {
    const known = v !== null
    shown = still ? (v ?? 0) : shown + ((v ?? 0) - shown) * Math.min(1, dt * 8)
    hand.rotation.z = angle(shown)
    hand.visible = known
    target.visible = goal !== undefined && goal !== null
    if (target.visible) target.rotation.z = angle(goal)
    const a = angle(shown)
    if (Math.abs(a - lastA) > 0.004) {
      lastA = a
      live.geometry.dispose()
      live.geometry = new THREE.RingGeometry(radius * 0.79, radius * 0.87, 48, 1, a, Math.max(0.001, a0 - a))
    }
    value.set(known ? v.toFixed(unit === 'A' ? 1 : 2) + ' ' + unit : 'No data')
  }
  return group
}

// A gate across a lane: two posts and a lit beam.
export function gate(width, color) {
  const group = new THREE.Group()
  const post = new THREE.MeshStandardMaterial({color: 0x1b2027, roughness: 0.3, metalness: 0.7})
  for (const z of [-width / 2, width / 2]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.9, 0.14), post)
    p.position.set(0, 0.95, z)
    p.castShadow = true
    group.add(p)
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, width + 0.14), post)
  beam.position.y = 1.9
  const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.05, width), glowMat(color, 1.8))
  strip.position.set(0.09, 1.9, 0)
  group.add(beam, strip)
  return group
}

// Glass card behind the chapter text, drawn with a rounded-rectangle shader so it stays crisp at any size.
export function glassCard({bar = true, fill = 0.74} = {}) {
  const mat = new THREE.ShaderMaterial({transparent: true, depthWrite: false,
    uniforms: {uSize: {value: new THREE.Vector2(4, 2)}, uA: {value: new THREE.Color(NEON.cyan)}, uB: {value: new THREE.Color(NEON.magenta)}, uOpacity: {value: 1}, uBar: {value: bar ? 1 : 0}, uFill: {value: fill}},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform vec2 uSize;uniform vec3 uA,uB;uniform float uOpacity,uBar,uFill;varying vec2 vUv;
      float box(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
      void main(){vec2 p=(vUv-.5)*uSize;float d=box(p,uSize*.5,min(.22,min(uSize.x,uSize.y)*.3));
        float inside=1.-smoothstep(-.01,.01,d);
        float border=(1.-smoothstep(.0,.035,abs(d+.02)))*inside;
        vec3 edge=mix(uA,uB,vUv.x);
        float sheen=smoothstep(.0,1.,vUv.y)*.06;
        vec3 fill=vec3(.03,.045,.12)+sheen;
        vec3 c=mix(fill,edge*1.6,border);
        float bar=uBar*step(p.x,-uSize.x*.5+.09)*step(-uSize.y*.5+.25,p.y)*step(p.y,uSize.y*.5-.25);
        c=mix(c,edge*1.8,bar*inside);
        gl_FragColor=vec4(c,inside*mix(uFill,1.,max(border,bar))*uOpacity);}`})
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat)
  m.userData.size = (w, h) => { m.scale.set(w, h, 1); mat.uniforms.uSize.value.set(w, h) }
  return m
}
