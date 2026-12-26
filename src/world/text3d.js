// Extruded 3D text. Glyphs are built once per font and merged per string, so a label costs
// two draw calls. Letters flip in and out with a per-letter shader animation (reveal 0..1).
import {THREE} from '../scene.js'

const fonts = {}
const STYLE = {
  display: {url: 'assets/fonts/space-grotesk-700.json', depth: 0.22, bevel: 0.022, curve: 10, bevelSegments: 3},
  body: {url: 'assets/fonts/inter-600.json', depth: 0.06, bevel: 0.006, curve: 6, bevelSegments: 2}
}

export async function loadFonts() {
  await Promise.all(Object.entries(STYLE).map(async ([k, s]) => {
    const res = await fetch(s.url)
    if (!res.ok) throw Error('Font missing')
    fonts[k] = new THREE.Font(await res.json())
  }))
}

// Glyph geometry at size 1, split into caps (faces) and sides so they take different materials.
const cache = new Map()
function glyph(fontKey, ch) {
  const key = fontKey + ch
  if (cache.has(key)) return cache.get(key)
  const s = STYLE[fontKey], font = fonts[fontKey]
  const data = font.data.glyphs[ch] || font.data.glyphs['?']
  const advance = data.ha / font.data.resolution
  let parts = null
  if (ch.trim()) {
    const geo = new THREE.ExtrudeGeometry(font.generateShapes(ch, 1), {
      depth: s.depth, curveSegments: s.curve, bevelEnabled: true,
      bevelThickness: s.bevel, bevelSize: s.bevel * 0.6, bevelSegments: s.bevelSegments
    })
    parts = [0, 1].map(g => slice(geo, geo.groups.filter(x => x.materialIndex === g)))
    geo.dispose()
  }
  const out = {advance, parts}
  cache.set(key, out)
  return out
}

// Raw position and normal arrays for one material group, so strings can be packed without cloning.
function slice(geo, groups) {
  const n = groups.reduce((a, g) => a + g.count, 0)
  const out = {count: n, position: new Float32Array(n * 3), normal: new Float32Array(n * 3)}
  for (const name of ['position', 'normal']) {
    const src = geo.attributes[name].array, dst = out[name]
    let o = 0
    for (const g of groups) { dst.set(src.subarray(g.start * 3, (g.start + g.count) * 3), o); o += g.count * 3 }
  }
  return out
}

// Packs placed glyph parts into one geometry: scaled positions, shared normals, and the per-letter attributes.
function pack(items, size) {
  let n = 0
  for (const it of items) n += it.p.count
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), gl = new Float32Array(n), cen = new Float32Array(n * 2)
  let v = 0
  for (const {p, x, y, idx, cx, cy} of items) {
    const sp = p.position
    nor.set(p.normal, v * 3)
    for (let i = 0; i < p.count; i++, v++) {
      pos[v * 3] = sp[i * 3] * size + x
      pos[v * 3 + 1] = sp[i * 3 + 1] * size + y
      pos[v * 3 + 2] = sp[i * 3 + 2] * size
      gl[v] = idx
      cen[v * 2] = cx; cen[v * 2 + 1] = cy
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  geo.setAttribute('aGlyph', new THREE.BufferAttribute(gl, 1))
  geo.setAttribute('aCenter', new THREE.BufferAttribute(cen, 2))
  geo.computeBoundingSphere()
  return geo
}

function animate(material, uniforms) {
  material.transparent = true
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uReveal; uniform float uStagger; uniform float uSize; uniform float uScatter; uniform float uFlip;
        attribute float aGlyph; attribute vec2 aCenter; varying float vReveal;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float tt = clamp(uReveal * (1.0 + uStagger) - aGlyph * uStagger, 0.0, 1.0);
        tt = 1.0 - pow(1.0 - tt, 3.0);
        vec3 c = vec3(aCenter, 0.0);
        transformed -= c;
        float ang = (1.0 - tt) * 1.6 * uFlip;
        float sa = sin(ang), ca = cos(ang);
        transformed = vec3(transformed.x, transformed.y * ca - transformed.z * sa, transformed.y * sa + transformed.z * ca);
        transformed *= mix(mix(1.0, 0.5, uFlip), 1.0, tt);
        transformed += c + vec3(0.0, (tt - 1.0) * 0.5 * uSize, (1.0 - tt) * 0.8 * uSize);
        // Optional assembly: each letter flies in from its own point in space.
        vec3 dir = vec3(sin(aGlyph * 127.1 + 1.3), 0.5 + abs(cos(aGlyph * 311.7)), 0.6 + abs(cos(aGlyph * 74.7 + 2.1)));
        transformed += dir * pow(1.0 - tt, 2.0) * uScatter * uSize;
        vReveal = tt;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vReveal;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= vReveal * vReveal;')
  }
  material.customProgramCacheKey = () => 'text3d'
}

