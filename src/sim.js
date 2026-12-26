import {validate} from './log.js'

// Faults the simulator can inject. The detector in analyze.js flags both once they last 0.5 s.
export const FAULTS = {'motor-stall': 'Stall', 'missing-encoder': 'Encoder dropout'}

// A 16 s forward drive with one fault injected from `start` for `length` samples (100 ms each).
// The defaults reproduce the three fixtures in samples/ exactly.
export function simulateRun(kind = 'normal', {start = 60, length = 40} = {}) {
  if (kind !== 'normal' && !FAULTS[kind]) throw Error('Unknown scenario')
  const samples = Array.from({length:161}, (_,i) => {
    const expected = Math.min(1, i/20, (160-i)/20)
    const fault = i >= start && i < start + length
    const stall = fault && kind === 'motor-stall'
    const gap = fault && kind === 'missing-encoder'
    const round = n => Number(n.toFixed(3))
    return {
      t_ms:i*100, expected_mps:round(expected),
      encoder_mps:gap ? null : stall ? 0 : round(expected*(0.98+0.018*Math.sin(i*0.4))),
      current_a:round(stall ? 4.6+0.1*Math.sin(i) : 0.2+expected*(1.1+0.08*Math.cos(i)))
    }
  })
  return validate({version:1, source:'simulated', samples})
}
