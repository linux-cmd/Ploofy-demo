// 3D parts for the film: lanes with 3D labels, buttons, glass panels and data ribbons.
import {THREE, palette} from '../scene.js'
import {Text3D} from './text3d.js'
import {fxTime, scanOverlay} from './fx.js'
import {gate} from './bold.js'

export const C = {
  ink: 0xe8ebee, muted: 0x9da7b3, dim: 0x717d8b, blue: 0x70d0b1, purple: 0xa7a4e6, orange: 0xe8ac6c, green: 0x70d0b1, red: 0xe07a6a
}

// Rounded glass slab used behind panels and as button bodies.
export function slab(w, h, d = 0.12, color = 0x151920, opacity = 0.78) {
  const m = new THREE.Mesh(new THREE.RoundedBoxGeometry(w, h, d, 6, Math.min(w, h, d * 4) * 0.22),
    new THREE.MeshPhysicalMaterial({color, roughness: 0.18, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25, transparent: opacity < 1, opacity}))
  m.receiveShadow = true
  return m
}

export function edgeGlow(w, h, color = 0x3a7d6c, opacity = 0.9) {
  const g = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h)),
    new THREE.LineBasicMaterial({color, transparent: true, opacity}))
  return g
}

// A pressable 3D button. onClick runs on release; hover lifts and lights it.
export class Button extends THREE.Group {
  constructor(label, {w, h = 0.62, size = 0.24, onClick, accent = C.blue, font = 'body'} = {}) {
    super()
    this.label = new Text3D(label, {font, size, align: 'center', valign: 'middle', color: C.ink})
    const width = w ?? this.label.width + size * 2.6
    this.w = width
    this.h = h
    this.body = slab(width, h, 0.22, 0x1b2027, 0.92)
    this.body.userData.button = this
    this.rim = new THREE.Mesh(new THREE.RoundedBoxGeometry(width + 0.04, h + 0.04, 0.12, 4, h * 0.3),
      new THREE.MeshBasicMaterial({color: accent, transparent: true, opacity: 0.0, toneMapped: false}))
    this.rim.position.z = -0.08
    this.label.position.z = 0.12
    this.add(this.rim, this.body, this.label)
    this.onClick = onClick
    this.accent = new THREE.Color(accent)
    this.hover = 0
    this.active = false
    this.lift = 0
  }
  setLabel(t) { this.label.set(t) }
  tick(dt) {
    const goal = this.hovered ? 1 : 0
    this.hover += (goal - this.hover) * Math.min(1, dt * 12)
    this.position.z = (this.baseZ ??= this.position.z) + this.hover * 0.12 + (this.active ? 0.06 : 0)
    this.rim.material.opacity = this.active ? 0.95 : this.hover * 0.6
    this.body.material.color.set(this.active ? 0x24443b : 0x1b2027).lerp(new THREE.Color(0x262d36), this.hover * 0.5)
  }
}

