// Shared 3D building blocks for the intro stage and the motion replay.
import * as THREE from '../vendor/three.bundle.min.js'
export {THREE}

export const palette = {
  bg: 0x0e1116, blue: 0x5fb39b, deep: 0x2f6b5d, orange: 0xe8ac6c, purple: 0xa7a4e6,
  green: 0x70d0b1, unknown: 0x8b96a3, ink: 0x13171d, edge: 0x2f3742, ghost: 0xb3c3c8
}

export function webglAvailable() {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch { return false }
}

// Settings for the device. Phones get 1.5x pixel density with hardware antialiasing and no
// bloom pass, which keeps edges clean at a cost their GPUs handle; desktops get 2x, bloom and
// softer shadows. The film steps down by itself if frames run slow.
export function quality() {
  const small = Math.min(innerWidth, innerHeight) < 720
  const cores = navigator.hardwareConcurrency || 8, memory = navigator.deviceMemory || 8
  const weak = cores < 4 || memory < 4
  const dpr = devicePixelRatio || 1
  return {
    // Desktops cap at 1.75: bloom at 2x on a high-density laptop screen was the other cause of stutter.
    dpr: Math.min(dpr, weak ? 1.25 : small ? 1.5 : 1.75),
    bloom: !weak && !small,
    // Phones ground objects with soft contact blobs instead of a shadow map.
    shadows: !weak && !small,
    softShadows: !small,
    extras: !weak && !small,
    shadowSize: small ? 1024 : 2048,
    env: !small,
    particles: weak ? 220 : small ? 300 : 650
  }
}

// Soft studio reflections for metal and glass, generated once from three.js's RoomEnvironment.
export function addEnvironment(scene, renderer, intensity = 0.14) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new THREE.RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = intensity
  pmrem.dispose()
}

export function createRenderer(canvas, q, {opaque = false} = {}) {
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: !opaque, powerPreference: 'high-performance'})
  renderer.setPixelRatio(q.dpr)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.shadowMap.enabled = q.shadows
  renderer.shadowMap.type = q.softShadows === false ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap
  return renderer
}

export function addLights(scene, q, spread = 12) {
  scene.add(new THREE.HemisphereLight(0xd3e2e6, 0x10161b, 0.75))
  const key = new THREE.DirectionalLight(0xffffff, 2.1)
  key.position.set(6, 11, 5)
  key.castShadow = q.shadows
  if (q.shadows) {
    key.shadow.mapSize.setScalar(q.shadowSize || 1024)
    Object.assign(key.shadow.camera, {left: -spread, right: spread, top: spread, bottom: -spread, near: 1, far: 60})
    key.shadow.bias = -0.0003
    key.shadow.normalBias = 0.02
    key.shadow.radius = 3
  }
  scene.add(key, key.target)
  const rim = new THREE.DirectionalLight(0x70d0b1, 1.2)
  rim.position.set(-8, 4, -9)
  scene.add(rim)
  const warm = new THREE.PointLight(0xe8ac6c, 5, 18, 2)
  warm.position.set(4, 3, 6)
  scene.add(warm)
  return {key, rim, warm}
}

