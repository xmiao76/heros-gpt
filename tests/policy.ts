import type { Duel, Input } from '../src/duel.ts'

/** A human-paced test player. Only observes the rendered poses and positions. */
export function practiced({ player: p, boss: b }: Pick<Duel, 'player' | 'boss'>, previousX = 0): Input {
  const dx = b.x - p.x, dy = b.y - p.y
  const dist = Math.abs(dx), side = Math.sign(dx)
  let x = 0, y = 0, j = false
  if (p.action.startsWith('strike')) {
    j = p.age === 20 && p.action !== 'strike4'
  } else if (p.action === 'idle') {
    const danger: Record<string, number> = { swing: 44, rush: 64, spin: 61, grab: 29 }
    if (b.age <= (danger[b.action] ?? -1)) {
      // Notice the windup, step into the roomier lane, flank until recovery.
      if (b.age >= 7) {
        if (Math.abs(dy) < 98) y = b.y > 510 ? -1 : 1
        if (dist > 205 && Math.abs(dy) > 92) x = side
      }
    } else {
      if (dist > 198 || p.face !== side) x = side
      if (Math.abs(dy) > 22) y = Math.sign(dy)
      if (!x && !y && !b.protected && b.action !== 'guard' && b.action !== 'down') j = true
    }
  }
  return { x, y, j, k: false, tapX: x !== previousX ? x : 0 }
}