// Lane with 3D distance labels. Positions in metres map onto x from -length/2.
export function lane3d({length = 14, metres = 14, step = 2, width = 1.6, label, textSize = 0.24, gates = false, labelSide = 1}) {
  const group = new THREE.Group()
  const x0 = -length / 2, toX = m => x0 + m * length / metres
  // A raised road: a dark deck with neon edges on top and a lit stripe down each side.
  const strip = new THREE.Mesh(new THREE.BoxGeometry(length + 1.8, 0.32, width + 0.16),
    new THREE.MeshStandardMaterial({color: 0x0f1318, roughness: 0.4, metalness: 0.55}))
  strip.position.y = -0.16
  strip.receiveShadow = true
  group.add(strip)
  const edge = new THREE.MeshBasicMaterial({color: new THREE.Color(0x70d0b1).multiplyScalar(1.5), toneMapped: false})
  const side = new THREE.MeshBasicMaterial({color: 0x1f2a30})
  for (const z of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.BoxGeometry(length + 1.8, 0.04, 0.05), edge)
    e.position.set(0, 0.01, z * (width / 2 + 0.06))
    const s = new THREE.Mesh(new THREE.BoxGeometry(length + 1.8, 0.04, 0.02), side)
    s.position.set(0, -0.18, z * (width / 2 + 0.085))
    group.add(e, s)
  }
  if (gates) {
    const start = gate(width + 0.3, 0x70d0b1), finish = gate(width + 0.3, 0x9da7b3)
    start.position.x = x0 - 0.7
    finish.position.x = -x0 + 0.7
    group.add(start, finish)
  }
  const dashMat = new THREE.MeshBasicMaterial({color: 0x4a5561})
  for (let x = x0 - 0.6; x < -x0 + 0.6; x += 0.42) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.03), dashMat)
    d.position.set(x, 0.015, 0)
    group.add(d)
  }
  const tickMat = new THREE.MeshBasicMaterial({color: 0x717d8b})
  for (let m = 0; m <= metres + 1e-9; m += step) {
    const tk = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.26), tickMat)
    tk.position.set(toX(m), 0.02, labelSide * (width / 2 - 0.13))
    group.add(tk)
    const t = new Text3D(Number(m.toFixed(1)) + ' m', {size: textSize, align: 'center', color: C.dim})
    t.rotation.x = -Math.PI / 2.6
    t.position.set(toX(m), 0.03, labelSide * (width / 2 + 0.28) + (labelSide < 0 ? -0.1 : 0))
    group.add(t)
  }
  let tag = null
  if (label) {
    tag = new Text3D(label, {font: 'display', size: 0.42, align: 'right', valign: 'middle', color: C.muted})
    tag.position.set(x0 - 1.1, 0.35, 0)
    group.add(tag)
  }
  const trailMat = new THREE.MeshBasicMaterial({color: new THREE.Color(palette.blue).multiplyScalar(1.5), toneMapped: false})
  const gapMat = new THREE.MeshBasicMaterial({color: new THREE.Color(palette.orange).multiplyScalar(1.4), toneMapped: false, transparent: true})
  const trail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.03, 0.1), trailMat)
  const gap = new THREE.Mesh(new THREE.BoxGeometry(1, 0.035, 0.16), gapMat)
  for (const m of [trail, gap]) { m.position.y = 0.03; group.add(m) }
  const set = (mesh, a, b) => {
    const w = Math.abs(b - a)
    mesh.visible = w > 0.01
    mesh.scale.x = Math.max(w, 0.001)
    mesh.position.x = (a + b) / 2
  }
  return {
    group, toX, tag,
    update(expected, observed, lastKnown) {
      const end = observed ?? lastKnown ?? 0
      set(trail, toX(0), toX(end))
      trailMat.color.set(observed === null ? 0x545f6b : palette.blue).multiplyScalar(observed === null ? 1 : 1.5)
      set(gap, toX(end), toX(expected))
      gap.visible = gap.visible && expected - end > 0.08
      gapMat.opacity = observed === null ? 0.35 : 1
    }
  }
}

// Tube ribbons of a frame series over time, revealed up to a frame index. Nulls break the line.
export function ribbon(frames, key, {width, height, max, color, radius = 0.035, halo = false}) {
  const group = new THREE.Group()
  const n = frames.length, x = i => -width / 2 + width * i / (n - 1)
  const mat = new THREE.MeshBasicMaterial({color: new THREE.Color(color).multiplyScalar(1.5), toneMapped: false})
  // A wide, faint tube around the line reads as glow where there is no bloom pass.
  const haloMat = halo ? new THREE.MeshBasicMaterial({color, transparent: true, opacity: 0.2, depthWrite: false,
    blending: THREE.AdditiveBlending, toneMapped: false}) : null
  const pieces = []
  let run = []
  const flush = () => {
    if (run.length > 1) {
      const pts = []
      // Hold each value for its 100 ms, as the chart and the detector do.
      run.forEach(([i, v], k) => { pts.push(new THREE.Vector3(x(i), v, 0)); if (k < run.length - 1) pts.push(new THREE.Vector3(x(i + 1) - 0.0001, v, 0)) })
      const path = new THREE.CurvePath()
      for (let k = 0; k < pts.length - 1; k++) path.add(new THREE.LineCurve3(pts[k], pts[k + 1]))
      const geo = new THREE.TubeGeometry(path, pts.length - 1, radius, 8, false)
      const mesh = new THREE.Mesh(geo, mat)
      group.add(mesh)
      const meshes = [[mesh, 8]]
      if (haloMat) {
        const glow = new THREE.Mesh(new THREE.TubeGeometry(path, pts.length - 1, radius * 3.4, 6, false), haloMat)
        group.add(glow)
        meshes.push([glow, 6])
      }
      pieces.push({meshes, from: run[0][0], to: run.at(-1)[0], segs: pts.length - 1})
    }
    run = []
  }
  frames.forEach((f, i) => f[key] === null ? flush() : run.push([i, height * Math.min(1, f[key] / max)]))
  flush()
  return {group, material: mat, reveal(i) {
    for (const p of pieces) {
      const k = Math.max(0, Math.min(1, (i - p.from) / Math.max(1, p.to - p.from)))
      for (const [m, radial] of p.meshes) {
        m.visible = i >= p.from
        m.geometry.setDrawRange(0, Math.ceil(k * p.segs) * radial * 6)
      }
    }
  }}
}

