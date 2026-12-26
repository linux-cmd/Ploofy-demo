import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'}
const assets=new Set(['index.html','workspace.html','film.html','classic.html','style.css','world.css','workspace.css','src/workspace.js','src/workspace3d.js','src/ui.js','src/report.js','src/analyze.js','src/log.js',
  'src/motion.js','src/sim.js','src/scene.js','src/track3d.js','vendor/three.bundle.min.js',
  'src/world/main.js','src/world/text3d.js','src/world/kit.js','src/world/deck.js','src/world/fx.js','src/world/bold.js',
  'assets/fonts/space-grotesk-700.json','assets/fonts/inter-600.json',
  'samples/motor-stall.json','samples/normal.json','samples/missing-encoder.json'])
const port = Number(process.env.PLOOFY_PORT ?? 4173)
createServer(async(req,res)=>{
  const path=req.url.split('?')[0]
  const name=path==='/'?'index.html':path.slice(1)
  if(!assets.has(name)) return res.writeHead(404).end()
  try {
    const body=await readFile(new URL(name,import.meta.url))
    res.writeHead(200,{'Content-Type':types[name.split('.').pop()]+'; charset=utf-8',
      'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'"})
    res.end(body)
  } catch {res.writeHead(500).end()}
}).listen(port,'127.0.0.1',()=>console.log('Ploofy running at http://127.0.0.1:'+port+'/'))
