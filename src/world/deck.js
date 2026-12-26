// The diagnostics deck: the whole dashboard as 3D objects. One frame index drives the lane,
// chart wall, readouts and timeline, as in the classic page.
import {THREE, palette, makeRobot, damp} from '../scene.js'
import {analyze, findings} from '../analyze.js'
import {formatReport} from '../report.js'
import {simulateRun, FAULTS} from '../sim.js'
import {Text3D} from './text3d.js'
import {C, Button, slab, lane3d, chartPanel, pulseRing, Label} from './kit.js'
import {gauge, checkEngineLight, NEON} from './bold.js'

const RUNS = [['normal', 'Normal'], ['motor-stall', 'Motor stall'], ['missing-encoder', 'Missing encoder']]
const seconds = i => (i / 10).toFixed(1) + ' s'
const meters = m => m === null ? 'Unknown' : m.toFixed(2) + ' m'

export function createDeck({onImport, onExport, onState}) {
  const root = new THREE.Group()
  const buttons = []
  const btn = (label, opts) => { const b = new Button(label, opts); buttons.push(b); return b }
  let portrait = false

  // Run selector.
  const selector = new THREE.Group()
  const runButtons = RUNS.map(([id, label]) => {
    const b = btn(label, {size: 0.26, h: 0.66, onClick: () => { takeControl(); open(id) }})
    b.run = id
    selector.add(b)
    return b
  })

  const reportBtn = btn('Save report', {size: 0.26, h: 0.66, onClick: () => { takeControl(); onExport() }})
  selector.add(reportBtn)
  const selectorButtons = [...runButtons, reportBtn]

  // Fault simulator: pick a fault, when it hits and how long it lasts, then watch the run play out live.
  const simG = new THREE.Group()
  const simTitle = new Text3D('Simulate a fault', {size: 0.2, color: C.dim, valign: 'middle', flip: false})
  const KINDS = Object.keys(FAULTS), STARTS = [3, 6, 9], LENGTHS = [1, 2, 4]
  const sim = {kind: 0, start: 1, length: 2}
  const kindLabel = () => FAULTS[KINDS[sim.kind]]
  const simKind = btn(kindLabel(), {w: 2.8, size: 0.22, h: 0.58, accent: C.orange, onClick: () => { sim.kind = (sim.kind + 1) % KINDS.length; simKind.setLabel(kindLabel()) }})
  const simAt = btn('At ' + STARTS[sim.start] + ' s', {w: 1.35, size: 0.22, h: 0.58, accent: C.orange, onClick: () => { sim.start = (sim.start + 1) % STARTS.length; simAt.setLabel('At ' + STARTS[sim.start] + ' s') }})
  const simFor = btn('For ' + LENGTHS[sim.length] + ' s', {w: 1.45, size: 0.22, h: 0.58, accent: C.orange, onClick: () => { sim.length = (sim.length + 1) % LENGTHS.length; simFor.setLabel('For ' + LENGTHS[sim.length] + ' s') }})
  const simRun = btn('Run it', {w: 1.3, size: 0.22, h: 0.58, accent: C.green, onClick: () => { takeControl(); runSim() }})
  simG.add(simTitle, simKind, simAt, simFor, simRun)
  function runSim() {
    const kind = KINDS[sim.kind], start = STARTS[sim.start], length = LENGTHS[sim.length]
    const log = simulateRun(kind, {start: start * 10, length: length * 10})
    load(log, 'sim', 'Your fault · ' + (kind === 'motor-stall' ? 'stall' : 'dropout') + ' ' + start + '–' + (start + length) + ' s')
    seek(0); play()
  }

  // Lane module: lane, robot, ghost, alert ring and floating note.
  const laneMod = new THREE.Group()
  const robot = makeRobot({halo: false}), ghost = makeRobot({ghost: true})
  robot.group.scale.setScalar(1.25)
  ghost.group.scale.setScalar(1.25)
  const ring = pulseRing()
  ring.position.y = 0.05
  const note = new Text3D('', {font: 'display', size: 0.34, align: 'center', color: 0xf0c08a, emissive: true})
  // The fault panel names the alert, so the floating note stays hidden here to keep the lane clear.
  note.visible = false
  ring.scale.setScalar(0.7)
  laneMod.add(robot.group, ghost.group, ring)
  let lane = null, wall = null

  // Readouts.
  const readouts = new THREE.Group()
  const readBack = slab(4.2, 5.2)
  readouts.add(readBack)
  const fields = [['Expected', C.muted], ['Observed', C.blue], ['Encoder speed', C.blue], ['Current', C.purple]].map(([label, color], k) => {
    const l = new Text3D(label, {size: 0.24, color: C.muted})
    // Values change with every sample, so they are flat labels rather than extruded text.
    const v = new Label('', {size: 0.46, color: '#' + new THREE.Color(color).getHexString(), panel: null, border: null, pad: 0.02, align: 'left', valign: 'top'})
    readouts.add(l, v)
    return {l, v}
  })
  // Live instruments replace the two lower number fields: encoder speed against the command, and motor current.
  const speedGauge = gauge({max: 1, label: 'Encoder speed', unit: 'm/s', color: NEON.cyan, radius: 0.85})
  const ampGauge = gauge({max: 5, label: 'Current', unit: 'A', color: NEON.magenta, radius: 0.85})
  readouts.add(speedGauge, ampGauge)
  for (const {l, v} of fields.slice(2)) l.visible = v.visible = false
  const source = new Text3D('', {size: 0.19, color: C.muted, maxWidth: 1.95})
  readouts.add(source)
  const importBtn = btn('Import JSON', {size: 0.22, h: 0.56, onClick: () => onImport()})
  readouts.add(importBtn)

  // Analysis.
  const analysis = new THREE.Group()
  // Fault details: what fired, when, what happened and what to check next, in clear sections.
  const anaBack = slab(5.2, 6.1)
  analysis.add(anaBack)
  const T = {flip: false, stagger: 0.12}
  const aHead = new Text3D('FAULT DETAILS', {size: 0.18, color: C.dim, ...T})
  const aBadge = new Text3D('', {size: 0.22, align: 'right', color: C.orange, ...T})
  const aTitle = new Text3D('', {font: 'display', size: 0.5, color: C.ink, maxWidth: 5.0, lineHeight: 1.05, ...T})
  const aWhatH = new Text3D('WHAT HAPPENED', {size: 0.17, color: C.dim, ...T})
  const aDetail = new Text3D('', {size: 0.22, color: 0xcfd5db, maxWidth: 5.0, lineHeight: 1.5, ...T})
  const aCheckH = new Text3D('WHAT TO CHECK NEXT', {size: 0.17, color: C.dim, ...T})
  const aCheck = new Text3D('', {size: 0.22, color: 0xcfd5db, maxWidth: 5.0, lineHeight: 1.5, ...T})
  const engine = checkEngineLight(0.62)
  engine.position.set(2.05, 3.3, 0.15)
  analysis.add(aHead, aBadge, aTitle, aWhatH, aDetail, aCheckH, aCheck, engine)
  const eventRow = new THREE.Group()
  analysis.add(eventRow)
  let eventButtons = []

  // Console: transport and timeline.
  const consoleG = new THREE.Group()
  const conBack = slab(13, 1.5, 0.14)
  consoleG.add(conBack)
  const playBtn = btn('Play', {w: 1.3, size: 0.24, h: 0.66, accent: C.green, onClick: () => { takeControl(); toggle() }})
  const resetBtn = btn('Restart', {size: 0.22, h: 0.66, onClick: () => { takeControl(); seek(0) }})
  const speedBtn = btn('1×', {w: 0.95, size: 0.24, h: 0.66, onClick: () => { takeControl(); rate = rate === 1 ? 2 : rate === 2 ? 0.5 : 1; speedBtn.setLabel(rate + '×') }})
  const timeText = new Label('', {size: 0.22, panel: null, border: null, pad: 0.02, align: 'left', valign: 'top'})
  const track = new THREE.Group()
  const trackBar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.12, 0.1), new THREE.MeshStandardMaterial({color: 0x2a313b, roughness: 0.4}))
  trackBar.userData.track = true
  const trackFill = new THREE.Mesh(new THREE.BoxGeometry(1, 0.13, 0.11), new THREE.MeshBasicMaterial({color: new THREE.Color(C.blue).multiplyScalar(1.2), toneMapped: false}))
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), new THREE.MeshStandardMaterial({color: 0xffffff, emissive: 0x70d0b1, emissiveIntensity: 0.8, roughness: 0.2}))
  const bands = new THREE.Group()
  track.add(trackBar, bands, trackFill, knob)
  consoleG.add(playBtn, resetBtn, speedBtn, timeText, track)
  let trackW = 6

  const honest = new Text3D('All runs here are simulated. Ploofy has not been validated on hardware.', {size: 0.17, align: 'center', color: C.dim})

  root.add(selector, simG, laneMod, readouts, analysis, consoleG, honest)

  // State.
  let currentLog, analysisSource
  let frames = null, events = [], last = 0, scale = 1, pos = 0, index = 0, playing = false, rate = 1
  let runId = 'motor-stall', auto = true, hold = 0, robotX = 0, ghostX = 0, laneLen = 12, label = ''

  function build() {
    if (!frames) return
    if (lane) laneMod.remove(lane.group)
    if (wall) root.remove(wall.group)
    laneLen = portrait ? 6.6 : 10
    // On wide screens the timeline sits in front of the lane, so the distance labels go on the far side.
    lane = lane3d({length: laneLen, metres: scale, step: scale / 5, width: 1.9, textSize: portrait ? 0.2 : 0.26, labelSide: portrait ? 1 : -1})
    laneMod.add(lane.group)
    wall = chartPanel(frames, events, {width: laneLen, height: portrait ? 3.6 : 4.1, compact: portrait})
    root.add(wall.group)
    // Timeline bands.
    bands.clear()
    for (const e of events) {
      const a = e.start / last, b = Math.min(last, e.end + 1) / last
      const band = new THREE.Mesh(new THREE.BoxGeometry((b - a) * trackW, 0.16, 0.12), new THREE.MeshBasicMaterial({color: new THREE.Color(C.orange).multiplyScalar(1.3), toneMapped: false}))
      band.position.x = -trackW / 2 + (a + b) / 2 * trackW
      bands.add(band)
    }
    trackBar.scale.x = trackW
    // Analysis text and event chips.
    eventRow.clear()
    eventButtons.forEach(b => buttons.splice(buttons.indexOf(b), 1))
    eventButtons = events.slice(0, 3).map((e, k) => {
      const b = btn('Jump to ' + seconds(e.start) + ' – ' + seconds(e.end), {size: 0.2, h: 0.5, accent: C.orange, onClick: () => { takeControl(); pause(); seek(e.start) }})
      eventRow.add(b)
      return b
    })
    let x = 0
    for (const b of eventButtons) { b.position.x = x + b.w / 2; x += b.w + 0.15 }
    aBadge.set(events.length + ' alert' + (events.length === 1 ? '' : 's'))
    aBadge.color = events.length ? C.orange : C.green
    layout(portrait)
    showFinding(true)
    render(index)
  }

  let shownEvent = null
  function showFinding(force) {
    const active = events.find(e => e.start <= index && index <= e.end)
    const src = active ?? events[0]
    if (src === shownEvent && !force) return
    shownEvent = src
    const kind = src?.kind ?? 'normal'
    // A backend may attach its own title, detail and check text to an event; those win over the built-in wording.
    const f = {...findings[kind], ...Object.fromEntries(['title', 'detail', 'check'].filter(k => typeof src?.[k] === 'string').map(k => [k, src[k]]))}
    aTitle.set(f.title); aDetail.set(f.detail); aCheck.set(f.check)
    for (const t of [aTitle, aDetail, aCheck]) t.reveal = 0
    placeAnalysis()
  }

  function placeAnalysis() {
    const top = 2.9, L = -2.55
    aHead.position.set(L, top, 0.1)
    aBadge.position.set(1.25, top + 0.02, 0.1)
    aTitle.position.set(L, top - 0.42, 0.1)
    let y = top - 0.5 - aTitle.height
    if (eventButtons.length) { eventRow.position.set(L, y - 0.32, 0.1); y -= 0.75 }
    aWhatH.position.set(L, y - 0.18, 0.1)
    aDetail.position.set(L, y - 0.5, 0.1)
    y = aDetail.position.y - aDetail.height - 0.32
    aCheckH.position.set(L, y, 0.1)
    aCheck.position.set(L, y - 0.32, 0.1)
    // Size the glass to the content.
    const bottom = aCheck.position.y - aCheck.height - 0.3, h = top + 0.4 - bottom
    anaBack.scale.set(5.8 / 5.2, h / 6.1, 1)
    anaBack.position.y = (top + 0.4 + bottom) / 2
    eventButtons.forEach(b => { b.position.y = -0.0; b.baseZ = undefined })
  }

  function render(i) {
    index = Math.max(0, Math.min(last, i))
    const f = frames[index]
    fields[0].v.set(meters(f.expected))
    fields[1].v.set(meters(f.observed))
    fields[2].v.set(f.encoder_mps === null ? 'None' : f.encoder_mps.toFixed(2) + ' m/s')
    fields[3].v.set(f.current_a.toFixed(2) + ' A')
    for (const {l, v} of fields.slice(2)) l.visible = v.visible = false
    speedGauge.userData.set(f.encoder_mps, f.expected_mps, 1, true)
    ampGauge.userData.set(f.current_a, undefined, 1, true)
    timeText.set(seconds(index) + ' / ' + seconds(last))
    const k = index / last
    trackFill.scale.x = Math.max(0.001, k * trackW)
    trackFill.position.x = -trackW / 2 + k * trackW / 2
    knob.position.x = -trackW / 2 + k * trackW
    wall?.update(index)
    showFinding()
    const active = events.find(e => e.start <= index && index <= e.end)
    engine.userData.set(!!active, 1 / 30, false)
    note.set(active ? findings[active.kind].title : f.observed === null ? 'Position unknown' : '')
    onState?.({run: runId, label, index, last, frame: f, active, playing, auto})
  }

  function lastKnownAt(i) {
    for (let k = i; k >= 0; k--) if (frames[k].observed !== null) return frames[k].observed
    return 0
  }

  async function open(id) {
    const log = await (await fetch('./samples/' + id + '.json')).json()
    load(log, id, RUNS.find(r => r[0] === id)[1] + ' · simulated run')
  }

  // Backend hook: pass a ready result ({frames, events}) to show a model's output instead of the
  // built-in detector. Events may carry their own title, detail and check text.
  function load(log, id, text, provided) {
    const result = provided ?? analyze(log)
    currentLog = log
    analysisSource = provided == null ? 'built-in' : 'external'
    frames = result.frames; events = result.events; last = frames.length - 1
    scale = Math.max(1, Math.ceil(Math.max(...frames.map(f => Math.max(f.expected, f.observed ?? 0))) / 5) * 5)
    speedGauge.userData.setMax(Math.max(1, Math.ceil(Math.max(...frames.map(f => Math.max(f.expected_mps, f.encoder_mps ?? 0))) * 2) / 2))
    ampGauge.userData.setMax(Math.max(5, Math.ceil(Math.max(...frames.map(f => f.current_a)))))
    runId = id; label = text
    source.set(text)
    runButtons.forEach(b => { b.active = b.run === id })
    pos = 0; index = 0
    build()
    const first = events[0]
    if (!auto) seek(first ? first.start : 0)
    else { seek(0); play() }
  }

  function play() { if (index >= last) seek(0); playing = true; playBtn.setLabel('Pause') }
  function pause() { playing = false; playBtn.setLabel('Play') }
  function toggle() { playing ? pause() : play() }
  function seek(i) { pos = i; render(Math.round(i)) }
  function takeControl() { if (auto) { auto = false; onState?.({auto}) } }

  function layout(p) {
    // The lane and chart are sized for the orientation, so rebuild them when it flips.
    if (p !== portrait && frames) { portrait = p; build(); return }
    portrait = p
    trackW = p ? 5.4 : 5.6
    if (p) {
      // A vertical stack, read top to bottom.
      selector.position.set(0, 15.5, 0)
      let x = 0
      selectorButtons.forEach(b => { b.position.x = x + b.w / 2; x += b.w + 0.12 })
      selector.scale.setScalar(Math.min(1, 6.9 / (x - 0.12)))
      selector.position.x = -(x - 0.12) / 2 * selector.scale.x
      placeSim(0.12, false)
      simG.scale.setScalar(Math.min(1, 6.9 / simW))
      simG.position.set(-simW / 2 * simG.scale.x, 14.2, 0)
      if (wall) wall.group.position.set(0, 9.4, 0)
      laneMod.position.set(0, 6.8, 0)
      laneMod.rotation.x = 0.75
      consoleG.position.set(0, 4.3, 0.6)
      consoleG.rotation.x = 0
      conBack.scale.set(6.9 / 13, 2.6 / 1.5, 1)
      playBtn.position.set(-2.55, 0.45, 0.12); resetBtn.position.set(-1.0, 0.45, 0.12)
      timeText.position.set(0.15, 0.6, 0.12); speedBtn.position.set(2.75, 0.45, 0.12)
      track.position.set(0, -0.55, 0.12)
      readouts.position.set(0, 0.9, 0.4); readouts.rotation.set(0, 0, 0)
      readBack.scale.set(6.9 / 4.2, 4.7 / 5.2, 1)
      fields.forEach(({l, v}, k) => {
        const cx = k % 2 ? 0.2 : -3.1, cy = 1.95
        l.position.set(cx, cy, 0.1); v.position.set(cx, cy - 0.3, 0.1)
      })
      speedGauge.position.set(-1.65, 0.05, 0.1); ampGauge.position.set(1.65, 0.05, 0.1)
      source.position.set(-3.1, -1.75, 0.1); importBtn.position.set(2.2, -1.9, 0.1)
      analysis.position.set(0, -6.8, 0.4); analysis.rotation.set(0, 0, 0); analysis.scale.setScalar(1.42)
      root.add(honest)
      honest.rotation.x = 0
      honest.position.set(0, -11.9, 0.3)
      honest.scale.setScalar(0.8)
    } else {
      selector.position.set(0, 6.0, -2.6)
      selector.scale.setScalar(1)
      let x = 0
      selectorButtons.forEach(b => { b.position.x = x + b.w / 2; x += b.w + 0.18 })
      selector.position.x = -(x - 0.18) / 2
      selector.position.y = 6.95
      // The fault simulator sits on its own row under the run selector, both centered over the chart.
      placeSim(0.14, true)
      simG.scale.setScalar(1)
      simG.position.set(-simW / 2 + simOff, 6.08, -2.6)
      if (wall) wall.group.position.set(0, 0.7, -2.6)
      laneMod.position.set(0, 0, 0)
      laneMod.rotation.x = 0
      consoleG.position.set(0, 0.3, 3.5)
      consoleG.rotation.x = -0.62
      // The note about simulated runs sits on the console's lower edge, clear of the chapter buttons.
      conBack.scale.set(1, 2.05 / 1.5, 1)
      playBtn.position.set(-5.75, 0.25, 0.12); resetBtn.position.set(-4.15, 0.25, 0.12)
      track.position.set(-0.35, 0.25, 0.12)
      timeText.position.set(2.85, 0.35, 0.12); speedBtn.position.set(5.85, 0.25, 0.12)
      readouts.position.set(-9.3, 2.7, -1.0); readouts.rotation.set(0, 0.14, 0)
      readBack.scale.set(1, 1, 1)
      fields.forEach(({l, v}, k) => { l.position.set(-1.8, 2.25 - k * 1.0, 0.1); v.position.set(-1.8, 1.92 - k * 1.0, 0.1) })
      speedGauge.position.set(-0.95, -0.5, 0.1); ampGauge.position.set(0.95, -0.5, 0.1)
      source.position.set(-1.8, -1.98, 0.1); importBtn.position.set(1.32, -2.12, 0.1)
      analysis.position.set(9.35, 2.5, -1.0); analysis.rotation.set(0, -0.14, 0); analysis.scale.setScalar(1)
      consoleG.add(honest)
      honest.position.set(0, -0.6, 0.1); honest.rotation.x = 0
      honest.scale.setScalar(1)
    }
    importBtn.baseZ = undefined
    for (const b of buttons) b.baseZ = undefined
  }

  let simW = 0, simOff = 0
  // Portrait puts the title above the chips; wide screens put it inline, to their left.
  function placeSim(gap, inline) {
    let x = inline ? simTitle.width + 0.25 : 0
    simTitle.position.set(0, inline ? 0 : 0.42, 0.1)
    for (const b of [simKind, simAt, simFor, simRun]) { b.position.set(x + b.w / 2, 0, 0); x += b.w + gap }
    simW = x - gap
    simOff = 0
  }

  // Bounds for the camera to frame, in deck space.
  const frame = () => portrait ? {cx: 0, cy: 1.75, w: 8.2, h: 29.1} : {cx: 0.2, cy: 3.5, w: 25.6, h: 12.6}

  function tick(t, dt, {active, still}) {
    for (const b of buttons) b.tick(dt)
    if (!frames) return
    if (playing && active) {
      pos += dt * 10 * rate
      if (pos >= last) {
        pos = last; render(last); pause()
        if (auto) hold = 1.6
      } else if (Math.floor(pos) !== index) render(Math.floor(pos))
    }
    if (auto && active && !playing && hold > 0 && (hold -= dt) <= 0) {
      const k = RUNS.findIndex(r => r[0] === runId)
      open(RUNS[(k + 1) % RUNS.length][0])
    }
    const f = frames[index]
    const goal = lane.toX(f.observed ?? lastKnownAt(index)), ggoal = lane.toX(f.expected)
    robotX = still ? goal : damp(robotX, goal, 14, dt)
    ghostX = still ? ggoal : damp(ghostX, ggoal, 14, dt)
    robot.group.position.x = robotX
    ghost.group.position.x = ghostX
    const activeE = events.find(e => e.start <= index && index <= e.end)
    robot.setStatus(activeE ? activeE.kind : f.observed === null ? 'unknown' : 'ok')
    robot.setOpacity(f.observed === null ? 0.35 + (still ? 0 : 0.15 * Math.sin(t * 13)) : 1)
    const moving = playing && !still
    robot.tick(t, still ? 0 : dt, moving ? f.encoder_mps ?? 0 : 0)
    ghost.tick(t, still ? 0 : dt, moving ? f.expected_mps : 0)
    lane.update(f.expected, f.observed, lastKnownAt(index))
    ring.position.x = robotX
    ring.userData.tick(t, !!activeE && !still)
    note.position.set(robotX, 2.2, 0)
    note.reveal = Math.min(1, note.reveal + dt * 3)
    for (const tx of [aTitle, aDetail, aCheck]) tx.reveal = Math.min(1, tx.reveal + dt * (still ? 99 : 1.4))
  }

  // Dragging on the timeline seeks.
  function drag(localX) {
    takeControl()
    pause()
    seek(Math.round(Math.max(0, Math.min(1, (localX + trackW / 2) / trackW)) * last))
  }

  return {
    root, buttons, open, load, layout, frame, tick, drag, trackBar,
    report: () => formatReport(currentLog, events, analysisSource),
    get auto() { return auto }, set auto(v) { auto = v; if (v) { hold = 0; play() } },
    play, pause, toggle, seek, takeControl,
    get state() { return {run: runId, index, last, playing, frame: frames?.[index], events} },
    step(d) { takeControl(); pause(); seek(index + d) },
    selectRun(k) { takeControl(); open(RUNS[k][0]) }
  }
}
