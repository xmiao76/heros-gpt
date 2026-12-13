import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { timings, type Action, type Timing } from '../src/moves.ts'

const shared = ['idle', 'hurt', 'down', 'victory', 'defeat'] as const
const jade = ['strike1', 'strike2', 'strike3', 'strike4', 'shoulder', 'dash', 'jump', 'kick', 'burst', 'grabbed', 'thrown'] as const
const red = ['swing', 'rush', 'spin', 'guard', 'grab', 'throw'] as const

test('every simulation action is assigned to a fighter', () => {
  assert.deepEqual([...shared, ...jade, ...red].sort(), Object.keys(timings).sort())
})

for (const name of ['jade', 'red']) {
  test(`${name}: trimmed poses fit inside the transparent texture`, () => {
    const image = readFileSync(`public/${name}.webp`)
    assert.equal(image.toString('ascii', 12, 16), 'VP8X')
    assert.ok(image[20] & 16, 'expected alpha channel')
    const width = image.readUIntLE(24, 3) + 1, height = image.readUIntLE(27, 3) + 1
    assert.ok(width <= 4096 && height <= 4096)
    const atlas = JSON.parse(readFileSync(`public/${name}.json`, 'utf8'))
    for (const [x, y, w, h, pivotX, pivotY] of Object.values<number[]>(atlas.poses)) {
      assert.ok(x > 0 && y > 0 && x + w < width && y + h < height)
      assert.ok(pivotX > 0 && pivotX < w && pivotY > 0)
    }
  })

  test(`${name}: ordered pose keys share simulation contact, release and landing ticks`, () => {
    const { poses, animations } = JSON.parse(readFileSync(`public/${name}.json`, 'utf8'))
    const list: (Action | 'run')[] = [...shared, 'run', ...name === 'jade' ? jade : red]
    for (const move of list) {
      const { keys, ...markers } = animations[move] as Timing & { keys: [number, string][] }
      if (move !== 'run') assert.deepEqual(markers, timings[move], move)
      assert.equal(keys[0][0], 0)
      let previous = -1
      for (const [at, id] of keys) {
        assert.ok(at > previous && at < markers.duration && poses[id], `${move}: invalid key ${at} ${id}`)
        previous = at
      }
      if (markers.contact !== undefined) {
        assert.ok(keys.some(([at]) => at === markers.contact), `${move}: missing contact pose`)
      }
    }
  })
}
