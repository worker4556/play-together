import { execFileSync } from 'node:child_process'
import { BlockList, connect, createServer } from 'node:net'
import { networkInterfaces } from 'node:os'

const interfaces = Object.values(networkInterfaces()).flat().filter(item =>
  !item.internal && item.family === 'IPv4' && item.cidr &&
  /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(item.address))
const address = process.argv[2] || (interfaces.length === 1 && interfaces[0].address)
const wifi = interfaces.find(item => item.address === address)
if (!wifi) {
  console.error('Укажите IPv4 Wi-Fi после node lan.mjs', interfaces.map(item => item.address))
  process.exit(1)
}

const local = new BlockList()
const prefix = Number(wifi.cidr.split('/')[1])
if (!prefix) throw new Error('Проверьте маску локальной сети')
local.addSubnet(address, prefix)
const port = 4298
const server = createServer(client => {
  if (!local.check(client.remoteAddress)) return client.destroy()
  const upstream = connect(4297, '127.0.0.1')
  const close = () => {
    client.destroy()
    upstream.destroy()
  }
  for (const socket of [client, upstream]) {
    socket.on('error', close)
    socket.on('close', close)
  }
  client.pipe(upstream).pipe(client)
})
server.listen(port, address, () => {
  execFileSync('docker', ['compose', '-p', 'play-together-lan', '-f', 'compose.yaml',
    '-f', 'compose.lan.yaml', 'up', '--build', '-d', '--wait'], {
    cwd: new URL('.', import.meta.url), stdio: 'inherit',
    env: { ...process.env, LAN_IP: address, LAN_PORT: String(port), PUBLISH_IP: '127.0.0.1', PUBLISH_PORT: '4297', PILOT_KEY: '' },
  })
  console.log('Ведущий  http://127.0.0.1:4297/')
  console.log('Wi-Fi    http://' + address + ':' + port + '/')
  console.log('Оставьте терминал открытым. Ctrl+C отключит доступ по Wi-Fi.')
})
