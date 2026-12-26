// Validate once at the boundary. Keep null distinct from a measured zero.
export function validate(log) {
  const {version, source, samples} = log ?? {}
  if (version !== 1 || !['simulated','recorded'].includes(source))
    throw Error('Expected version 1 and source simulated or recorded.')
  if (!Array.isArray(samples) || samples.length < 2 || samples.length > 10000)
    throw Error('Expected 2–10,000 samples.')
  const speed = v => Number.isFinite(v) && v >= 0 && v <= 10
  samples.forEach((s,i) => {
    if (s?.t_ms !== i * 100 || !speed(s.expected_mps) ||
        !(s.encoder_mps === null || speed(s.encoder_mps)) ||
        !Number.isFinite(s.current_a) || s.current_a < 0 || s.current_a > 100)
      throw Error('Invalid sample ' + (i+1) + '. Check timing, units and required fields.')
  })
  return log
}
