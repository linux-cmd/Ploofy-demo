import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze} from '../src/analyze.js'

// Hand-built development traces. These aren't field logs or independent validation.
const normal = [1, 1, 1], mild = [1, 0.30, 2.7], heavy = [1, 0.10, 3.5], gap = [1, null, 1]
const makeLog = (...blocks) => {
  const samples = []
  for (const [n, [expected_mps, encoder_mps, current_a]] of blocks)
    for (let j=0; j<n; j++) samples.push({t_ms:samples.length*100, expected_mps, encoder_mps, current_a})
  return {version:1, source:'simulated', samples}
}

test('startup spike lasts 500 ms, then motion recovers: no alert', () => {
  assert.deepEqual(analyze(makeLog([6,heavy], [10,normal])).events, [])
})

test('moderate under-speed under load: confirm after 1200 ms, not at onset', () => {
  assert.deepEqual(analyze(makeLog([4,normal],[12,mild])).events, [])
  const [e] = analyze(makeLog([4,normal], [15,mild], [2,normal])).events
  assert.deepEqual([e.kind,e.start,e.confirmedAt,e.end], ['stall',4,16,18])
  assert.deepEqual(e.evidence, {rule:'sustained-lag',elapsedMs:1200,readings:13,
    speedFractionAtConfirmation:0.30,currentAtConfirmationA:2.7})
})

test('recovery resets both timers instead of accumulating unrelated dips', () => {
  assert.deepEqual(analyze(makeLog([5,heavy],[1,normal],[6,heavy],[1,normal],[12,mild])).events, [])
})

test('a severe episode qualifies on its own clock and stays one event under continued load', () => {
  const [e, ...extra] = analyze(makeLog([3,mild],[7,heavy],[5,mild],[1,normal])).events
  assert.deepEqual([e.start,e.confirmedAt,e.end,e.evidence.rule], [3,9,14,'severe-stall'])
  assert.equal(e.evidence.elapsedMs, 600)
  assert.deepEqual(extra, [])
})

test('missing takes precedence, then stall evidence starts fresh', () => {
  const report = analyze(makeLog([7,heavy],[5,gap],[12,mild],[1,normal]))
  assert.deepEqual(report.events.map(e=>[e.kind,e.start,e.confirmedAt,e.end]),
    [['stall',0,6,6],['missing',7,11,11]])
  assert.equal(report.frames.at(-1).observed, null)
})

test('coasting, low command, and low current cannot satisfy the stall rule', () => {
  assert.deepEqual(analyze(makeLog([20,[0,0,4]],[20,[0.29,0,4]],[20,[1,0.1,2.4]],[20,[1,0.6,4]])).events, [])
})
