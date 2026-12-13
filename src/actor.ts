import Phaser from 'phaser'
import type { Fighter } from './duel.ts'
import { timings, type Timing } from './moves.ts'

type Clip = Timing & { keys: [number, string][] }
type Atlas = {
  scale: number
  poses: Record<string, [number, number, number, number, number, number]>
  animations: Record<string, Clip>
}

const clamp = (n: number) => Math.min(1, Math.max(0, n))
const smooth = (n: number) => clamp(n) ** 2 * (3 - 2 * clamp(n))

export function makeGroundTextures(scene: Phaser.Scene) {
  for (const [name, color] of [['shadow', '#170e07'], ['dust', '#d9ad78']]) {
    const texture = scene.textures.createCanvas(name, 256, 128)!
    const c = texture.context
    c.scale(1, .5)
    const g = c.createRadialGradient(128, 128, 0, 128, 128, 128)
    g.addColorStop(0, color + 'e6')
    g.addColorStop(.55, color + '90')
    g.addColorStop(1, color + '00')
    c.fillStyle = g
    c.fillRect(0, 0, 256, 256)
    texture.refresh()
  }
}

export class Actor {
  private sprite: Phaser.GameObjects.Image
  private shadows: Phaser.GameObjects.Image[]
  private data: Atlas
  private native: number
  private gait = 0
  private prevX = 0
  private prevY = 0

  constructor(scene: Phaser.Scene, name: 'jade' | 'red') {
    this.native = name === 'jade' ? 1 : -1
    this.data = scene.cache.json.get(name)
    const atlas = scene.textures.get(name)
    for (const [id, [x, y, w, h]] of Object.entries(this.data.poses)) atlas.add(id, 0, x, y, w, h)
    this.sprite = scene.add.image(0, 0, name, 'rest')
    this.shadows = Array.from({ length: 4 }, () => scene.add.image(0, 0, 'shadow').setDepth(1))
  }

  draw(f: Fighter, phase: number, clock: number, resultAge: number) {
    const { x, y, z, face, action } = f
    const age = resultAge || f.age
    const size = 1 + (y - 494) * .00083
    const duration = timings[action].duration
    const t = age / duration
    const ease = (frames: number) => smooth(age / frames) * smooth((duration - age) / frames)
    const rushing = action === 'rush' && age >= timings.rush.contact && age <= timings.rush.end
    const traveling = f.walking || action === 'dash' || rushing
    if (traveling) this.gait += Math.hypot(x - this.prevX, (y - this.prevY) * 1.25) / 191
    else this.gait = 0
    this.prevX = x
    this.prevY = y
    const stride = this.gait % 1
    const clip = this.data.animations[f.walking ? 'run' : action]
    const tick = f.walking ? stride * clip.duration : age
    let id = clip.keys[0][1]
    for (const [at, frame] of clip.keys) {
      if (at > tick) break
      id = frame
    }
    // Preserve foot-space roots when trimming or reflecting individual frames.
    const [, , width, height, pivotX, pivotY] = this.data.poses[id]
    let lean = 0, dx = 0, sy = 1
    const breath = Math.sin(clock * .052 + this.native)
    if (action === 'idle') {
      sy += breath * .009
      if (this.native < 0) { sy -= (phase - 1) * .038; lean += (phase - 1) * 2.5 }
    }
    if (traveling) {
      lean += 3
      sy -= .025 * Math.abs(Math.sin(stride * 2 * Math.PI))
    }
    switch (action) {
      case 'hurt': case 'grabbed': {
        const recoil = smooth((1 - t) * 1.4)
        lean = -6 * recoil
        sy -= .046 * recoil
        break
      }
      case 'dash': case 'shoulder':
        lean += 5 * ease(5); sy -= .05 * ease(5); break
      case 'rush': {
        const wind = smooth(age / 21) * smooth((36 - age) / 6)
        const charge = smooth((age - 28) / 6) * smooth((duration - age) / 30)
        lean += -4 * wind + 4 * charge
        sy -= .07 * wind + .09 * charge
        dx += 8 * charge - 10 * wind
        break
      }
      case 'jump': case 'kick':
        lean = (action === 'jump' ? 4 : -2) * ease(6); break
      case 'spin': {
        const coil = smooth(age / 29) * smooth((46 - age) / 10)
        lean = -9 * coil
        sy -= .2 * coil
        break
      }
      case 'guard': sy -= .06 * ease(6); lean = -3 * ease(6); break
      case 'grab': {
        const reach = smooth((age - 15) / 11) * smooth((64 - age) / 27)
        lean = reach * 3
        sy -= ease(18) * .09
        break
      }
      case 'throw': lean = 3 - smooth(age / 20) * 11 + smooth((age - 32) / 40) * 8; break
      case 'victory': sy += .035 * smooth(age / 35); break
      case 'thrown': lean = -26 * t; sy -= .16 * t; break
      case 'down': case 'defeat': {
        const landing = timings.down.landing
        if (age < landing) {
          lean = -9 * smooth(age / landing)
          sy -= .17 * smooth(age / landing)
        } else {
          const squash = smooth(1 - (age - landing) / 14)
          sy -= .18 * squash
          if (action === 'down' && id === 'rest') sy -= .22 * smooth((duration - age) / 10)
        }
        break
      }
    }
    const flip = face !== this.native
    const unit = size / this.data.scale
    this.sprite.setFrame(id).setFlipX(flip).setOrigin(flip ? 1 - pivotX / width : pivotX / width, pivotY / height)
      .setScale(unit, unit * sy).setAngle(face * lean)
      .setAlpha(f.wake ? .91 + .09 * Math.cos(f.wake * .66) : 1)
      .setPosition(x + dx * size * face, y - z).setDepth(y + (this.native === 1 ? .1 : 0))
    const ground = 1 - clamp(z / 190)
    this.shadows[0].setPosition(x + 46 * size, y + 8).setDisplaySize(334 * size, 59 * size).setAngle(5).setAlpha(.38 * ground)
    this.shadows[1].setPosition(x, y).setDisplaySize(254 * size, 32 * size).setAlpha(.3 + .38 * ground)
    for (const i of [-1, 1]) {
      const step = traveling ? Math.cos(stride * 2 * Math.PI) : 1
      this.shadows[i < 0 ? 2 : 3].setPosition(x + i * 79 * step * size, y - 2 * i * face)
        .setDisplaySize(79 * size, 14 * size).setAlpha(.81 * ground)
    }
  }
}
