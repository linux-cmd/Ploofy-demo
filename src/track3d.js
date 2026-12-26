// 3D motion replay for the dashboard. ui.js stays the source of truth: it calls load() for each
// run and update() for each frame index, and the 2D track remains as the fallback.
import {THREE, palette, quality, createRenderer, addLights, makeGround, makeRobot, makeLane, damp} from './scene.js'
import {motion} from './motion.js'

const LENGTH = 12

export function mount(host) {
  const q = quality()
  const canvas = document.createElement('canvas')
  canvas.className = 'track3d'
  canvas.setAttribute('aria-hidden', 'true')
  host.prepend(canvas)
  const renderer = createRenderer(canvas, {...q, shadows: q.shadows})
  const scene = new THREE.Scene()
  scene.fog = new THREE.Fog(palette.bg, 14, 34)
  const camera = new THREE.PerspectiveCamera(34, 2, 0.1, 100)
  addLights(scene, q, 9)
  const ground = makeGround(60, 20)
  scene.add(ground)
  const robot = makeRobot(), ghost = makeRobot({ghost: true})
  robot.group.scale.setScalar(1.25)
  ghost.group.scale.setScalar(1.25)
  scene.add(robot.group, ghost.group)
  let lane = null, frames = [], events = [], scale = 1, index = 0, x = 0, gx = 0

  function load(f, e, s) {
    frames = f; events = e; scale = s
    if (lane) scene.remove(lane.group)
    lane = makeLane({length: LENGTH, metres: scale, step: scale / 5, width: 1.9, textSize: 0.34})
    scene.add(lane.group)
    x = gx = lane.toX(0)
    update(index = Math.min(index, frames.length - 1), true)
  }

  let target = {x: 0, gx: 0}, state = null
  function update(i, snap) {
    index = i
    if (!lane) return
    const f = frames[i]
    let lastKnown = 0
    for (let k = i; k >= 0; k--) if (frames[k].observed !== null) { lastKnown = frames[k].observed; break }
    const active = events.find(e => e.start <= i && i <= e.end)
    target = {x: lane.toX(f.observed ?? lastKnown), gx: lane.toX(f.expected)}
    if (snap || motion.reduced) { x = target.x; gx = target.gx }
    robot.setStatus(active ? active.kind : f.observed === null ? 'unknown' : 'ok')
    state = {f, lastKnown}
    kick()
  }

  // Drag to look around; the camera eases back to its slow sway when released.
  let az = 0.22, drag = null, offset = 0, tilt = 0
  canvas.addEventListener('pointerdown', e => { drag = {x: e.clientX, y: e.clientY, o: offset, t: tilt}; canvas.setPointerCapture(e.pointerId) })
  canvas.addEventListener('pointermove', e => {
    if (!drag) return
    offset = drag.o + (e.clientX - drag.x) * 0.008
    tilt = Math.max(-0.5, Math.min(0.6, drag.t + (e.clientY - drag.y) * 0.004))
    kick()
  })
  const release = () => { drag = null; kick() }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    kick()
  }
  new ResizeObserver(resize).observe(host)

  let raf = 0, last = performance.now(), t = 0, visible = true
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; kick() }).observe(host)
  function kick() { if (!raf && visible) raf = requestAnimationFrame(frame) }

  function frame(now) {
    raf = 0
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    if (!lane || !state) return
    const still = motion.reduced
    if (!still) t += dt
    x = still ? target.x : damp(x, target.x, 14, dt)
    gx = still ? target.gx : damp(gx, target.gx, 14, dt)
    robot.group.position.x = x
    ghost.group.position.x = gx
    const observed = state.f.observed
    robot.setOpacity(observed === null ? 0.3 + (still ? 0 : 0.12 * Math.sin(t * 13)) : 1)
    robot.tick(t, still ? 0 : dt, still ? 0 : state.f.encoder_mps ?? 0)
    ghost.tick(t, still ? 0 : dt, still ? 0 : state.f.expected_mps)
    lane.update(state.f.expected, observed, state.lastKnown)
    ground.userData.tick(t)
    if (!drag) offset = still ? 0 : damp(offset, 0, 0.6, dt), tilt = still ? 0 : damp(tilt, 0, 0.6, dt)
    const sway = still ? 0 : Math.sin(t * 0.25) * 0.2
    const narrow = camera.aspect < 1.6
    const r = narrow ? 10 : 9, a = (narrow ? 0.75 : az) + sway + offset
    const focus = (x + gx) / 2 * 0.25
    camera.position.set(focus + Math.sin(a) * r, 4.1 + tilt * 5, Math.cos(a) * r)
    camera.lookAt(focus, 0.1, 0.5)
    renderer.render(scene, camera)
    // Keep animating while easing, driving, or swaying.
    if (!still || drag || Math.abs(x - target.x) > 0.001) kick()
  }

  resize()
  return {load, update}
}
