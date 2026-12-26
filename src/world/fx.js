// Cheap atmosphere for the film: light pools, contact shadows, sky, stars, sparks, a transition
// sweep and holographic panel overlays. Everything here is a few draw calls with simple shaders,
// so it runs on phones; the costly look (bloom, depth of field) stays desktop-only in main.js.
import {THREE, palette} from '../scene.js'

export const fxTime = {value: 0}

// Radial gradient textures, built once per look.
const textures = {}
function radial(key, stops) {
  if (textures[key]) return textures[key]
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [at, color] of stops) r.addColorStop(at, color)
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return (textures[key] = tex)
}
const softLight = () => radial('light', [[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']])
const softDark = () => radial('dark', [[0, 'rgba(0,0,0,.95)'], [0.45, 'rgba(0,0,0,.55)'], [1, 'rgba(0,0,0,0)']])

// A pool of coloured light on the floor.
export function lightPool(w, d, color = 0x3d4cff, opacity = 0.5) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({
    map: softLight(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}))
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.004
  m.renderOrder = -1
  return m
}

// A soft dark blob that grounds an object, in place of a shadow map on phones.
export function contactShadow(w, d, opacity = 0.6) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({
    map: softDark(), transparent: true, opacity, depthWrite: false}))
  m.rotation.x = -Math.PI / 2
  m.position.y = 0.008
  return m
}

// A glow card: an additive soft ellipse that stands in for bloom behind bright things.
export function glowCard(w, h, color, opacity = 0.5) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({
    map: softLight(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}))
  m.userData.base = opacity
  return m
}
export function glowSprite(color, size, opacity = 0.8) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({map: softLight(), color, transparent: true, opacity, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false}))
  s.scale.setScalar(size)
  s.userData.base = opacity
  return s
}

// Gradient sky with a horizon glow and slow, faint nebula bands. Costs one cheap shader pass.
export function makeSky() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(240, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {uTime: fxTime, uTop: {value: new THREE.Color(0x03050d)}, uMid: {value: new THREE.Color(palette.bg)},
      uHorizon: {value: new THREE.Color(0x3a2a9e)}, uNebula: {value: new THREE.Color(0xb03fd0)}, uCyan: {value: new THREE.Color(0x1aa6c8)}},
    vertexShader: 'varying vec3 vD;void main(){vD=normalize(position);vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
    fragmentShader: `uniform float uTime;uniform vec3 uTop,uMid,uHorizon,uNebula,uCyan;varying vec3 vD;
      void main(){float y=vD.y;
        vec3 c=mix(uMid,uTop,smoothstep(.05,.7,y));
        c+=uHorizon*pow(1.-abs(y),7.)*1.1+uCyan*pow(1.-abs(y),30.)*.8;
        float n=sin(vD.x*5.+uTime*.03)*sin(vD.z*4.-uTime*.02)+sin((vD.x+vD.z)*9.+y*6.)*.4;
        c+=uNebula*smoothstep(.45,1.3,n)*smoothstep(-.05,.35,y)*(1.-smoothstep(.45,.9,y))*.6;
        gl_FragColor=vec4(c,1.);}`
  }))
  sky.renderOrder = -10
  sky.frustumCulled = false
  return sky
}

// Three shells of stars that turn at different speeds, so the sky has depth as the camera moves.
export function starLayers(count) {
  const group = new THREE.Group()
  const layers = [[150, 0.004, 1.4], [175, -0.007, 2], [200, 0.011, 2.6]].map(([r, spin, size], k) => {
    const n = Math.round(count * [0.5, 0.3, 0.2][k]), pos = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, y = Math.abs(u) * 0.9 + 0.08
      const s = Math.sqrt(1 - y * y)
      pos.set([Math.cos(a) * s * r, y * r, Math.sin(a) * s * r], i * 3)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({color: k === 2 ? 0xffffff : 0xaab6ff, size, sizeAttenuation: false,
      transparent: true, opacity: 0.55 + k * 0.15, depthWrite: false, fog: false}))
    pts.userData.spin = spin
    group.add(pts)
    return pts
  })
  group.userData.tick = t => { for (const l of layers) l.rotation.y = t * l.userData.spin }
  return group
}

// Sparks thrown from a stalled drive. One pool per robot; emit() is called each frame while stalled.
export function sparks(max = 40) {
  const pos = new Float32Array(max * 3), vel = new Float32Array(max * 3), life = new Float32Array(max)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({color: 0xffb15c, size: 0.07, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false}))
  pts.frustumCulled = false
  let next = 0
  pts.userData.emit = (x, y, z, n = 1) => {
    for (let k = 0; k < n; k++) {
      const i = next = (next + 1) % max
      pos.set([x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.9], i * 3)
      vel.set([-0.5 - Math.random() * 1.6, 1 + Math.random() * 1.8, (Math.random() - 0.5) * 1.4], i * 3)
      life[i] = 0.35 + Math.random() * 0.35
    }
  }
  pts.userData.tick = dt => {
    let alive = 0
    for (let i = 0; i < max; i++) {
      if (life[i] <= 0) { pos[i * 3 + 1] = -99; continue }
      alive++
      life[i] -= dt
      vel[i * 3 + 1] -= 6 * dt
      for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt
      if (pos[i * 3 + 1] < 0.02) { pos[i * 3 + 1] = 0.02; vel[i * 3 + 1] *= -0.3 }
    }
    pts.visible = alive > 0
    geo.attributes.position.needsUpdate = true
  }
  return pts
}

// A diagonal band of light specks that sweeps across the screen between chapters (HUD scene).
export function sweep(count = 90) {
  const pos = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const y = (Math.random() - 0.5) * 9
    pos.set([y * 0.35 + (Math.random() - 0.5) * 0.9, y, (Math.random() - 0.5) * 2], i * 3)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({color: 0xbfc8ff, size: 0.06, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false}))
  const band = glowCard(1.6, 12, 0x5b6bff, 0.35)
  band.rotation.z = -0.34
  const group = new THREE.Group()
  group.add(pts, band)
  group.visible = false
  group.renderOrder = 5
  let t = 1, hw = 6
  group.userData.start = halfWidth => { t = 0; hw = halfWidth; group.visible = true }
  group.userData.tick = dt => {
    if (t >= 1) return
    t = Math.min(1, t + dt / 0.85)
    const e = 1 - Math.pow(1 - t, 2)
    group.position.x = -hw - 3 + e * (hw * 2 + 6)
    const a = Math.sin(Math.PI * t)
    pts.material.opacity = a
    band.material.opacity = 0.35 * a
    group.visible = t < 1
  }
  return group
}

// Holographic overlay for glass panels: thin moving scan lines and a slow bright sweep.
export function scanOverlay(w, h, color = 0x6f7dff) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: {uTime: fxTime, uColor: {value: new THREE.Color(color)}, uH: {value: h}},
    vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: `uniform float uTime,uH;uniform vec3 uColor;varying vec2 vUv;
      void main(){float l=smoothstep(.55,1.,sin((vUv.y*uH*14.-uTime*1.5)*3.1416));
        float s=fract(uTime*.12);float band=exp(-pow((vUv.y-1.15+s*1.3)*7.,2.));
        float edge=smoothstep(.0,.03,vUv.x)*smoothstep(.0,.03,1.-vUv.x);
        gl_FragColor=vec4(uColor*(l*.06+band*.2)*edge,1.);}`
  }))
  return m
}
