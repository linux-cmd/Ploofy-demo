import {findings} from './analyze.js'
import {validate} from './log.js'

const stamp = ms => (ms / 1000).toFixed(2) + ' s'
const checkIndex = (i, lo, hi) => Number.isInteger(i) && i >= lo && i <= hi
const rules = {'encoder-gap':'Encoder gap', 'severe-stall':'Severe low speed under load', 'sustained-lag':'Sustained lag under load'}

// Use the alert list already on screen. Running a second detector here could turn
// a backend's "no alert" into a report about a fault nobody saw.
export function formatReport(log, events, engine) {
  const {source, samples} = validate(log)
  if (!Array.isArray(events) || !['built-in','external'].includes(engine)) throw Error('Report needs a known analysis source and event list.')
  const lines = ['PLOOFY | DRIVE DIAGNOSTIC REPORT v1', '',
    'Telemetry: ' + (source === 'simulated' ? 'Simulated (declared by log)' : 'Recorded (declared by log; origin not verified)'),
    'Analysis: ' + (engine === 'built-in' ? 'Built-in persistence rules v1 (not a trained model)' : 'External result supplied to the replay; not independently verified'),
    'Capture: ' + samples.length + ' samples at 10 Hz, ' + stamp(samples[0].t_ms) + ' to ' + stamp(samples.at(-1).t_ms),
    'Missing encoder readings: ' + samples.filter(s => s.encoder_mps === null).length + ' / ' + samples.length,
    '', 'Alert windows: ' + events.length + ' (endpoints inclusive)']
  if (!events.length) lines.push('No alert was reported. This is not proof the drive is healthy.')
  for (const [k, event] of events.entries()) {
    if (!event || !['stall','missing'].includes(event.kind) || !checkIndex(event.start, 0, samples.length-1) ||
        !checkIndex(event.end, event.start, samples.length-1)) throw Error('Invalid alert window ' + (k+1) + '.')
    const first = samples[event.start], last = samples[event.end]
    lines.push('', '#' + (k+1) + ' ' + findings[event.kind].title,
      '  Flagged: ' + stamp(first.t_ms) + ' to ' + stamp(last.t_ms) + ' (' + (event.end-event.start+1) + ' samples)')
    if (engine === 'built-in') {
      if (!checkIndex(event.confirmedAt, event.start, event.end) || !Object.hasOwn(rules,event.evidence?.rule)) throw Error('Missing confirmation evidence for alert ' + (k+1) + '.')
      const at = samples[event.confirmedAt]
      lines.push('  Confirmed: ' + stamp(at.t_ms) + ' (' + (at.t_ms-first.t_ms) + ' ms after first flagged sample)',
        '  Rule: ' + rules[event.evidence.rule],
        '  At confirmation: target ' + at.expected_mps.toFixed(2) + ' m/s, encoder ' +
          (at.encoder_mps === null ? 'missing' : at.encoder_mps.toFixed(2) + ' m/s') + ', current ' + at.current_a.toFixed(2) + ' A.')
    }
    lines.push('  Suggested check (Ploofy): ' + findings[event.kind].check)
  }
  lines.push('', 'Interpretation: alerts describe signal patterns, not confirmed mechanical causes.',
    'Hardware performance has not been validated. Inspect safely before acting on a finding.')
  return lines.join('\n') + '\n'
}

export function downloadReport(text) {
  const url = URL.createObjectURL(new Blob([text], {type:'text/plain;charset=utf-8'}))
  const a = document.createElement('a')
  a.href = url
  a.download = 'ploofy-drive-report.txt'
  document.body.append(a)
  try { a.click() } finally {
    a.remove()
    // Let the browser start reading the blob before releasing it.
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
