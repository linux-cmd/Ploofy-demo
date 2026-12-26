import {validate} from './log.js'

// Demo thresholds, not motor ratings. Duration is elapsed time, not a sample count.
const severe = {maxRatio: 0.20, minAmps: 3,   ms: 600}
const loaded = {maxRatio: 0.35, minAmps: 2.5, ms: 1200}
const gapMs = 400

function detectionWindows(samples) {
  const events = []
  let gapStart = null, loadedStart = null, severeStart = null, active = null

  function confirm(kind, rule, start, i) {
    const sample = samples[i]
    const latencyMs = sample.t_ms - samples[start].t_ms
    const evidence = {rule, elapsedMs:latencyMs, readings:i-start+1}
    let detail
    if (kind === 'missing') {
      detail = `${evidence.readings} consecutive encoder readings were missing over ${latencyMs} ms. Motion during the gap is unknown.`
    } else {
      evidence.speedFractionAtConfirmation = sample.encoder_mps / sample.expected_mps
      evidence.currentAtConfirmationA = sample.current_a
      detail = `At confirmation, speed was ${Math.round(100*evidence.speedFractionAtConfirmation)}% of target at ${sample.current_a.toFixed(2)} A. Low speed and high current persisted for ${latencyMs} ms. This is a possible stall, not proof of a jam.`
    }
    active = {kind, start, end:i, confirmedAt:i, evidence, detail}
    events.push(active)
  }

  for (const [i, s] of samples.entries()) {
    const elapsed = start => s.t_ms - samples[start].t_ms
    if (s.encoder_mps === null) {
      loadedStart = severeStart = null
      if (active?.kind === 'stall') active = null
      gapStart ??= i
      if (active) active.end = i
      else if (elapsed(gapStart) >= gapMs) confirm('missing', 'encoder-gap', gapStart, i)
      continue
    }
    gapStart = null
    if (active?.kind === 'missing') active = null

    const ratio = s.expected_mps >= 0.3 ? s.encoder_mps / s.expected_mps : Infinity
    if (ratio > loaded.maxRatio || s.current_a < loaded.minAmps) {
      loadedStart = severeStart = active = null
      continue
    }
    loadedStart ??= i
    severeStart = ratio <= severe.maxRatio && s.current_a >= severe.minAmps ? (severeStart ?? i) : null
    if (active) active.end = i
    else if (severeStart !== null && elapsed(severeStart) >= severe.ms)
      confirm('stall', 'severe-stall', severeStart, i)
    else if (elapsed(loadedStart) >= loaded.ms)
      confirm('stall', 'sustained-lag', loadedStart, i)
  }
  return events
}

export function analyze(log) {
  const {samples} = validate(log)
  let expected = 0, observed = 0
  const frames = samples.map((sample,i) => {
    if (i) {
      const last = samples[i-1]
      expected += last.expected_mps/10
      observed = observed === null || last.encoder_mps === null ? null : observed+last.encoder_mps/10
    }
    return {...sample, expected, observed}
  })
  return {frames,events:detectionWindows(samples)}
}

export const findings = {
  stall: {
    title:'Possible motor stall',
    detail:'Low encoder speed persisted under load. A blocked drive, a heavy load, or a bad reading can produce a similar pattern.',
    check:'With power off, check for a jammed wheel and inspect the encoder connection.'
  },
  missing: {
    title:'Missing encoder data',
    detail:'Speed readings are missing. The robot may still be moving. Distance becomes unknown until a new position reference is available.',
    check:'Inspect the encoder cable and check the logger for dropped readings.'
  },
  normal: {
    title:'No alerts detected',
    detail:'This run has no sustained gaps or low-speed, high-current readings that meet the alert rules.',
    check:'Compare the traces for smaller differences that these rules may miss.'
  }
}