// Chart wall: speed above, current below, alert bands and a time cursor.
export function chartWall(frames, events, {width = 12, height = 3.2, labels = true, labelsAbove = false, glow = false} = {}) {
  const group = new THREE.Group()
  const back = slab(width + 0.8, height + 0.7, 0.08, 0x10141a, 0.82)
  back.position.set(0, height / 2, -0.12)
  const scan = scanOverlay(width + 0.6, height + 0.5)
  scan.position.set(0, height / 2, -0.07)
  group.add(back, scan)
  const n = frames.length, x = i => -width / 2 + width * i / (n - 1)
  const half = height / 2 - 0.25
  const speedMax = Math.max(1, ...frames.map(f => Math.max(f.expected_mps, f.encoder_mps ?? 0)))
  const ampMax = Math.max(5, Math.ceil(Math.max(...frames.map(f => f.current_a))))
  // Alert bands, with bright edge markers that pulse while the cursor is inside the alert.
  const bands = events.map(e => {
    const w = x(Math.min(n - 1, e.end + 1)) - x(e.start)
    const band = new THREE.Mesh(new THREE.BoxGeometry(w, height + 0.3, 0.04),
      new THREE.MeshBasicMaterial({color: C.orange, transparent: true, opacity: 0.16, depthWrite: false}))
    band.position.set(x(e.start) + w / 2, height / 2, -0.04)
    const edgeMat = new THREE.MeshBasicMaterial({color: C.orange, transparent: true, opacity: 0.5, toneMapped: false})
    for (const ex of [x(e.start), x(e.start) + w]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.035, height + 0.3, 0.05), edgeMat)
      edge.position.set(ex, height / 2, -0.02)
      group.add(edge)
    }
    group.add(band)
    return {e, band, edgeMat}
  })
  const gridMat = new THREE.MeshBasicMaterial({color: 0x2a313b})
  for (const y of [0.2, 0.2 + half, height / 2 + 0.25, height / 2 + 0.25 + half]) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(width, 0.012, 0.012), gridMat)
    l.position.set(0, y, 0)
    group.add(l)
  }
  const expected = ribbon(frames, 'expected_mps', {width, height: half, max: speedMax, color: 0x8b96a3, radius: 0.018})
  const speed = ribbon(frames, 'encoder_mps', {width, height: half, max: speedMax, color: C.blue, halo: glow})
  const amps = ribbon(frames, 'current_a', {width, height: half, max: ampMax, color: C.purple, halo: glow})
  expected.group.position.set(0, height / 2 + 0.25, 0.02)
  speed.group.position.set(0, height / 2 + 0.25, 0.06)
  amps.group.position.set(0, 0.2, 0.06)
  group.add(expected.group, speed.group, amps.group)
  const cursor = new THREE.Mesh(new THREE.BoxGeometry(0.03, height + 0.4, 0.03), new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false}))
  cursor.position.y = height / 2
  group.add(cursor)
  const dotS = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), speed.material)
  const dotA = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), amps.material)
  group.add(dotS, dotA)
  if (labels) {
    for (const [t, y, c] of [['Speed  ' + speedMax + ' m/s', height / 2 + 0.25 + half, C.blue], ['Current  ' + ampMax + ' A', 0.2 + half, C.purple]]) {
      const tx = new Text3D(t, {size: 0.2, align: labelsAbove ? 'left' : 'right', valign: 'middle', color: c})
      if (labelsAbove) tx.position.set(-width / 2 + 0.1, y + 0.16, 0.1)
      else tx.position.set(-width / 2 - 0.25, y, 0.05)
      group.add(tx)
    }
    const steps = 4, last = n - 1
    for (let k = 0; k <= steps; k++) {
      const i = Math.round(last * k / steps)
      const tx = new Text3D(Number((i / 10).toFixed(1)) + ' s', {size: 0.18, align: 'center', color: C.dim})
      tx.position.set(x(i), -0.2, 0.05)
      group.add(tx)
    }
  }
  return {group, update(i) {
    const f = frames[i]
    expected.reveal(i); speed.reveal(i); amps.reveal(i)
    cursor.position.x = x(i)
    const pulse = 0.5 + 0.5 * Math.sin(fxTime.value * 6)
    for (const b of bands) {
      const inside = b.e.start <= i && i <= b.e.end
      b.band.material.opacity = inside ? 0.18 + 0.12 * pulse : 0.12
      b.edgeMat.opacity = inside ? 0.55 + 0.45 * pulse : 0.35
    }
    dotS.visible = f.encoder_mps !== null
    dotS.position.set(x(i), height / 2 + 0.25 + half * Math.min(1, (f.encoder_mps ?? 0) / speedMax), 0.08)
    dotA.position.set(x(i), 0.2 + half * Math.min(1, f.current_a / ampMax), 0.08)
  }}
}

