import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'

const hash = input => createHash('sha256').update(input).digest('hex')
const files = {}
for (const item of await readdir('dist', { recursive: true, withFileTypes: true })) {
  if (!item.isFile()) continue
  const path = `${item.parentPath}/${item.name}`.replaceAll('\\', '/').slice('dist/'.length)
  if (path !== 'build.json') files[path] = hash(await readFile(`dist/${path}`))
}
const id = hash(JSON.stringify(files, Object.keys(files).sort()))
await writeFile('dist/build.json', JSON.stringify({ id, files }, null, 2) + '\n')
console.log(`Build ID: ${id}`)
