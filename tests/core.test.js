import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {simulate} from '../simulate.js'
import {analyze} from '../src/analyze.js'

const windows = events => events.map(({kind,start,end}) => ({kind,start,end}))

for (const [name,kind] of [['normal',null],['motor-stall','stall'],['missing-encoder','missing']]) {
  test(name+' matches fixture and expected findings',()=>{
    const log = simulate(name)
    assert.deepEqual(log,JSON.parse(readFileSync('samples/'+name+'.json')))
    const {events,frames} = analyze(log)
    assert.deepEqual(windows(events),kind ? [{kind,start:60,end:99}] : [])
    assert.ok(Math.abs(frames.at(-1).expected-14)<1e-8)
    if(kind==='stall') assert.equal(frames[60].observed,frames[100].observed)
    if(kind==='missing') {
      assert.equal(frames.at(-1).observed,null)
      assert.ok(frames[100].encoder_mps>0)
    }
  })
}
test('duration, current and independent windows',()=>{
  const log=simulate('motor-stall')
  log.samples=log.samples.slice(0,66)
  assert.deepEqual(analyze(log).events,[])
  log.samples[59].encoder_mps=0
  assert.deepEqual(analyze(log).events,[])
  log.samples[59].current_a=3
  for(const s of log.samples.slice(10,15)) s.encoder_mps=null
  assert.deepEqual(windows(analyze(log).events),[{kind:'missing',start:10,end:14},{kind:'stall',start:59,end:65}])
})
test('reject invalid values and timing',()=>{
  for(const patch of [{t_ms:0},{encoder_mps:-1},{encoder_mps:undefined},{current_a:null},{expected_mps:Infinity}]){
    const log=simulate('normal')
    Object.assign(log.samples[1],patch)
    assert.throws(()=>analyze(log),/Invalid sample/)
  }
})

test('live fault simulator: every pick the deck offers raises one alert at the chosen time', async () => {
  const {simulateRun, FAULTS} = await import('../src/sim.js')
  for (const kind of Object.keys(FAULTS)) for (const start of [3,6,9]) for (const length of [1,2,4]) {
    const {events} = analyze(simulateRun(kind, {start:start*10, length:length*10}))
    const want = kind === 'motor-stall' ? 'stall' : 'missing'
    assert.equal(events.length, 1, `${kind} at ${start}s for ${length}s`)
    assert.equal(events[0].kind, want)
    assert.equal(events[0].start, start*10)
    assert.equal(events[0].end, start*10 + length*10 - 1)
  }
})
