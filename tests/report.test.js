import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdtempSync,writeFileSync,unlinkSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {simulate} from '../simulate.js'
import {analyze} from '../src/analyze.js'
import {formatReport} from '../src/report.js'

const report = log => formatReport(log, analyze(log).events, 'built-in')
const cli = (...args) => spawnSync(process.execPath,['report.js', ...args],{encoding:'utf8'})

test('stall report separates onset, confirmation and last flagged reading', () => {
  const log = simulate('motor-stall')
  const text = report(log)
  assert.match(text, /Flagged: 6\.00 s to 9\.90 s \(40 samples\)/)
  assert.match(text, /Confirmed: 6\.60 s \(600 ms after first flagged sample\)/)
  const s = log.samples[66]
  assert.ok(text.includes('encoder '+s.encoder_mps.toFixed(2)+' m/s, current '+s.current_a.toFixed(2)+' A.'))
  assert.match(text, /Suggested check/)
  assert.match(text, /not been validated/)
})
test('missing is not a zero; brief lost readings still appear without an alert', () => {
  const log = simulate('missing-encoder')
  assert.match(report(log), /Missing encoder readings: 40 \/ 161/)
  assert.match(report(log), /encoder missing, current/)
  const brief = simulate('normal')
  brief.samples[70].encoder_mps = null
  assert.match(report(brief), /Missing encoder readings: 1 \/ 161/)
  assert.match(report(brief), /Alert windows: 0/)
})
test('marked-recorded data does not become verified hardware, and extra metadata stays out', () => {
  const log = simulate('normal')
  log.source = 'recorded'
  log.owner = log.samples[0].technician = 'private-test-label'
  const text = report(log)
  assert.match(text, /origin not verified/)
  assert.doesNotMatch(text, /private-test-label/)
  assert.equal(text, report(log))
})
test('external windows survive unchanged without inheriting built-in evidence or raw free-form text', () => {
  const log = simulate('motor-stall')
  const events = [{kind:'missing',start:11,end:12,detail:'private note'}, {kind:'stall',start:31,end:38}]
  const text = formatReport(log, events, 'external')
  assert.match(text, /External result/)
  assert.match(text, /1\.10 s to 1\.20 s/)
  assert.match(text, /3\.10 s to 3\.80 s/)
  assert.doesNotMatch(text, /Confirmed:|Rule:|private note|6\.00 s to 9\.90 s/)
  assert.match(formatReport(log, [], 'external'), /Alert windows: 0/)
})
test('reports fail clearly on unsupported external shape or malformed input', () => {
  const log = simulate('normal')
  for (const e of [null,{kind:'stall',start:0,end:99999},{kind:'stall',start:4,end:2},{kind:'other',start:2,end:2}])
    assert.throws(() => formatReport(log, [e], 'external'), /Invalid alert window 1/)
  assert.throws(() => formatReport(log,[{kind:'stall',start:0,end:9}],'built-in'), /confirmation evidence/)
  assert.throws(() => formatReport({}, [], 'built-in'), /Expected version/)
})
test('CLI emits exactly the same report as the browser formatter for all three samples', () => {
  for (const kind of ['normal','motor-stall','missing-encoder']) {
    const r = cli('samples/'+kind+'.json')
    assert.equal(r.status, 0, r.stderr)
    assert.equal(r.stdout, report(simulate(kind)))
  }
})
test('CLI exits nonzero without a partial report for bad input', t => {
  const folder = mkdtempSync(join(tmpdir(), 'ploofy-report-'))
  const path = join(folder, 'input.json')
  t.after(() => { unlinkSync(path); rmdirSync(folder) })
  for (const [input,why] of [['{','Invalid JSON'],['{}','Expected version'],[' '.repeat(2097153),'2 MiB']]) {
    writeFileSync(path,input)
    const r = cli(path)
    assert.equal(r.status, 1)
    assert.equal(r.stdout, '')
    assert.ok(r.stderr.includes(why))
  }
  assert.match(cli().stderr, /Usage:/)
})

test('browser entry modules parse even when Playwright is not installed', () => {
  for (const path of ['src/ui.js','src/world/main.js','src/world/deck.js','src/workspace.js','src/workspace3d.js']) {
    const r = spawnSync(process.execPath, ['--check',path], {encoding:'utf8'})
    assert.equal(r.status, 0, r.stderr)
  }
})
