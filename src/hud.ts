import type { Duel, Fighter } from './duel.ts'

export type Mode = 'ready' | 'fight' | 'pause' | 'result'
const el = (id: string) => document.getElementById(id)!
const pad = (n: number) => String(n).padStart(2, '0')
function time(ticks: number, precise = false) {
  const sec = Math.floor(ticks / 60)
  return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}` + (precise ? `.${pad(Math.floor(ticks % 60 * 100 / 60))}` : '')
}

function label(node: Element, value: string) {
  if (node.textContent !== value) node.textContent = value
}

function meter(id: string) {
  const side = el(id)
  const bar = side.querySelector<HTMLElement>('.health')!
  const trail = side.querySelector<HTMLElement>('.trail')!
  const hp = side.querySelector('.hp')!
  let last = -1
  return (f: Fighter) => {
    if (last === f.hp) return
    last = f.hp
    label(hp, `${f.hp} / ${f.maxHp}`)
    bar.style.transform = trail.style.transform = `scaleX(${f.hp / f.maxHp})`
  }
}

function read(key: string) {
  try {
    const value = Number(localStorage.getItem(`huarong.${key}`))
    if (Number.isSafeInteger(value) && value > 0) return value
  } catch { /* The in-memory record is enough for this session. */ }
  return 0
}

function save(key: string, value: number) {
  try { localStorage.setItem(`huarong.${key}`, String(value)) } catch { /* Storage is optional. */ }
  return value
}

export class Hud {
  muted = !!read('muted')
  private best = read('best')
  private fastest = read('fastest')
  private jade = meter('jade')
  private red = meter('red')

  constructor() {
    el('loading').hidden = true
    this.soundLabel()
  }

  private soundLabel() {
    label(el('sound'), this.muted ? 'Muted' : 'Sound on')
  }

  toggleSound() {
    this.muted = !this.muted
    save('muted', Number(this.muted))
    this.soundLabel()
  }

  show(mode: Mode, duel: Duel) {
    el('hud').dataset.mode = mode
    if (mode === 'pause') {
      label(el('title'), 'Paused')
      label(el('prompt'), 'Enter to resume  ·  R to restart')
    } else if (mode === 'result' && duel.result) {
      if (duel.result === 'win' && (!this.fastest || duel.ticks < this.fastest)) {
        this.fastest = save('fastest', duel.ticks)
      }
      label(el('title'), { win: 'Victory', loss: 'Defeat', draw: 'Draw' }[duel.result])
      label(el('summary'), `Time ${time(duel.ticks, true)}　 ·　 Best combo ${duel.bestCombo}`)
      label(el('prompt'), 'Enter to retry')
    }
    label(el('records'), `Fastest victory ${this.fastest ? time(this.fastest, true) : '—'}　 ·　 Longest combo ${this.best}`)
  }

  draw(duel: Duel) {
    if (duel.bestCombo > this.best) this.best = save('best', duel.bestCombo)
    this.jade(duel.player)
    this.red(duel.boss)
    label(el('clock'), time(duel.ticks))
    label(el('combo'), `Combo　${duel.combo}`)
    label(el('phase'), `Phase ${'I'.repeat(duel.phase)}`)
  }
}
