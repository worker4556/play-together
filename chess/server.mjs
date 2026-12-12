import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const port = Number(process.env.PORT || 4180)
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' }

createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname
  if (['/app/console.css', '/app/brand-mark.svg', '/app/wave.svg'].includes(pathname)) {
    const data = await readFile(new URL('../public' + pathname, import.meta.url))
    res.writeHead(200, { 'Content-Type': pathname.endsWith('.css') ? 'text/css' : 'image/svg+xml' })
    return res.end(data)
  }
  const relative = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).slice(1)
  const file = normalize(join(root, relative))
  if (!file.startsWith(root)) { res.writeHead(403); return res.end('Forbidden') }
  try {
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    // The local chess-only server has no lobby, analytics or ranking routes.
    res.end(file.endsWith('index.html') ? body.toString().replace(/<nav class="board-nav"[^]*?<\/nav>/, '') : body)
  } catch { res.writeHead(404); res.end('Not found') }
}).listen(port, '127.0.0.1', () => console.log(`Шахматы · http://127.0.0.1:${port}`))