export class Text3D extends THREE.Group {
  constructor(text = '', {font = 'body', size = 0.3, color = 0xe8ebee, side, align = 'left', valign = 'top', maxWidth = Infinity,
    lineHeight = 1.3, stagger = 0.6, emissive = false, reveal = 1, scatter = 0, flip = true} = {}) {
    super()
    this.opts = {font, size, align, valign, maxWidth, lineHeight}
    this.uniforms = {uReveal: {value: reveal}, uStagger: {value: stagger}, uSize: {value: size}, uScatter: {value: scatter}, uFlip: {value: flip ? 1 : 0}}
    this.face = new THREE.MeshBasicMaterial({color, toneMapped: !emissive})
    this.sides = new THREE.MeshStandardMaterial({color: side ?? new THREE.Color(color).multiplyScalar(0.32), roughness: 0.3, metalness: 0.6, envMapIntensity: 0.5})
    animate(this.face, this.uniforms)
    animate(this.sides, this.uniforms)
    this.caps = new THREE.Mesh(new THREE.BufferGeometry(), this.face)
    this.walls = new THREE.Mesh(new THREE.BufferGeometry(), this.sides)
    this.caps.castShadow = this.walls.castShadow = true
    this.add(this.caps, this.walls)
    this.text = null
    this.width = this.height = 0
    this.set(text)
  }
  get reveal() { return this.uniforms.uReveal.value }
  set reveal(v) { this.uniforms.uReveal.value = v; this.visible = v > 0.001 }
  set color(c) { this.face.color.set(c) }
  set(text) {
    text = String(text)
    if (text === this.text) return this
    this.text = text
    const {font, size, align, valign, maxWidth, lineHeight} = this.opts
    // Word wrap by advance widths.
    const lines = []
    for (const para of text.split('\n')) {
      let line = '', w = 0
      for (const word of para.split(' ')) {
        const ww = measure(font, (line ? ' ' : '') + word) * size
        if (line && w + ww > maxWidth) { lines.push(line); line = word; w = measure(font, word) * size }
        else { line += (line ? ' ' : '') + word; w += ww }
      }
      lines.push(line)
    }
    const caps = [], walls = [], count = text.replace(/\s/g, '').length || 1
    let n = 0, widest = 0
    this.height = size * (1 + (lines.length - 1) * lineHeight)
    const dy = valign === 'middle' ? this.height / 2 - size * 0.8 : valign === 'bottom' ? this.height - size : -size * 0.8
    lines.forEach((line, row) => {
      const lw = measure(font, line) * size
      widest = Math.max(widest, lw)
      let x = align === 'center' ? -lw / 2 : align === 'right' ? -lw : 0
      const y = dy - row * size * lineHeight
      for (const ch of line) {
        const g = glyph(font, ch)
        if (g.parts) {
          const cx = x + g.advance * size / 2, cy = y + size * 0.35
          const idx = n++ / count
          g.parts.forEach((p, k) => (k ? walls : caps).push({p, x, y, idx, cx, cy}))
        }
        x += g.advance * size
      }
    })
    this.width = widest
    for (const [mesh, list] of [[this.caps, caps], [this.walls, walls]]) {
      mesh.geometry.dispose()
      mesh.geometry = list.length ? pack(list, size) : new THREE.BufferGeometry()
    }
    return this
  }
}

export function measure(font, text) {
  const f = fonts[font]
  let w = 0
  for (const ch of text) w += ((f.data.glyphs[ch] || f.data.glyphs['?']).ha) / f.data.resolution
  return w
}
