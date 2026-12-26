// Ploofy as one 3D film. Every visible element is a 3D object: the title, the chapter text,
// the runs, the charts and the diagnostics deck. The film plays and loops on its own; the deck
// at the end hands control to the viewer on their first click.
import {THREE, palette, quality, createRenderer, addLights, addEnvironment, makeGround, makeDust, makeRobot, damp, sample, webglAvailable} from '../scene.js'
import {analyze, findings} from '../analyze.js'
import {motion} from '../motion.js'
import {Text3D, loadFonts} from './text3d.js'
import {C, Button, lane3d, chartWall, pulseRing, slab, Label} from './kit.js'
import {downloadReport} from '../report.js'
import {createDeck} from './deck.js'
import {fxTime, lightPool, contactShadow, glowCard, makeSky, starLayers, sparks, sweep} from './fx.js'
import {turntable, checkEngineLight, glassCard, NEON} from './bold.js'

const canvas = document.getElementById('world')
const live = document.getElementById('live')
const say = text => { if (live.textContent !== text) live.textContent = text }

// On the home page the film is an intro that hands off into the workstation when it ends.
const HANDOFF = document.documentElement.dataset.handoff || ''
const fallbackPage = HANDOFF || 'classic.html'
if (!webglAvailable()) location.replace(fallbackPage)
// People who ask for reduced motion skip the intro and land straight in the workstation.
else if (HANDOFF && motion.reduced) location.replace(HANDOFF)
else boot().catch(err => { console.error(err); location.replace(fallbackPage) })

let leaving = false
export function handoff() {
  if (!HANDOFF || leaving) return
  leaving = true
  document.documentElement.classList.add('leaving')
  setTimeout(() => location.assign(HANDOFF), motion.reduced ? 0 : 650)
}

