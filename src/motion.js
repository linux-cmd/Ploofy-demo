// One switch for animation, shared by the intro and the replay. Starts from the OS setting.
const query = matchMedia('(prefers-reduced-motion: reduce)')
const stored = () => { try { return localStorage.getItem('ploofy-motion') } catch { return null } }
const listeners = new Set()
const apply = reduced => {
  motion.reduced = reduced
  document.documentElement.classList.toggle('still', reduced)
  for (const fn of listeners) fn(reduced)
}
export const motion = {
  reduced: stored() ? stored() === 'off' : query.matches,
  set(reduced) {
    try { localStorage.setItem('ploofy-motion', reduced ? 'off' : 'on') } catch {}
    apply(reduced)
  },
  on(fn) { listeners.add(fn) }
}
document.documentElement.classList.toggle('still', motion.reduced)
query.addEventListener?.('change', e => { if (!stored()) apply(e.matches) })