// Fading line grid on an infinite-looking floor.
export function makeGround(size = 90, fade = 34) {
  const group = new THREE.Group()
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShadowMaterial({opacity: 0.45}))
  shadow.rotation.x = -Math.PI / 2
  shadow.receiveShadow = true
  group.add(shadow)
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {uColor: {value: new THREE.Color(0x4f9c87)}, uColor2: {value: new THREE.Color(0x6f7f99)}, uFade: {value: fade}, uTime: {value: 0}},
    vertexShader: 'varying vec3 vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `uniform vec3 uColor,uColor2;uniform float uFade;uniform float uTime;varying vec3 vW;
      float grid(vec2 p,float s){vec2 q=p/s;vec2 g=abs(fract(q-.5)-.5)/fwidth(q);return 1.-min(min(g.x,g.y),1.);}
      void main(){float d=length(vW.xz);float f=1.-smoothstep(4.,uFade,d);
        float pulse=.5+.5*sin(d*.6-uTime*1.4);
        float g=grid(vW.xz,1.)*.22+grid(vW.xz,5.)*.55;
        vec3 col=mix(uColor,uColor2,smoothstep(8.,uFade,d));
        gl_FragColor=vec4(col*(1.15+pulse*.4),g*f*(.55+pulse*.25));}`
  }))
  grid.rotation.x = -Math.PI / 2
  grid.position.y = 0.002
  group.add(grid)
  group.userData.tick = t => { grid.material.uniforms.uTime.value = t }
  return group
}

export function makeDust(count, radius = 26) {
  const pos = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    pos[i*3] = (Math.random() - 0.5) * radius * 2
    pos[i*3+1] = Math.random() * 9 + 0.3
    pos[i*3+2] = (Math.random() - 0.5) * radius * 2
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const points = new THREE.Points(geo, new THREE.PointsMaterial({
    color: 0x8fd8bf, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending
  }))
  points.userData.tick = (t, dt) => {
    const a = geo.attributes.position
    for (let i = 0; i < count; i++) {
      let y = a.array[i*3+1] + dt * 0.18
      if (y > 9.5) y = 0.3
      a.array[i*3+1] = y
    }
    a.needsUpdate = true
    points.rotation.y = t * 0.01
  }
  return points
}

const glowTexture = (() => {
  let tex
  return () => {
    if (tex) return tex
    const c = document.createElement('canvas')
    c.width = c.height = 128
    const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.25, 'rgba(255,255,255,.55)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
    tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }
})()

export function makeGlow(color, size = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: glowTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending}))
  s.scale.setScalar(size)
  return s
}

// Flat text sprite. Kept small so many can share a scene.
export function makeText(text, {size = 0.32, color = '#b3bcc6', weight = 600} = {}) {
  const c = document.createElement('canvas'), g = c.getContext('2d')
  const px = 64
  g.font = weight + ' ' + px + 'px "Segoe UI", system-ui, sans-serif'
  const w = Math.ceil(g.measureText(text).width) + 16
  c.width = w
  c.height = px + 24
  g.font = weight + ' ' + px + 'px "Segoe UI", system-ui, sans-serif'
  g.fillStyle = color
  g.textBaseline = 'middle'
  g.fillText(text, 8, c.height / 2)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: tex, transparent: true, depthWrite: false}))
  s.scale.set(size * c.width / c.height, size, 1)
  return s
}

function treadTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 16
  const g = c.getContext('2d')
  g.fillStyle = '#151920'
  g.fillRect(0, 0, 128, 16)
  g.fillStyle = '#2f3742'
  for (let x = 0; x < 128; x += 16) g.fillRect(x, 0, 7, 16)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(3, 1)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

const statusColor = {ok: palette.green, stall: palette.orange, missing: palette.orange, unknown: palette.unknown, idle: palette.blue}

// The Ploofy robot from the logo, facing +x. Height about 1.05 units.
// Robot geometry is shared by every robot on screen, so it is built once.
let robotGeo = null
function sharedRobotGeometry() {
  if (robotGeo) return robotGeo
  const chev = new THREE.Shape()
  chev.moveTo(-0.12, 0.16); chev.lineTo(0.06, 0); chev.lineTo(-0.12, -0.16); chev.lineTo(-0.04, -0.16)
  chev.lineTo(0.14, 0); chev.lineTo(-0.04, 0.16); chev.closePath()
  robotGeo = {
    tread: new THREE.RoundedBoxGeometry(1.08, 0.28, 0.2, 5, 0.09),
    shell: new THREE.RoundedBoxGeometry(1.0, 0.44, 0.66, 6, 0.13),
    visor: new THREE.RoundedBoxGeometry(0.1, 0.32, 0.46, 5, 0.05),
    eye: new THREE.BoxGeometry(0.03, 0.1, 0.045),
    lamp: new THREE.BoxGeometry(0.03, 0.08, 0.12),
    chevron: new THREE.ExtrudeGeometry(chev, {depth: 0.02, bevelEnabled: false}),
    mast: new THREE.CylinderGeometry(0.018, 0.018, 0.32, 16),
    bulb: new THREE.SphereGeometry(0.075, 32, 20)
  }
  return robotGeo
}

export function makeRobot({ghost = false, halo: withHalo = true, eyeGlow = false} = {}) {
  const G = sharedRobotGeometry()
  const group = new THREE.Group()
  const body = new THREE.Group()
  group.add(body)
  const mats = []
  const mat = (opts) => {
    const m = ghost
      ? new THREE.MeshBasicMaterial({color: palette.ghost, transparent: true, opacity: 0.1, depthWrite: false})
      : new THREE.MeshStandardMaterial(opts)
    mats.push(m)
    return m
  }
  const parts = []
  const add = (geo, m, x, y, z, parent = body) => {
    const mesh = new THREE.Mesh(geo, m)
    mesh.position.set(x, y, z)
    mesh.castShadow = !ghost
    parent.add(mesh)
    parts.push(mesh)
    return mesh
  }
  const tread = ghost ? null : treadTexture()
  const treadMat = mat({color: 0xffffff, map: tread, roughness: 0.85, metalness: 0.1})
  for (const z of [-0.4, 0.4]) add(G.tread, treadMat, 0, 0.15, z)
  add(G.shell, mat({color: palette.blue, roughness: 0.3, metalness: 0.35}), 0, 0.42, 0)
  add(G.visor, mat({color: 0x141a20, roughness: 0.08, metalness: 0.7, envMapIntensity: 1.6}), 0.48, 0.44, 0)
  const eyeMat = mat({color: 0xffffff, emissive: 0xe2e6ea, emissiveIntensity: 2.4})
  const eyes = [-0.11, 0.11].map(z => add(G.eye, eyeMat, 0.535, 0.46, z))
  const amber = mat({color: 0xffc56b, emissive: 0xffb34d, emissiveIntensity: 2.2})
  for (const z of [-0.2, 0.2]) add(G.lamp, amber, -0.5, 0.42, z)
  // Chevron on the roof, pointing forward.
  const chevMesh = add(G.chevron, mat({color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.6}), -0.05, 0.645, 0)
  chevMesh.rotation.x = -Math.PI / 2
  // The antenna sits on a pivot so it can sway with the robot's speed changes.
  const antenna = new THREE.Group()
  antenna.position.set(-0.05, 0.64, 0)
  body.add(antenna)
  add(G.mast, mat({color: 0x3a7d6c, roughness: 0.3, metalness: 0.5}), 0, 0.16, 0, antenna)
  const lightMat = ghost ? mat() : new THREE.MeshBasicMaterial({color: palette.green, toneMapped: false})
  if (!ghost) mats.push(lightMat)
  const bulb = add(G.bulb, lightMat, 0, 0.34, 0, antenna)
  const halo = ghost || !withHalo ? null : makeGlow(palette.green, 0.7)
  if (halo) { halo.position.copy(bulb.position); antenna.add(halo) }
  // Soft glow sprites over the eyes, for screens that skip the bloom pass.
  const eyeGlows = ghost || !eyeGlow ? [] : eyes.map(e => {
    const g = makeGlow(0xe2e6ea, 0.26)
    g.material.opacity = 0.75
    g.position.copy(e.position).x += 0.02
    body.add(g)
    return g
  })

  if (ghost) {
    const lines = new THREE.LineBasicMaterial({color: 0xd0d8de, transparent: true, opacity: 0.85, depthWrite: false})
    for (const p of parts) {
      const e = new THREE.LineSegments(new THREE.EdgesGeometry(p.geometry, 30), lines)
      e.position.copy(p.position)
      e.rotation.copy(p.rotation)
      p.parent.add(e)
    }
    mats.push(lines)
  }

  let status = 'ok', blink = 0, lastSpeed = 0, accel = 0, sway = 0, swayV = 0, glitch = 0
  const color = new THREE.Color()
  return {
    group, body, bulb,
    setStatus(s) { status = s },
    setOpacity(o) {
      for (const m of mats) {
        if (m.userData.base === undefined) m.userData.base = m.opacity ?? 1
        const transparent = m.userData.base < 1 || o < 0.999
        if (m.transparent !== transparent) { m.transparent = transparent; m.needsUpdate = true }
        m.opacity = m.userData.base * o
      }
      if (halo) halo.material.opacity = o
    },
    tick(t, dt, speed = 0) {
      if (tread) tread.offset.x -= speed * dt * 2.2
      // Lean into speed changes, bob while driving, and shake when the drive is blocked.
      if (dt > 0) {
        accel += ((speed - lastSpeed) / dt - accel) * Math.min(1, dt * 6)
        lastSpeed = speed
        // A damped spring for the antenna, pushed by acceleration and road bumps.
        const push = -accel * 0.12 + (speed > 0.05 ? Math.sin(t * 11) * 0.04 : 0) + (status === 'stall' ? Math.sin(t * 37) * 0.08 : 0)
        swayV += ((push - sway) * 90 - swayV * 9) * dt
        sway += swayV * dt
      }
      antenna.rotation.z = Math.max(-0.35, Math.min(0.35, sway))
      body.position.y = speed > 0.05 ? Math.abs(Math.sin(t * 13)) * 0.014 : 0
      body.rotation.z = Math.max(-0.07, Math.min(0.07, -accel * 0.035)) + (status === 'stall' ? Math.sin(t * 40) * 0.018 : 0)
      // Hologram glitch while the encoder data is missing.
      body.position.x = 0
      body.scale.set(1, 1, 1)
      if (status === 'unknown' || status === 'missing') {
        if (glitch > 0) glitch -= dt
        else if (dt > 0 && Math.random() < dt * 4) glitch = 0.06 + Math.random() * 0.06
        if (glitch > 0) { body.position.x = (Math.random() - 0.5) * 0.12; body.scale.set(1 + (Math.random() - 0.5) * 0.08, 1 - Math.random() * 0.05, 1) }
      } else glitch = 0
      if (ghost) return
      const pulse = status === 'stall' || status === 'missing' ? 0.55 + 0.45 * Math.sin(t * 9) : 1
      color.set(statusColor[status] ?? palette.green)
      lightMat.color.copy(color).multiplyScalar(0.7 + 0.9 * pulse)
      if (halo) {
        halo.material.color.copy(color)
        halo.scale.setScalar(0.55 + 0.5 * pulse)
      }
      blink = (t % 4.2) < 0.12 ? 0.15 : 1
      for (const e of eyes) e.scale.y = blink
      for (const g of eyeGlows) g.scale.set(0.26, 0.26 * Math.max(0.3, blink), 1)
    }
  }
}

// A lane of the given world length. Positions in metres map onto x from -len/2.
export function makeLane({length = 14, metres = 14, step = 2, label, width = 1.5, textSize = 0.2}) {
  const group = new THREE.Group()
  const x0 = -length / 2, toX = m => x0 + m * length / metres
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(length + 1.8, width),
    new THREE.MeshStandardMaterial({color: palette.ink, roughness: 0.6, metalness: 0.3, transparent: true, opacity: 0.82}))
  strip.rotation.x = -Math.PI / 2
  strip.position.set(0, 0.005, 0)
  strip.receiveShadow = true
  group.add(strip)
  const edgeMat = new THREE.MeshBasicMaterial({color: palette.edge})
  for (const z of [-width / 2, width / 2]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(length + 1.8, 0.012, 0.02), edgeMat)
    e.position.set(0, 0.012, z)
    group.add(e)
  }
  const dash = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x0 - 0.6, 0.014, 0), new THREE.Vector3(-x0 + 0.6, 0.014, 0)]),
    new THREE.LineDashedMaterial({color: 0x5f6b78, dashSize: 0.22, gapSize: 0.18}))
  dash.computeLineDistances()
  group.add(dash)
  const tickMat = new THREE.MeshBasicMaterial({color: 0x5f6b78})
  for (let m = 0; m <= metres + 1e-9; m += step) {
    const tk = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.01, 0.22), tickMat)
    tk.position.set(toX(m), 0.014, width / 2 - 0.11)
    group.add(tk)
    const t = makeText(Number(m.toFixed(1)) + ' m', {size: textSize, color: '#8b96a3'})
    t.position.set(toX(m), 0.12, width / 2 + 0.22)
    group.add(t)
  }
  if (label) {
    const t = makeText(label, {size: 0.26, color: '#d0d8de', weight: 700})
    t.position.set(x0 - 0.9 - t.scale.x / 2, 0.2, 0)
    group.add(t)
  }
  const trail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.02, 0.08), new THREE.MeshBasicMaterial({color: new THREE.Color(palette.blue).multiplyScalar(1.4), toneMapped: false}))
  const gap = new THREE.Mesh(new THREE.BoxGeometry(1, 0.025, 0.12), new THREE.MeshBasicMaterial({color: new THREE.Color(palette.orange).multiplyScalar(1.3), toneMapped: false, transparent: true, opacity: 0.95}))
  for (const m of [trail, gap]) { m.position.y = 0.02; group.add(m) }
  const set = (mesh, a, b) => {
    const w = Math.abs(b - a)
    mesh.visible = w > 0.01
    mesh.scale.x = Math.max(w, 0.001)
    mesh.position.x = (a + b) / 2
  }
  return {
    group, toX,
    // observed may be null when position is unknown.
    update(expected, observed, lastKnown) {
      const end = observed ?? lastKnown ?? 0
      set(trail, toX(0), toX(end))
      trail.material.color.set(observed === null ? 0x545f6b : palette.blue).multiplyScalar(observed === null ? 1 : 1.4)
      set(gap, toX(end), toX(expected))
      gap.visible = gap.visible && expected - end > 0.08
      gap.material.opacity = observed === null ? 0.35 : 0.95
    }
  }
}

// Smooth pose values toward their targets, framerate independent.
export const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt))

// Frame lookup with sub-frame interpolation.
export function sample(frames, t) {
  const last = frames.length - 1
  const f = Math.max(0, Math.min(last, t * 10))
  const i = Math.floor(f), j = Math.min(last, i + 1), u = f - i
  const a = frames[i], b = frames[j]
  const lerp = (x, y) => x === null || y === null ? x : x + (y - x) * u
  let lastKnown = 0
  for (let k = i; k >= 0; k--) if (frames[k].observed !== null) { lastKnown = frames[k].observed; break }
  return {
    i, frame: a,
    expected: lerp(a.expected, b.expected),
    observed: lerp(a.observed, b.observed),
    speed: a.encoder_mps ?? a.expected_mps,
    lastKnown
  }
}