// Expanding floor ring for alarms.
export function pulseRing(color = C.orange) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.025, 12, 128), new THREE.MeshBasicMaterial({color, transparent: true, toneMapped: false}))
  ring.rotation.x = Math.PI / 2
  ring.userData.tick = (t, on) => {
    const k = (t * 0.9) % 1
    ring.visible = on
    ring.scale.setScalar(0.4 + k * 2.6)
    ring.material.opacity = (1 - k) * 0.9
  }
  return ring
}

// A cleaner chart for the diagnostics deck: two stacked plots with titles, a legend, y-axis
// values and time labels, so each line can be read on its own. Same x mapping as chartWall.
export function chartPanel(frames, events, {width = 10, height = 4, compact = false} = {}) {
  const group = new THREE.Group()
  const n = frames.length, x = i => -width / 2 + width * i / (n - 1)
  const back = slab(width + (compact ? 0.7 : 1.5), height + 1.0, 0.08, 0x0d1116, 0.9)
  back.position.set(compact ? 0 : -0.35, height / 2 + 0.05, -0.12)
  group.add(back)
  const speedMax = Math.max(1, Math.ceil(Math.max(...frames.map(f => Math.max(f.expected_mps, f.encoder_mps ?? 0))) * 2) / 2)
  const ampMax = Math.max(5, Math.ceil(Math.max(...frames.map(f => f.current_a))))
  const titleRow = 0.42, midRow = 0.5, base = 0.12
  const plotH = (height - titleRow - midRow - base) / 2
  const ampY = base, spdY = base + plotH + midRow
  const ts = compact ? 0.2 : 0.22
  // Plot frames: a faint fill and grid lines at 0, half and max.
  const gridMat = new THREE.MeshBasicMaterial({color: 0x252c35})
  for (const y0 of [ampY, spdY]) {
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(width, plotH), new THREE.MeshBasicMaterial({color: 0x14191f, transparent: true, opacity: 0.6, depthWrite: false}))
    fill.position.set(0, y0 + plotH / 2, -0.06)
    group.add(fill)
    for (const k of [0, 0.5, 1]) {
      const l = new THREE.Mesh(new THREE.BoxGeometry(width, k ? 0.01 : 0.018, 0.01), gridMat)
      l.position.set(0, y0 + plotH * k, -0.02)
      group.add(l)
    }
  }
  // Alert windows as soft bands with a bright top edge.
  const bands = events.map(e => {
    const w = x(Math.min(n - 1, e.end + 1)) - x(e.start)
    const band = new THREE.Mesh(new THREE.PlaneGeometry(w, spdY + plotH - ampY), new THREE.MeshBasicMaterial({color: C.orange, transparent: true, opacity: 0.14, depthWrite: false}))
    band.position.set(x(e.start) + w / 2, (ampY + spdY + plotH) / 2, -0.04)
    const edgeMat = new THREE.MeshBasicMaterial({color: C.orange, transparent: true, opacity: 0.6, toneMapped: false})
    const edge = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, 0.02), edgeMat)
    edge.position.set(x(e.start) + w / 2, spdY + plotH + 0.02, -0.02)
    group.add(band, edge)
    return {e, band, edgeMat}
  })
  const expected = ribbon(frames, 'expected_mps', {width, height: plotH, max: speedMax, color: 0x9da7b3, radius: 0.022})
  const speed = ribbon(frames, 'encoder_mps', {width, height: plotH, max: speedMax, color: 0x70d0b1, radius: 0.04})
  const amps = ribbon(frames, 'current_a', {width, height: plotH, max: ampMax, color: 0xa7a4e6, radius: 0.04})
  expected.group.position.set(0, spdY, 0.02)
  speed.group.position.set(0, spdY, 0.05)
  amps.group.position.set(0, ampY, 0.05)
  group.add(expected.group, speed.group, amps.group)
  // Titles, legend and axis values.
  const label = (t, px, py, o = {}) => { const tx = new Text3D(t, {size: ts, color: C.muted, flip: false, ...o}); tx.position.set(px, py, 0.05); group.add(tx); return tx }
  label('Speed (m/s)', -width / 2, spdY + plotH + titleRow - 0.08, {color: C.ink})
  label('Motor current (A)', -width / 2, ampY + plotH + midRow - 0.1, {color: C.ink})
  const legend = [['Commanded', 0x9da7b3], ['Measured', 0x70d0b1]]
  let lx = width / 2
  for (const [t, c] of legend.reverse()) {
    const tx = label(t, lx, spdY + plotH + titleRow - 0.08, {align: 'right', size: ts * 0.9, color: c})
    lx -= tx.width + 0.16
    const sw = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 0.02), new THREE.MeshBasicMaterial({color: c, toneMapped: false}))
    sw.position.set(lx - 0.17, spdY + plotH + titleRow - 0.08 - ts * 0.45, 0.05)
    group.add(sw)
    lx -= 0.6
  }
  for (const [v, y0, unit] of [[speedMax, spdY, ''], [ampMax, ampY, '']]) {
    label(String(v) + unit, -width / 2 - 0.12, y0 + plotH + ts * 0.4, {align: 'right', size: ts * 0.85, color: C.dim})
    label('0', -width / 2 - 0.12, y0 + ts * 0.4, {align: 'right', size: ts * 0.85, color: C.dim})
  }
  const steps = compact ? 4 : 8, last = n - 1
  for (let k = 0; k <= steps; k++) {
    const i = Math.round(last * k / steps)
    label(Number((i / 10).toFixed(1)) + ' s', x(i), -0.08, {align: 'center', size: ts * 0.85, color: C.dim})
  }
  const cursor = new THREE.Mesh(new THREE.BoxGeometry(0.025, spdY + plotH - ampY + 0.2, 0.03), new THREE.MeshBasicMaterial({color: 0xffffff, toneMapped: false}))
  cursor.position.y = (ampY + spdY + plotH) / 2
  const dotS = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), speed.material)
  const dotA = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), amps.material)
  group.add(cursor, dotS, dotA)
  return {group, update(i) {
    const f = frames[i]
    expected.reveal(i); speed.reveal(i); amps.reveal(i)
    cursor.position.x = x(i)
    const pulse = 0.5 + 0.5 * Math.sin(fxTime.value * 6)
    for (const b of bands) {
      const inside = b.e.start <= i && i <= b.e.end
      b.band.material.opacity = inside ? 0.18 + 0.08 * pulse : 0.12
      b.edgeMat.opacity = inside ? 0.7 + 0.3 * pulse : 0.45
    }
    dotS.visible = f.encoder_mps !== null
    dotS.position.set(x(i), spdY + plotH * Math.min(1, (f.encoder_mps ?? 0) / speedMax), 0.08)
    dotA.position.set(x(i), ampY + plotH * Math.min(1, f.current_a / ampMax), 0.08)
  }}
}