async function boot() {
  performance.mark('ploofy-boot')
  // Fonts and the three sample runs load in parallel.
  const RUNS = ['normal', 'motor-stall', 'missing-encoder']
  const [, loaded] = await Promise.all([loadFonts(), Promise.all(RUNS.map(async id =>
    [id, analyze(await (await fetch('./samples/' + id + '.json')).json())]))])
  const runs = Object.fromEntries(loaded)

  performance.mark('ploofy-data')
  let q = quality()
  const renderer = createRenderer(canvas, q, {opaque: true})
  renderer.autoClear = false
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(palette.bg)
  scene.fog = new THREE.FogExp2(palette.bg, 0.016)
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 300)
  // The key light follows the camera's subject, so shadows stay sharp wherever the film is.
  const lights = addLights(scene, q, 15)
  if (q.env) addEnvironment(scene, renderer)
  const ground = makeGround(260, 70)
  const dust = makeDust(q.particles * 2, 60)
  const sky = makeSky(), stars = starLayers(q.particles * 3)
  scene.add(sky, stars, ground, dust)
  // Without the bloom pass (phones), soft glow cards and halos stand in for it.
  const fakeGlow = !q.bloom

  // ---------- Title set ----------
  const TITLE = new THREE.Vector3(-40, 0, -22)
  const title = new THREE.Group()
  title.position.copy(TITLE)
  const word = new Text3D('PLOOFY', {font: 'display', size: 3.4, align: 'center', valign: 'bottom', color: 0xeef0f2, side: 0x3a7d6c, stagger: 0.7, reveal: 0, scatter: 4})
  word.position.set(0, 0.05, -2.4)
  const tagline = new Text3D('Commanded vs. measured, replayed in 3D', {font: 'body', size: 0.42, align: 'center', color: C.muted, reveal: 0})
  tagline.position.set(0, 0.03, 1.2)
  tagline.rotation.x = -Math.PI / 2
  const hero = makeRobot({halo: fakeGlow, eyeGlow: fakeGlow})
  hero.group.scale.setScalar(2.6)
  hero.group.position.set(-4.6, 0, 3.2)
  hero.group.rotation.y = -0.5
  hero.group.add(contactShadow(1.7, 1.4, 0.7))
  // The hero rides a neon turntable.
  const stage = turntable(3.6)
  stage.position.set(-4.6, 0, 3.2)
  hero.group.position.y = 0.42
  const titlePool = lightPool(34, 18, 0x3f8f7b, 0.6)
  titlePool.position.z = 0.6
  const titleGlow = glowCard(26, 8, 0x4f9c87, 0.45)
  titleGlow.position.set(0, 1.8, -3)
  titleGlow.visible = fakeGlow
  title.add(titlePool, titleGlow, stage, word, tagline, hero.group)
  scene.add(title)
  // Robot parts start scattered and snap together.
  const parts = hero.body.children.map(p => ({p, home: p.position.clone(), rot: p.rotation.clone(),
    from: new THREE.Vector3((Math.random() - 0.5) * 6, 2 + Math.random() * 4, (Math.random() - 0.5) * 6),
    spin: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6), delay: Math.random() * 0.8}))

  // ---------- The three runs, side by side along x ----------
  const LANES_Z = -22
  const lanes = [['normal', 0, 'NORMAL'], ['motor-stall', 22, 'STALL'], ['missing-encoder', 44, 'MISSING']].map(([id, x, label]) => {
    const {frames, events} = runs[id]
    const g = new THREE.Group()
    g.position.set(x, 0, LANES_Z)
    const lane = lane3d({length: 14, metres: 14, step: 2, width: 1.7, label, textSize: 0.3, gates: true})
    const robot = makeRobot({halo: fakeGlow, eyeGlow: fakeGlow}), ghost = makeRobot({ghost: true})
    for (const r of [robot, ghost]) r.group.scale.setScalar(1.3)
    robot.group.add(contactShadow(1.6, 1.3, q.shadows ? 0.4 : 0.65))
    const wall = chartWall(frames, events, {width: 14, height: 3.4, glow: fakeGlow})
    wall.group.position.set(0, 0.25, -2.8)
    const note = new Text3D('', {font: 'display', size: 0.46, align: 'center', color: 0xf0c08a, emissive: true, flip: false})
    // Live numbers above the robot. A flat label redraws a small texture when a value changes,
    // instead of rebuilding extruded glyphs every frame, which made the runs stutter.
    const readout = new Label('', {size: 0.24})
    const ring = pulseRing()
    ring.position.y = 0.05
    const pool = lightPool(24, 10, 0x3f8f7b, 0.45)
    pool.position.set(0, -0.3, -0.6)
    // A big check-engine light over each run; it lights while an alert is active.
    const engine = checkEngineLight(1.15)
    engine.position.set(-8.9, 3.2, -2.6)
    const noteGlow = glowCard(8, 2, 0xe8ac6c, 0.55)
    noteGlow.position.z = -0.05
    note.add(noteGlow)
    noteGlow.visible = fakeGlow
    const spark = sparks()
    g.add(pool, engine, lane.group, robot.group, ghost.group, wall.group, note, readout, ring, spark)
    g.position.y = 0.3
    scene.add(g)
    return {id, g, lane, robot, ghost, wall, note, noteGlow, engine, readout, ring, spark, frames, events, x: 0, simT: 0, flip: 1}
  })
  const laneOf = id => lanes.find(l => l.id === id)
  function stepLane(l, simT, t, dt, still) {
    l.simT = simT
    const s = sample(l.frames, simT)
    const active = l.events.find(e => e.start <= s.i && s.i <= e.end)
    const x = l.lane.toX(s.observed ?? s.lastKnown)
    l.robot.group.position.x = x
    l.ghost.group.position.x = l.lane.toX(s.expected)
    l.robot.setStatus(active ? active.kind : s.observed === null ? 'unknown' : 'ok')
    l.robot.setOpacity(s.observed === null ? 0.4 + (still ? 0 : 0.15 * Math.sin(t * 13)) : 1)
    l.robot.tick(t, still ? 0 : dt, still ? 0 : s.frame.encoder_mps ?? 0)
    l.ghost.tick(t, still ? 0 : dt, still ? 0 : s.frame.expected_mps)
    l.lane.update(s.expected, s.observed, s.lastKnown)
    l.wall.update(s.i)
    l.ring.position.x = x
    l.ring.userData.tick(t, !!active && !still)
    l.engine.userData.set(!!active, dt || 0.016, still)
    // Sparks fly off the treads while the drive is stalled.
    if (active?.kind === 'stall' && !still && dt > 0) l.spark.userData.emit(x - 0.3, 0.2, 0, Math.random() < dt * 40 ? 2 : 0)
    l.spark.userData.tick(still ? 0 : dt)
    l.note.set(active ? findings[active.kind].title : s.observed === null ? 'Position unknown' : '')
    l.note.position.set(x, 3.05, 0.4)
    l.noteGlow.visible = fakeGlow && l.note.text !== ''
    const gap = s.observed === null ? null : s.expected - s.observed
    const sep = portrait ? '\n' : '   ·   '
    // Values step with the 10 Hz samples, so the label changes at most ten times a second.
    const f = l.frames[s.i], fo = f.observed, fg = fo === null ? null : f.expected - fo
    l.readout.set(fo === null
      ? 'Expected ' + f.expected.toFixed(2) + ' m' + sep + 'observed unknown'
      : 'Expected ' + f.expected.toFixed(2) + ' m' + sep + 'observed ' + fo.toFixed(2) + ' m' + (fg > 0.3 ? sep + 'gap ' + fg.toFixed(2) + ' m' : '')
        + (active ? (portrait ? '   ·   ' : sep) + f.current_a.toFixed(1) + ' A' : ''))
    l.readout.position.set(x, 2.3, 0.4)
    l.note.position.y = 2.75 + l.readout.height
    l.x = x
    return {s, active}
  }

  // ---------- Diagnostics deck ----------
  // Off to the side of the runs, so the camera never flies through anything on its way there.
  const DECK = new THREE.Vector3(86, 0, -22)
  const file = document.getElementById('file')
  const deck = createDeck({
    onImport: () => file.click(),
    onExport: saveReport,
    onState: st => { if (st.auto === false) filmHold(true); if (st.frame) describeDeck(st) }
  })
  deck.root.position.copy(DECK)
  scene.add(deck.root)
  const errorText = new Text3D('', {size: 0.22, color: C.red, maxWidth: 6})
  scene.add(errorText)
  function saveReport() {
    try {
      downloadReport(deck.report())
      errorText.set('')
      say('Report download requested.')
    } catch (err) {
      const msg = 'Cannot save report. ' + err.message
      errorText.set(msg)
      say(msg)
    }
  }
  file.onchange = async () => {
    const f = file.files[0]
    file.value = ''
    if (!f) return
    try {
      if (f.size > 2097152) throw Error('File exceeds 2 MiB.')
      const log = JSON.parse(await f.text())
      deck.takeControl()
      deck.load(log, 'import', (log.source === 'simulated' ? 'Simulated' : 'Recorded') + ' · ' + f.name)
      errorText.set('')
      say('Loaded ' + f.name)
    } catch (err) {
      const msg = 'Cannot load log. ' + (err instanceof SyntaxError ? 'Invalid JSON.' : err.message)
      errorText.set(msg)
      say(msg)
    }
  }
  // ---------- Bloom ----------
  let composer = null, bokeh = null
  if (q.bloom) {
    // Multisampled target, so edges stay smooth through the bloom pass.
    const target = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: Math.min(4, renderer.capabilities.maxSamples || 0)})
    composer = new THREE.EffectComposer(renderer, target)
    composer.addPass(new THREE.RenderPass(scene, camera))
    composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.4, 0.9))
    // Large screens also get a gentle vignette. Phones never build it. (Depth of field was dropped:
    // it drew the whole scene a second time every frame and made laptops stutter.)
    if (q.extras) {
      composer.addPass(new THREE.ShaderPass({
        uniforms: {tDiffuse: {value: null}},
        vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: `uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);
          vec2 d=vUv-.5;float v=1.-smoothstep(.35,.85,length(d*vec2(1.15,1.)));gl_FragColor=vec4(c.rgb*(.72+.28*v),c.a);}`
      }))
    }
    composer.addPass(new THREE.OutputPass())
  }

  // ---------- HUD: 3D objects pinned to the screen ----------
  const hud = new THREE.Scene()
  hud.environment = scene.environment
  hud.environmentIntensity = 0.18
  const hudCam = new THREE.PerspectiveCamera(35, 1, 0.1, 50)
  hudCam.position.z = 10
  hud.add(new THREE.HemisphereLight(0xc4ccd4, 0x12161c, 1.3))
  const hl = new THREE.DirectionalLight(0xffffff, 2.2)
  hl.position.set(-3, 4, 6)
  hud.add(hl)
  const hudRoot = new THREE.Group()
  hud.add(hudRoot)
  const swept = sweep()
  hud.add(swept)
  // On phones the deck scrolls under the header and the chapter buttons; these shades keep that text readable.
  const shade = (top) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({transparent: true, depthWrite: false,
      uniforms: {uColor: {value: new THREE.Color(palette.bg)}, uTop: {value: top ? 1 : 0}},
      vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: 'uniform vec3 uColor;uniform float uTop;varying vec2 vUv;void main(){float y=uTop>.5?vUv.y:1.-vUv.y;gl_FragColor=vec4(uColor,.96*smoothstep(0.,.28,y));}'}))
    m.position.z = -0.6
    m.renderOrder = -5
    hud.add(m)
    return m
  }
  const shadeTop = shade(true), shadeBottom = shade(false)
  const focusPoint = new THREE.Vector3()
  const brand = new THREE.Group()
  const logo = makeRobot({halo: false})
  logo.group.scale.setScalar(0.32)
  logo.group.rotation.set(0.35, -0.9, 0)
  const brandText = new Text3D('Ploofy', {font: 'display', size: 0.34, valign: 'middle', color: 0xeef0f2, side: 0x3a7d6c})
  brandText.position.x = 0.42
  brand.add(logo.group, brandText)
  const hudButtons = []
  const filmBtn = new Button('Pause film', {size: 0.15, h: 0.4, onClick: () => toggleFilm()})
  const motionBtn = new Button('Motion on', {size: 0.15, h: 0.4, onClick: () => motion.set(!motion.reduced)})
  hudButtons.push(filmBtn, motionBtn)
  const chapter = new THREE.Group()
  // Chapter text slides up and fades in as whole lines, so letters never cross each other mid-change.
  const kicker = new Text3D('', {size: 0.15, color: C.orange, flip: false, stagger: 0.15})
  const head = new Text3D('', {font: 'display', size: 0.4, color: 0xf2f4f5, side: 0x3f8f7b, lineHeight: 1.08, flip: false, stagger: 0.15})
  const sub = new Text3D('', {size: 0.155, color: 0xb7c0c9, lineHeight: 1.5, flip: false, stagger: 0.1})
  // Chapter text sits on a glass card with a large chapter number.
  const card = glassCard()
  card.position.z = -0.08
  const num = new Text3D('', {font: 'display', size: 0.5, align: 'right', color: NEON.cyan, side: 0x1f4f48, emissive: true, flip: false})
  const numOf = new Text3D('', {size: 0.13, align: 'right', color: 0x9da7b3})
  chapter.add(card, kicker, head, sub, num, numOf)
  const pills = new THREE.Group()
  const pillBtns = []
  hudRoot.add(brand, filmBtn, motionBtn, chapter, pills)

  // ---------- The film ----------
  const ACTS = [
    {name: 'Overview', kicker: 'Built for Syntax Hacks · simulated runs', head: 'A check-engine light for robots.',
      sub: 'Ploofy replays a forward drive and compares commanded speed with what the encoder measured.', dur: 7.5},
    {name: 'Normal', kicker: 'Normal run', head: 'Commanded vs. measured.',
      sub: 'The outline is where the robot should be. The solid robot is where its encoder says it is.', dur: 10, lane: 'normal', sim: [0, 10]},
    {name: 'Stall', kicker: 'Motor stall run', head: 'Catch a stall as it happens.',
      sub: 'At 6 s the wheels stop while the command holds at 1 m/s and current climbs to about 4.6 A. The gap never closes.', dur: 12, lane: 'motor-stall', sim: [3, 15]},
    {name: 'Blind spot', kicker: 'Missing encoder run', head: 'Know when the data goes dark.',
      sub: 'From 6 s to 10 s the encoder reports nothing. Ploofy marks the position as unknown instead of guessing.', dur: 10, lane: 'missing-encoder', sim: [4, 14]},
    {name: HANDOFF ? 'Explore' : 'Replay', kicker: 'Diagnostics · click any control to take over', head: 'Replay any run.',
      sub: 'Click any control to take over: switch runs, drag the timeline, jump to an alert or import your own v1 log.', dur: 36, deck: true}
  ]
  ACTS.forEach((a, k) => {
    const b = new Button(a.name, {size: 0.13, h: 0.34, onClick: () => goAct(k)})
    const fill = new THREE.Mesh(new THREE.BoxGeometry(1, 0.035, 0.03), new THREE.MeshBasicMaterial({color: new THREE.Color(C.blue).multiplyScalar(1.3), toneMapped: false}))
    fill.position.set(0, -0.26, 0.1)
    b.add(fill)
    b.fill = fill
    pills.add(b)
    pillBtns.push(b)
    hudButtons.push(b)
  })

  let act = 0, actT = 0, filmPaused = motion.reduced, held = false, trans = null, booted = false
  function setAct(k) {
    // In the intro, the last chapter is the workstation itself.
    if (HANDOFF) {
      k = Math.max(0, k)
      if (k >= ACTS.length - 1) { handoff(); return }
    }
    act = (k + ACTS.length) % ACTS.length
    actT = 0
    const a = ACTS[act]
    // Chapter change: the camera flies a curved path, the lane's chart flips up, and a band of light sweeps the screen.
    if (booted && !motion.reduced) {
      trans = {from: {...cam}, p: 0}
      for (const l of lanes) if (a.lane === l.id) l.flip = 0
      swept.userData.start(hw)
    }
    kicker.set(a.kicker); head.set(a.head); sub.set(a.sub)
    for (const t of [kicker, head, sub]) t.reveal = 0
    pillBtns.forEach((b, i) => { b.active = i === act })
    if (a.deck) { deck.auto = !held }
    if (!a.deck) held = false
    layoutHud()
    say(a.kicker + '. ' + a.head + ' ' + a.sub)
  }
  function goAct(k) { setAct(k); if (!ACTS[act].deck) { filmPaused = false; showFilm() } }
  function filmHold(on) { held = on; if (on) { filmPaused = true; showFilm() } }
  function toggleFilm() {
    filmPaused = !filmPaused
    if (!filmPaused && ACTS[act].deck && held) { held = false; deck.auto = true }
    showFilm()
  }
  function showFilm() { filmBtn.setLabel(filmPaused ? 'Play film' : 'Pause film'); filmBtn.baseZ = undefined }
  motion.on(r => { motionBtn.setLabel(r ? 'Motion off' : 'Motion on'); if (r) filmPaused = true; showFilm(); layoutHud() })
  motionBtn.setLabel(motion.reduced ? 'Motion off' : 'Motion on')
  showFilm()

  function describeDeck(st) {
    if (!ACTS[act].deck) return
    const f = st.frame
    say((st.label || st.run) + '. ' + (st.index / 10).toFixed(1) + ' s of ' + (st.last / 10).toFixed(1) + ' s. ' +
      (st.active ? findings[st.active.kind].title + '. ' : '') + 'Observed ' + (f.observed === null ? 'unknown' : f.observed.toFixed(2) + ' m') + '.')
  }

  // ---------- Layout ----------
  let hw = 5, hh = 3, portrait = false
  let hovered = null, down = null, deckScroll = 0, orbit = 0, tilt = 0
  function resize() {
    const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight
    renderer.setSize(w, h, false)
    composer?.setSize(w, h)
    camera.aspect = hudCam.aspect = w / h
    camera.updateProjectionMatrix()
    hudCam.updateProjectionMatrix()
    hh = Math.tan(THREE.MathUtils.degToRad(hudCam.fov / 2)) * hudCam.position.z
    hw = hh * hudCam.aspect
    const p = camera.aspect < 0.9
    if (p !== portrait || !deck.laidOut) { portrait = p; deck.layout(p); deck.laidOut = true; deckScroll = portrait ? 14.5 : 0 }
    scene.fog.density = portrait ? 0.009 : 0.016
    layoutHud()
  }
  function layoutHud() {
    const m = Math.min(0.42, hw * 0.08)
    const s = Math.min(1, hw / 4.6)
    brand.scale.setScalar(portrait ? 0.62 : Math.max(0.75, s))
    brand.position.set(-hw + m + 0.1, hh - m - 0.1, 0)
    const bs = portrait ? 0.62 : Math.max(0.8, s)
    for (const b of [filmBtn, motionBtn]) { b.scale.setScalar(bs); b.baseZ = undefined }
    if (portrait) {
      motionBtn.position.set(hw - m - motionBtn.w * bs / 2, hh - m - 0.1, 0)
      filmBtn.position.set(hw - m - filmBtn.w * bs / 2, hh - m - 0.1 - 0.34, 0)
    } else {
      motionBtn.position.set(hw - m - motionBtn.w * bs / 2, hh - m - 0.12, 0)
      filmBtn.position.set(motionBtn.position.x - motionBtn.w * bs / 2 - 0.12 - filmBtn.w * bs / 2, hh - m - 0.12, 0)
    }
    // Chapter text: large at the bottom left during the story, small at the top in the deck.
    const inDeck = ACTS[act].deck
    const tw = Math.min(inDeck ? 5.2 : 4.8, hw * 2 - m * 2)
    const cs = inDeck ? Math.min(0.62, portrait ? 0.5 : hw / 6) : portrait ? 0.62 : Math.min(1, hw / 4.2)
    const ss = portrait ? 1.2 : 1
    chapter.scale.setScalar(cs)
    sub.scale.setScalar(ss)
    const W = tw / cs - 0.6
    // On phones the headline is set a little smaller so long words keep their line.
    const hs = portrait && !inDeck ? 0.86 : 1
    head.scale.setScalar(hs)
    head.opts.maxWidth = W / hs
    sub.opts.maxWidth = W / ss
    head.text = null; head.set(ACTS[act].head)
    sub.text = null; sub.set(inDeck ? '' : ACTS[act].sub)
    kicker.position.set(0, 0, 0)
    head.position.set(0, -0.3, 0)
    sub.position.set(0, -0.4 - head.height * hs - 0.1, 0)
    const blockH = (0.5 + head.height * hs + sub.height * ss) * cs
    const cardH = 0.5 + head.height * hs + sub.height * ss + 0.5
    card.userData.size(W + 0.6, cardH)
    card.position.set(W / 2, 0.3 - cardH / 2, -0.08)
    num.text = null; num.set(String(act + 1).padStart(2, '0'))
    numOf.set('of ' + String(ACTS.length).padStart(2, '0'))
    // The chapter number sits on the card's top edge like a tab.
    num.position.set(W + 0.1, 0.78, 0.02)
    numOf.position.set(W - num.width - 0.05, 0.6, 0.02)
    card.visible = num.visible = numOf.visible = !inDeck
    if (inDeck) chapter.position.set(-hw + m, hh - m - (portrait ? 0.8 : 0.75), 0)
    else chapter.position.set(-hw + m + 0.3 * cs, -hh + m + 0.75 + blockH, 0)
    // Chapter pills along the bottom edge.
    let x = 0
    const ps = Math.min(1, (hw * 2 - m * 2) / 5.2)
    pillBtns.forEach(b => { b.position.set(x + b.w / 2, 0, 0); b.baseZ = undefined; x += b.w + 0.1; b.fill.scale.x = b.w * 0.8 })
    pills.scale.setScalar(ps)
    pills.position.set(-hw + m, -hh + m + 0.12, 0)
    // Shades sit behind the header and the chapter buttons while the phone deck scrolls.
    const shadeOn = !!(portrait && inDeck)
    shadeTop.visible = shadeBottom.visible = shadeOn
    if (shadeOn) {
      const topH = hh - (chapter.position.y - (0.5 + head.height) * cs) + 0.35, botH = m + 0.75
      // The HUD camera sits at z 10, so planes at z -0.6 need scaling up to fill the same width.
      const k = 10.6 / 10
      shadeTop.scale.set(hw * 2 * k, topH * k, 1); shadeTop.position.set(0, (hh - topH / 2) * k, -0.6)
      shadeBottom.scale.set(hw * 2 * k, botH * k, 1); shadeBottom.position.set(0, (-hh + botH / 2) * k, -0.6)
    }
  }
  addEventListener('resize', resize)
  resize()
  setAct(0)
  await deck.open('motor-stall')

  // ---------- Input: raycast against 3D buttons ----------
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  const pickTargets = () => [...hudButtons.map(b => b.body), ...deck.buttons.map(b => b.body), deck.trackBar]
  function pick(e) {
    const r = canvas.getBoundingClientRect()
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)
    ray.setFromCamera(ndc, hudCam)
    let hit = ray.intersectObjects(hudButtons.map(b => b.body), false)[0]
    if (hit) return {button: hit.object.userData.button}
    if (!ACTS[act].deck) return null
    ray.setFromCamera(ndc, camera)
    hit = ray.intersectObjects([...deck.buttons.map(b => b.body), deck.trackBar], false)[0]
    if (!hit) return null
    if (hit.object.userData.track) return {track: hit.object}
    return {button: hit.object.userData.button}
  }
  function trackLocal(e) {
    const r = canvas.getBoundingClientRect()
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1)
    ray.setFromCamera(ndc, camera)
    const bar = deck.trackBar
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).applyQuaternion(bar.getWorldQuaternion(new THREE.Quaternion())), bar.getWorldPosition(new THREE.Vector3()))
    const p = ray.ray.intersectPlane(plane, new THREE.Vector3())
    return p ? bar.parent.worldToLocal(p).x : null
  }
  canvas.addEventListener('pointermove', e => {
    if (down?.track) { const x = trackLocal(e); if (x !== null) deck.drag(x); return }
    if (down && !down.button) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y
      if (Math.abs(dx) + Math.abs(dy) > 4) down.moved = true
      if (ACTS[act].deck && portrait) deckScroll = clampScroll(down.scroll + dy * 0.03)
      else { orbit = down.orbit + dx * 0.004; tilt = Math.max(-0.4, Math.min(0.5, down.tilt + dy * 0.003)) }
      return
    }
    const h = pick(e)
    const b = h?.button ?? null
    if (hovered !== b) { if (hovered) hovered.hovered = false; hovered = b; if (b) b.hovered = true }
    canvas.style.cursor = h ? 'pointer' : 'grab'
  })
  canvas.addEventListener('pointerdown', e => {
    canvas.setPointerCapture(e.pointerId)
    const h = pick(e)
    down = {x: e.clientX, y: e.clientY, scroll: deckScroll, orbit, tilt, ...h}
    if (h?.track) { const x = trackLocal(e); if (x !== null) deck.drag(x) }
  })
  canvas.addEventListener('pointerup', e => {
    const d = down
    down = null
    if (d?.button && pick(e)?.button === d.button) {
      d.button.onClick?.()
      if (e.pointerType !== 'mouse') { d.button.hovered = false; hovered = null }
    }
  })
  canvas.addEventListener('pointercancel', () => { down = null })
  canvas.addEventListener('wheel', e => {
    if (ACTS[act].deck && portrait) { deckScroll = clampScroll(deckScroll - e.deltaY * 0.01); deck.takeControl(); e.preventDefault() }
  }, {passive: false})
  const clampScroll = v => Math.max(-9.9, Math.min(14.5, v))

  addEventListener('keydown', e => {
    if (e.target !== document.body && e.target !== canvas) return
    const k = e.key
    if (k === ' ') { toggleFilm(); e.preventDefault() }
    else if (k === 'ArrowRight' && !ACTS[act].deck) goAct(act + 1)
    else if (k === 'ArrowLeft' && !ACTS[act].deck) goAct(act - 1)
    else if (ACTS[act].deck) {
      if (k === 'ArrowRight' || k === 'l') deck.step(1)
      else if (k === 'ArrowLeft' || k === 'j') deck.step(-1)
      else if (k === 'k') { deck.takeControl(); deck.toggle() }
      else if ('123'.includes(k)) deck.selectRun(+k - 1)
      else if (k === 'i') file.click()
      else if (k === 'r' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) { deck.takeControl(); saveReport() }
      else if (k === 'Escape') goAct(0)
      else return
      e.preventDefault()
    } else if (k === 'Enter') goAct(ACTS.length - 1)
  })

  // ---------- Camera ----------
  const cam = {x: TITLE.x, y: 14, z: TITLE.z + 34, tx: TITLE.x, ty: 2, tz: TITLE.z}
  const goal = {}
  function poseFor(t, still) {
    const a = ACTS[act]
    const swing = still ? 0 : Math.sin(t * 0.22)
    if (act === 0) {
      const k = Math.min(1, actT / 3.6)
      const r = (portrait ? 82 : 34) - (portrait ? 18 : 12) * (1 - Math.pow(1 - k, 3)), az = (still ? 0.2 : 0.6 - 0.45 * k + swing * 0.12) + orbit
      return {x: TITLE.x + Math.sin(az) * r, y: 3.2 + 7 * (1 - k) + tilt * 8, z: TITLE.z + Math.cos(az) * r, tx: TITLE.x - (portrait ? 1.6 : 1), ty: portrait ? 3 : 0.9, tz: TITLE.z}
    }
    if (a.lane) {
      const l = laneOf(a.lane)
      const focus = l.g.position.x + (portrait ? l.x + 0.4 : l.x - 0.6)
      const az = 0.5 + swing * 0.3 + orbit, r = portrait ? 27 : 11
      return {x: focus + Math.sin(az) * r, y: (portrait ? 12 : 5.2) + tilt * 8, z: LANES_Z + Math.cos(az) * r, tx: focus, ty: 1.6, tz: LANES_Z - 1}
    }
    // Deck: frame its bounds.
    const f = deck.frame()
    const vf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    if (portrait) {
      const d = (f.w / 2) / (vf * camera.aspect) * 1.04
      const cy = DECK.y + deckScroll
      return {x: DECK.x + orbit * 4, y: cy + 0.6, z: DECK.z + d, tx: DECK.x, ty: cy, tz: DECK.z}
    }
    const d = Math.max((f.h / 2) / vf, (f.w / 2) / (vf * camera.aspect)) * 1.02
    const az = swing * 0.1 + orbit * 0.5
    return {x: DECK.x + f.cx + Math.sin(az) * d, y: DECK.y + f.cy + d * 0.26 + tilt * 6, z: DECK.z + Math.cos(az) * d * 0.92, tx: DECK.x + f.cx, ty: DECK.y + f.cy - 0.4, tz: DECK.z}
  }

  // ---------- Main loop ----------
  // Timing marks (ploofy-boot, -data, -built, -first-frame) let the opening be measured in DevTools.
  let last = performance.now(), t = 0, slow = 0, count = 0, shift = 1, firstFrame = false
  const lanesSim = {normal: 0, 'motor-stall': 0, 'missing-encoder': 0}
  const fixed = +new URLSearchParams(location.search).get('capture') || 0
  function frame(now) {
    if (!fixed) requestAnimationFrame(frame)
    if (!firstFrame) { firstFrame = true; requestAnimationFrame(() => performance.mark('ploofy-first-frame')) }
    const dt = fixed ? 1 / fixed : Math.min(0.05, (now - last) / 1000)
    last = now
    const still = motion.reduced
    t += still ? 0 : dt
    const a = ACTS[act]
    if (!filmPaused) { actT += dt; if (actT >= a.dur) setAct(act + 1) }

    // Title set.
    const tk = act === 0 ? actT : 99
    word.reveal = still ? 1 : Math.min(1, Math.max(0, (tk - 0.25) / 1.4))
    tagline.reveal = still ? 1 : Math.min(1, Math.max(0, (tk - 1.4) / 1.1))
    for (const p of parts) {
      const k = still ? 1 : Math.min(1, Math.max(0, (tk - 0.1 - p.delay * 0.6) / 1.1))
      const e = 1 - Math.pow(1 - k, 4)
      p.p.position.lerpVectors(p.from, p.home, e)
      p.p.rotation.set(p.rot.x + p.spin.x * (1 - e), p.rot.y + p.spin.y * (1 - e), p.rot.z + p.spin.z * (1 - e))
    }
    hero.setStatus(tk > 1.6 || still ? 'ok' : 'idle')
    hero.tick(t, dt, 0)
    hero.group.rotation.y = still ? -0.5 : -1.1 + tk * 0.35
    stage.userData.tick(t, still)

    // Runs: the active lane plays its window; the others rest at their start.
    for (const l of lanes) {
      const actOf = ACTS.find(x => x.lane === l.id)
      let simT = lanesSim[l.id]
      if (a.lane === l.id) simT = still ? (a.sim[0] + a.sim[1]) / 2 + 1 : a.sim[0] + Math.min(1, actT / a.dur) * (a.sim[1] - a.sim[0])
      else if (!lanesSim[l.id]) simT = actOf.sim[0]
      lanesSim[l.id] = simT
      stepLane(l, simT, t, a.lane === l.id ? dt : 0, still)
      // On wide screens the focused lane's name sits behind the headline, which already names the run.
      if (l.lane.tag) l.lane.tag.visible = portrait || a.lane !== l.id
    }

    deck.tick(t, dt, {active: !!a.deck, still})

    // Camera.
    // On a phone the deck is a tall stack; while it runs on its own the camera glides down it and back.
    if (a.deck && portrait && deck.auto && !down && !still) deckScroll = 2.55 + 11.9 * Math.cos(actT * 0.16)
    Object.assign(goal, poseFor(t, still))
    if (!down) { orbit = damp(orbit, 0, 0.5, dt); tilt = damp(tilt, 0, 0.5, dt) }
    let lift = 0
    if (trans && !still && !down) {
      // Ease in and out along the way, rising over the set in an arc.
      trans.p = Math.min(1, trans.p + dt / 2.6)
      const p = trans.p, e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2
      for (const key of ['x', 'y', 'z', 'tx', 'ty', 'tz']) cam[key] = trans.from[key] + (goal[key] - trans.from[key]) * e
      lift = Math.sin(Math.PI * p) * Math.min(9, Math.hypot(goal.x - trans.from.x, goal.z - trans.from.z) * 0.2)
      if (p >= 1) trans = null
    } else {
      trans = null
      const k = still ? 1 : 1 - Math.exp(-1.8 * dt)
      for (const key of ['x', 'y', 'z', 'tx', 'ty', 'tz']) cam[key] += (goal[key] - cam[key]) * k
    }
    camera.position.set(cam.x, cam.y + lift, cam.z)
    camera.lookAt(cam.tx, cam.ty, cam.tz)
    lights.key.target.position.set(cam.tx, 0, cam.tz)
    lights.key.position.set(cam.tx + 9, 16, cam.tz + 8)
    // During the story, shift the picture away from the chapter text.
    shift = still ? (a.deck ? 0 : 1) : damp(shift, a.deck ? 0 : 1, 2, dt)
    const cw = canvas.clientWidth, ch = canvas.clientHeight
    if (portrait) camera.setViewOffset(cw, ch, 0, ch * 0.2 * shift, cw, ch)
    else camera.setViewOffset(cw, ch, -cw * 0.24 * shift, 0, cw, ch)
    errorText.position.set(DECK.x - 13, 6.2, DECK.z - 1)

    // HUD motion: text flips in per chapter, and the whole layer leans with the camera.
    for (const [txt, delay] of [[kicker, 0.15], [head, 0.25], [sub, 0.45], [num, 0.1]]) txt.reveal = still ? 1 : Math.min(1, Math.max(0, (actT - delay) / 0.6))
    if (ACTS[act].deck) num.visible = false
    card.material.uniforms.uOpacity.value = still ? 1 : Math.min(1, actT * 2.5)
    pillBtns.forEach((b, i) => {
      b.fill.visible = i === act
      b.fill.scale.x = b.w * 0.8 * (i === act ? Math.min(1, actT / ACTS[act].dur) : 0) + 0.001
      b.fill.position.x = -b.w * 0.4 + b.fill.scale.x / 2
    })
    hudRoot.rotation.y = still ? 0 : Math.sin(t * 0.3) * 0.03 + orbit * 0.15
    hudRoot.rotation.x = still ? 0 : Math.sin(t * 0.23) * 0.015
    logo.group.rotation.y = -0.9 + (still ? 0 : t * 0.6)
    logo.setStatus('ok'); logo.tick(t, dt, 0)
    for (const b of hudButtons) b.tick(dt)
    ground.userData.tick(t)
    if (!still) dust.userData.tick(t, dt)
    fxTime.value = t
    stars.userData.tick(t)
    swept.userData.tick(still ? 1 : dt)
    if (bokeh?.enabled) bokeh.uniforms.focus.value = camera.position.distanceTo(focusPoint.set(cam.tx, cam.ty, cam.tz))
    // Lane charts flip up into place at the start of their chapter.
    for (const l of lanes) {
      l.flip = still ? 1 : Math.min(1, l.flip + dt / 0.9)
      const e = 1 + 2.2 * Math.pow(l.flip - 1, 3) + 1.2 * Math.pow(l.flip - 1, 2)
      l.wall.group.rotation.x = -(1 - e) * 1.4
      l.wall.group.scale.y = Math.max(0.01, e)
    }
    booted = true

    renderer.clear()
    if (composer) composer.render()
    else renderer.render(scene, camera)
    renderer.clearDepth()
    renderer.render(hud, hudCam)

    // Step quality down within a couple of seconds if frames run under about 45 per second:
    // depth of field first, then bloom, then pixel density in quarter steps, then shadows.
    count++
    if (!still && dt > 0.022) slow++
    if (count > 90) {
      if (slow > 40 && t > 1) {
        const pr = renderer.getPixelRatio()
        if (bokeh && bokeh.enabled) bokeh.enabled = false
        else if (composer) { composer.dispose(); composer = null }
        else if (pr > 1) { renderer.setPixelRatio(Math.max(1, pr - 0.25)); resize() }
        else if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true }) }
      }
      count = slow = 0
    }
  }
  performance.mark('ploofy-built')
  // Build every shader once, shortly after the opening, so later chapters don't hitch the first
  // time their objects come on screen. Hidden objects are shown just for the compile call.
  const warmShaders = () => {
    for (const [sc, cm] of [[scene, camera], [hud, hudCam]]) {
      const hidden = []
      sc.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true } })
      try { (renderer.compileAsync ? renderer.compileAsync(sc, cm) : renderer.compile(sc, cm))?.catch?.(() => {}) } catch {}
      for (const o of hidden) o.visible = false
    }
  }
  if (!fixed) setTimeout(() => (window.requestIdleCallback ?? setTimeout)(warmShaders), 1800)
  if (!fixed) requestAnimationFrame(frame)
  document.documentElement.classList.add('ready')

  // A small read-only hook for the browser checks.
  window.ploofy = {
    get act() { return act }, get filmPaused() { return filmPaused }, get state() { return deck.state },
    goAct, toggleFilm,
    // Integration point for the model/backend: show any v1 log, optionally with the backend's own {frames, events}.
    loadLog: (log, {label = 'Model output', result} = {}) => {
      // On the intro page the workstation does the replay, so the log goes along with the hand-off.
      if (HANDOFF) {
        try { sessionStorage.setItem('ploofy-pending-log', JSON.stringify({log, options: {label, result}})) }
        catch {
          window.alert('Could not transfer this log to the workstation. Open the workstation and import the original file there.')
          return false
        }
        handoff(); return true
      }
      goAct(ACTS.length - 1); deck.takeControl(); deck.load(log, 'import', label, result)
    },
    // Capture mode (?capture=fps) renders one fixed step per call, for frame-accurate recordings.
    tick: () => frame(performance.now()),
    // Screen positions of the deck's buttons, for scripted clicks.
    buttons: () => deck.buttons.map(b => {
      const v = b.body.getWorldPosition(new THREE.Vector3()).project(camera)
      return {label: b.label.text, x: (v.x + 1) / 2 * canvas.clientWidth, y: (1 - v.y) / 2 * canvas.clientHeight}
    })
  }
}
