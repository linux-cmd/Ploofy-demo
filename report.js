import {readFile,stat} from 'node:fs/promises'
import {analyze} from './src/analyze.js'
import {formatReport} from './src/report.js'

const args = process.argv.slice(2)
try {
  if (args.length !== 1) throw Error('Usage: node report.js path/to/log.json')
  if ((await stat(args[0])).size > 2 * 1024 * 1024) throw Error('File exceeds 2 MiB.')
  const log = JSON.parse(await readFile(args[0], 'utf8'))
  process.stdout.write(formatReport(log, analyze(log).events, 'built-in'))
} catch (err) {
  console.error('Cannot generate report: ' + (err instanceof SyntaxError ? 'Invalid JSON.' : err.message))
  process.exitCode = 1
}
