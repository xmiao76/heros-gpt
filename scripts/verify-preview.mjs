// Single opt-in entry point for a checked revision. No Git production integration.
import { spawn } from 'node:child_process'
import { preview } from 'vite'
import { upload } from './preview.mjs'

function node(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { stdio: 'inherit' })
    child.on('error', reject)
    child.on('exit', code => code === 0 ? resolve() : reject(new Error(`Check failed: ${args.join(' ')}`)))
  })
}

await node(process.env.npm_execpath, 'test')
await node(process.env.npm_execpath, 'run', 'build')
const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } })
try {
  await Promise.all([node('scripts/browser.mjs'), node('scripts/replay.mjs')])
} finally { await server.close() }

const url = await upload(['--project-name', 'heros-gpt'])
// Keep local captures intact. Check the immutable deployment, not a branch alias.
delete process.env.CAPTURE
await node('scripts/browser.mjs', url)
