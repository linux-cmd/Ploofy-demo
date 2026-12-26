import {writeFileSync} from 'node:fs'
import {simulateRun} from './src/sim.js'

export function simulate(kind) {
  if (!['normal','motor-stall','missing-encoder'].includes(kind)) throw Error('Unknown scenario')
  return simulateRun(kind)
}

if (import.meta.main) {
  for (const kind of ['normal','motor-stall','missing-encoder'])
    writeFileSync(new URL('./samples/'+kind+'.json',import.meta.url), JSON.stringify(simulate(kind),null,2)+'\n')
}