// Live text that changes many times a second (readouts, timers). Drawn into a small canvas texture
// on a flat plane, so a new value costs one texture update instead of rebuilding extruded glyphs.
export class Label extends THREE.Mesh {
  constructor(text = '', {size = 0.24, color = '#e8ebee', panel = 'rgba(14,17,22,0.88)', border = 'rgba(112,208,177,0.35)', pad = 0.16, align = 'center', valign = 'bottom', weight = 600} = {}) {
    const canvas = document.createElement('canvas')
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    tex.minFilter = THREE.LinearFilter
    tex.generateMipmaps = false
    // The plane's origin follows align and valign, like Text3D, so either can sit in the same spot.
    const geo = new THREE.PlaneGeometry(1, 1).translate(align === 'left' ? 0.5 : align === 'right' ? -0.5 : 0, valign === 'top' ? -0.5 : valign === 'bottom' ? 0.5 : 0, 0)
    super(geo, new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, toneMapped: false}))
    this.renderOrder = 3
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.tex = tex
    this.opts = {size, color, panel, border, pad, align, valign, weight}
    this.text = null
    this.width = this.height = 0
    this.set(text)
  }
  set(text) {
    text = String(text)
    if (text === this.text) return this
    this.text = text
    const {size, color, panel, border, pad, align, valign, weight} = this.opts
    const px = 64, lines = text ? text.split('\n') : []
    const font = `${weight} ${px}px ui-monospace, "SF Mono", "Cascadia Mono", Consolas, monospace`
    const ctx = this.ctx
    ctx.font = font
    const tw = Math.max(1, ...lines.map(l => ctx.measureText(l).width)), lh = px * 1.3
    const padPx = pad / size * px
    const w = Math.ceil(tw + padPx * 2), h = Math.ceil(lines.length * lh + padPx * 1.4)
    // Keep the canvas from shrinking every time, so a texture of the same size is reused.
    if (this.canvas.width < w || this.canvas.height < h) {
      this.canvas.width = Math.max(this.canvas.width, Math.ceil(w / 64) * 64)
      this.canvas.height = Math.max(this.canvas.height, Math.ceil(h / 32) * 32)
      this.tex.dispose()
    }
    const cw = this.canvas.width, ch = this.canvas.height
    ctx.clearRect(0, 0, cw, ch)
    if (lines.length) {
      const r = Math.min(h / 2, px * 0.45)
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(1, 1, w - 2, h - 2, r) : ctx.rect(1, 1, w - 2, h - 2)
      if (panel) { ctx.fillStyle = panel; ctx.fill() }
      if (border) { ctx.lineWidth = 2; ctx.strokeStyle = border; ctx.stroke() }
      ctx.font = font; ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = align === 'center' ? 'center' : 'left'
      lines.forEach((l, k) => ctx.fillText(l, align === 'center' ? w / 2 : padPx, padPx * 0.7 + lh * (k + 0.5)))
    }
    this.tex.needsUpdate = true
    // Show only the part of the canvas in use, at a world size that matches the text size.
    this.tex.repeat.set(w / cw, h / ch)
    this.tex.offset.set(0, 1 - h / ch)
    const k = size / px
    this.width = lines.length ? w * k : 0
    this.height = lines.length ? h * k : 0
    this.scale.set(Math.max(this.width, 1e-4), Math.max(this.height, 1e-4), 1)
    this.visible = lines.length > 0
    return this
  }
}
