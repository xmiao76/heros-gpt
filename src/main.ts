import Phaser from 'phaser'
import { Actor, makeGroundTextures } from './actor.ts'
import { Soundscape } from './audio.ts'
import { Duel, type Input } from './duel.ts'
import { Hud, type Mode } from './hud.ts'

const tick = 1000 / 60
const keys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight',
  'KeyJ','KeyK','Enter','NumpadEnter','Escape','KeyP','KeyR','KeyM'])

class Clearing extends Phaser.Scene {
  private duel = new Duel()
  private music = new Soundscape()
  private hud!: Hud
  private jade!: Actor
  private red!: Actor
  private mode: Mode = 'ready'
  private held = new Set<string>()
  private inputEdges = { j: false, k: false, tapX: 0 }
  private accumulated = 0
  private clock = 0
  private resultAge = 0
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter

  preload() {
    this.load.image('clearing', '/clearing.webp')
    for (const name of ['jade', 'red']) {
      this.load.image(name, `/${name}.webp`)
      this.load.json(name, `/${name}.json`)
    }
    this.load.on('loaderror', () => {
      document.getElementById('loading')!.textContent = 'Could not load the clearing. Reload to try again.'
    })
  }

  create() {
    if (this.load.totalFailed) return
    this.add.image(640, 360, 'clearing').setDisplaySize(1280, 720)
    makeGroundTextures(this)
    this.jade = new Actor(this, 'jade')
    this.red = new Actor(this, 'red')
    this.dust = this.add.particles(0, 0, 'dust', {
      emitting: false, lifespan: { min: 230, max: 540 }, speedX: { min: -62, max: 62 },
      speedY: { min: -52, max: -18 }, scale: { start: .08, end: .32 },
      alpha: { start: .15, end: 0 },
    }).setDepth(650)
    this.hud = new Hud()
    this.setMode('ready')
    window.addEventListener('keydown', this.onKey)
    window.addEventListener('keyup', event => this.held.delete(event.code))
    window.addEventListener('blur', this.onBlur)
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.onBlur() })
  }

  private onBlur = () => {
    if (this.mode === 'fight') this.setMode('pause')
  }

  private setMode(mode: Mode) {
    this.mode = mode
    this.accumulated = 0
    this.held.clear()
    this.inputEdges = { j: false, k: false, tapX: 0 }
    this.duel.clearInput()
    this.dust.setActive(mode === 'fight')
    this.hud.draw(this.duel)
    this.hud.show(mode, this.duel)
    this.music.update(mode === 'fight', this.hud.muted, this.duel.phase)
  }

  private onKey = (event: KeyboardEvent) => {
    const code = event.code
    if (!keys.has(code) || event.altKey || event.metaKey || event.ctrlKey) return
    event.preventDefault()
    if (event.repeat || this.held.has(code)) return
    this.music.unlock()
    if (code === 'KeyM') {
      this.hud.toggleSound()
      this.music.update(this.mode === 'fight', this.hud.muted, this.duel.phase)
    } else if (code === 'KeyP' || code === 'Escape') {
      if (this.mode === 'fight') this.setMode('pause')
      else if (this.mode === 'pause') this.setMode('fight')
    } else if (code === 'Enter' || code === 'NumpadEnter' || (code === 'KeyR' && this.mode === 'pause')) {
      if (this.mode === 'fight') return
      if (this.mode !== 'pause' || code === 'KeyR') {
        this.duel = new Duel()
        this.clock = this.resultAge = 0
        this.dust.killAll()
      }
      this.setMode('fight')
    } else if (this.mode === 'fight') {
      this.held.add(code)
      if (code === 'KeyJ') this.inputEdges.j = true
      if (code === 'KeyK') this.inputEdges.k = true
      if (code === 'ArrowLeft' || code === 'KeyA') this.inputEdges.tapX = -1
      if (code === 'ArrowRight' || code === 'KeyD') this.inputEdges.tapX = 1
    }
  }

  private controls(): Input {
    const held = (a: string, b: string) => Number(this.held.has(a) || this.held.has(b))
    const x = held('ArrowRight','KeyD') - held('ArrowLeft','KeyA')
    const y = held('ArrowDown','KeyS') - held('ArrowUp','KeyW')
    const input = { ...this.inputEdges, x, y }
    this.inputEdges = { j: false, k: false, tapX: 0 }
    return input
  }

  private step() {
    this.clock++
    if (this.mode === 'result') this.resultAge++
    if (this.mode !== 'fight') return
    const d = this.duel
    d.step(this.controls())
    for (const event of d.events) {
      this.music.cue(event.type, event.fighter === 'boss', event.action)
      const actor = d[event.fighter]
      if (event.type === 'movement' || event.type === 'landing' || event.type === 'dash') {
        this.dust.explode(event.type === 'movement' ? 3 : 10, actor.x - 48 * actor.face, actor.y)
      }
    }
    if (d.result) {
      this.music.cue({ win: 'victory', loss: 'defeat', draw: 'draw' }[d.result], false)
      this.setMode('result')
    }
  }

  update(_time: number, delta: number) {
    if (!this.hud || this.mode === 'pause') return
    // No accumulated time debt after focus changes or prolonged browser stalls.
    this.accumulated += Math.min(delta, 250)
    while (this.accumulated >= tick) {
      this.accumulated -= tick
      this.step()
    }
    const d = this.duel
    this.music.update(this.mode === 'fight', this.hud.muted, d.phase)
    this.jade.draw(d.player, d.phase, this.clock, this.resultAge)
    this.red.draw(d.boss, d.phase, this.clock, this.resultAge)
    this.hud.draw(d)
  }
}

new Phaser.Game({
  type: Phaser.CANVAS, parent: 'stage', width: 1280, height: 720,
  banner: false, scene: Clearing, audio: { noAudio: true },
  input: { keyboard: false, mouse: false, touch: false },
  fps: { smoothStep: false },
})
