import { attacks, timings, type Action, type Attack, type Strike, type Timing } from './moves.ts'

export type Input = { x: number; y: number; j: boolean; k: boolean; tapX: number }
type Side = 'player' | 'boss'
type Direction = 1 | -1
type Decision = 'swing' | 'guard' | 'rush' | 'grab' | 'spin'
type Command = 'j' | 'k' | 'burst'
export type Fighter = {
  x: number; y: number; z: number; face: Direction
  hp: number; maxHp: number; action: Action; age: number
  protected: boolean; walking: boolean
  wake: number; spent: boolean; drift: number
}

const patterns: Record<1 | 2 | 3, Decision[]> = {
  1: ['rush', 'swing', 'guard', 'rush', 'swing', 'guard', 'swing'],
  2: ['grab', 'swing', 'guard', 'rush', 'grab', 'guard', 'swing', 'rush'],
  3: ['spin', 'grab', 'rush', 'guard', 'swing', 'spin', 'rush', 'grab', 'guard'],
}
const distances: Record<Decision, number> = { rush: 416, swing: 220, guard: 226, grab: 146, spin: 234 }
const CHORD = 3
const dashWindow = 14
const dir = (n: number): Direction => n < 0 ? -1 : 1
const clampX = (x: number) => Math.max(166, Math.min(1114, x))
const arc = (t: number) => 4 * t * (1 - t)

function fighter(x: number, face: Direction, hp: number): Fighter {
  return { x, y: 494, z: 0, face, hp, maxHp: hp, action: 'idle', age: 0,
    protected: false, walking: false, wake: 0, spent: false, drift: 0 }
}

function start(f: Fighter, action: Action, age = 0) {
  f.action = action
  f.walking = f.spent = false
  f.age = age
  f.drift = 0
}

function move(f: Fighter, dx: number, dy = 0) {
  f.x = clampX(f.x + dx)
  f.y = Math.max(387, Math.min(630, f.y + dy))
}

function walk(f: Fighter, x: number, y: number, speed: number) {
  const length = Math.max(1, Math.hypot(x, y))
  const oldX = f.x, oldY = f.y
  move(f, speed * x / length, speed * y * 0.72 / length)
  f.walking = oldX !== f.x || oldY !== f.y
}

function active(f: Fighter) {
  const timing: Timing = timings[f.action]
  return timing.contact !== undefined && f.age >= timing.contact && f.age <= (timing.end ?? timing.contact)
}

function contact(a: Fighter, b: Fighter): Attack | undefined {
  const hit = attacks[a.action]
  if (!hit || a.spent || b.protected || !active(a)) return
  const dx = (b.x - a.x) * a.face
  if ((!hit.around && dx < 0) || Math.abs(dx) > hit.reach) return
  if (Math.abs(b.y - a.y) > hit.depth || b.z > hit.height) return
  if (a.action === 'grab' && !canGrab(b)) return
  return hit
}

function canGrab(p: Fighter) {
  return !p.protected && p.z === 0 && p.action !== 'jump' && p.action !== 'kick' && p.action !== 'down'
}

/** Pure fixed-tick model. Render the state after stepping; never advance poses from wall time. */
export class Duel {
  player = fighter(455, 1, 100)
  boss = fighter(825, -1, 960)
  ticks = 0
  combo = 0
  bestCombo = 0
  phase: 1 | 2 | 3 = 1
  result: 'win' | 'loss' | 'draw' | null = null
  events: { type: string; fighter: Side; action: Action }[] = []

  private rest = 46
  private plan = 0
  private previous: Decision[] = []
  private comboUntil = 0
  private link?: Strike
  private linkUntil = 0
  private command?: Command
  private bufferedUntil = 0
  private lastJ = -100
  private lastK = -100
  private lastTap = 0
  private tapUntil = 0
  private takeoff = 0
  private airX = 0
  private airY = 0
  private kicked = false
  private releaseX = 0
  private throwTo = 0

  /** Forget both queued actions and half-completed chords/double taps when focus is lost. */
  clearInput() {
    this.command = undefined
    this.lastJ = this.lastK = -100
    this.lastTap = 0
  }

  private emit(type: string, fighter: Side) {
    this.events.push({ type, fighter, action: this[fighter].action })
  }

  private advance(f: Fighter) {
    f.walking = false
    if (f.wake) f.wake--
    if (++f.age >= timings[f.action].duration && f.action !== 'idle') {
      if (f.action === 'down') f.wake = 24
      const airAge = this.ticks - this.takeoff
      if (f.action === 'kick' && airAge < timings.jump.duration) start(f, 'jump', airAge)
      else start(f, 'idle')
    }
    f.protected = f.wake > 0 || f.action === 'down'
    if (f.action === 'down' && f.age <= timings.down.landing) {
      const t = f.age / timings.down.landing
      f.z = 26 * arc(t)
      move(f, f.drift * (1 - t))
    }
    if (f.action === 'hurt' && f.age <= 7) move(f, f.drift)
  }

  private readEdges(input: Input) {
    if (input.j) this.lastJ = this.ticks
    if (input.k) this.lastK = this.ticks
    if (input.j || input.k) {
      const both = this.ticks - Math.min(this.lastJ, this.lastK) <= CHORD
      this.command = both ? 'burst' : input.j ? 'j' : 'k'
      if (both) this.lastJ = this.lastK = -100
      this.bufferedUntil = this.ticks + 9
    }
    if (this.ticks > this.bufferedUntil) this.command = undefined
    if (!input.tapX) return false
    const dash = this.lastTap === input.tapX && this.ticks <= this.tapUntil
    this.lastTap = dash ? 0 : input.tapX
    this.tapUntil = this.ticks + dashWindow
    return dash
  }

  private control(input: Input) {
    const p = this.player
    const dash = this.readEdges(input)
    if (this.ticks > this.linkUntil) this.link = undefined
    const idle = p.action === 'idle'
    if (idle && input.x) p.face = dir(input.x)
    // Start singles immediately. The second edge can still replace their first
    // three startup frames, well before any active frame, in either order.
    const startup = p.age <= CHORD && (p.action === 'jump' || p.action === 'shoulder' || p.action.startsWith('strike'))
    const timing: Timing = timings[p.action]
    const canLink = this.link && p.spent && timing.end !== undefined && p.age >= timing.end + 3
    if (this.command === 'burst' && (idle || startup || p.action === 'dash')) {
      start(p, 'burst')
    } else if (idle && dash) {
      p.face = dir(input.tapX)
      start(p, this.command === 'j' ? 'shoulder' : 'dash')
      if (p.action === 'dash') this.emit('dash', 'player')
    } else if (this.command === 'j' && p.action === 'dash') {
      start(p, 'shoulder')
    } else if (this.command === 'j' && p.action === 'jump' && !this.kicked && p.age <= timings.jump.landing - timings.kick.contact) {
      this.kicked = true
      start(p, 'kick')
    } else if (this.command === 'j' && (idle || canLink)) {
      start(p, this.link ?? 'strike1')
    } else if (this.command === 'k' && idle) {
      start(p, 'jump')
      this.takeoff = this.ticks
      this.kicked = false
      const speed = 4.5 / Math.max(1, Math.hypot(input.x, input.y))
      this.airX = input.x * speed
      this.airY = input.y * speed * 0.72
      this.emit('jump', 'player')
    } else {
      if (idle) walk(p, input.x, input.y, 4.75)
      return
    }
    this.command = this.link = undefined
  }

  private playerMotion() {
    const p = this.player
    if (p.action === 'jump' || p.action === 'kick') {
      const age = this.ticks - this.takeoff
      if (age <= timings.jump.landing) {
        p.z = 118 * arc(age / timings.jump.landing)
        move(p, this.airX, this.airY)
      }
      if (age === timings.jump.landing) this.emit('landing', 'player')
    } else if (p.action === 'burst') {
      p.protected ||= p.age <= 19
      p.z = 0
    } else if (p.action === 'dash') {
      move(p, p.face * (15 - p.age * 0.36))
    } else if (p.action === 'shoulder' && p.age <= timings.shoulder.end && !p.spent) {
      move(p, p.face * 10.5)
    } else if (p.action.startsWith('strike') && p.age >= 3 && p.age < 10) {
      move(p, p.face * 1.6)
    }
  }

  private think() {
    const p = this.player, b = this.boss
    if (b.action !== 'idle') return
    const dx = p.x - b.x, dy = p.y - b.y
    b.face = dir(dx)
    if (this.rest) this.rest--
    const pattern = patterns[this.phase]
    let choice = pattern[this.plan % pattern.length]
    // Break away only when pressed; a distant target invites a straight rush.
    if (choice === 'spin' && Math.abs(dx) > 268) choice = 'rush'
    if (choice === 'grab' && !canGrab(p)) choice = 'swing'
    if (this.previous.length === 2 && this.previous.every(move => move === choice)) {
      choice = choice === 'swing' ? 'rush' : 'swing'
    }
    // Require a tighter line for the shortest tell, so even a player in a
    // corner can react for ten ticks, then clear the lane before contact.
    const inReach = Math.abs(dy) <= (choice === 'grab' ? 14 : 30) && Math.abs(dx) <= distances[choice]
    if (!this.rest && inReach && p.action !== 'down') {
      this.previous = [...this.previous.slice(-1), choice]
      this.plan++
      start(b, choice)
      if (choice !== 'guard') this.emit('warning', 'boss')
      this.rest = [0, 29, 22, 11][this.phase]
    } else {
      const speed = [0, 2.55, 2.8, 3.1][this.phase]
      walk(b, Math.abs(dx) > Math.min(178, distances[choice] - 5) ? b.face : 0, Math.abs(dy) > 3 ? Math.sign(dy) : 0, speed)
    }
  }

  private separate() {
    const p = this.player, b = this.boss
    if (p.z > 72 || Math.abs(p.y - b.y) >= 34 || Math.abs(p.x - b.x) >= 112) return
    const away = p.x < b.x ? -1 : 1
    // Landing or stepping into the other lane can overlap both roots. Ease them
    // apart over several ticks instead of teleporting one fighter a full width.
    move(p, away * Math.min(8, 112 - Math.abs(p.x - b.x)))
    move(b, -away * Math.min(8, 112 - Math.abs(p.x - b.x)))
  }

  private react(side: Side, hit: Attack) {
    const target = this[side], other = side === 'player' ? this.boss : this.player
    target.hp = Math.max(0, target.hp - hit.damage)
    this.emit('hit', side)
    if (side === 'player') {
      this.combo = 0
      this.link = undefined
      this.clearInput()
    } else {
      this.bestCombo = Math.max(this.bestCombo, ++this.combo)
      this.comboUntil = this.ticks + 40
      // A committed boss attack can take damage but cannot be stun-locked.
      // Once its final contact passes, even a light strike interrupts recovery.
      const a = target.action
      if (other.action !== 'strike4' && (a === 'swing' || a === 'rush' || a === 'spin') && target.age <= timings[a].end) return
      // A delayed jab alone must not restart hit-stun forever between chains.
      this.rest = hit.down ? 6 : 4
    }
    const down = hit.down || target.z > 0
    target.z = 0
    start(target, down ? 'down' : 'hurt')
    target.face = dir(other.x - target.x)
    target.drift = -target.face * (down ? 10 : 1.5)
    target.protected = down
  }

  private catchPlayer() {
    this.combo = 0
    this.link = undefined
    this.clearInput()
    start(this.boss, 'throw')
    start(this.player, 'grabbed')
    this.player.face = dir(this.boss.x - this.player.x)
    this.emit('grab', 'boss')
  }

  /** One clock owns both poses and the only throw-damage event. */
  private throwMotion() {
    const p = this.player, b = this.boss, age = b.age
    const { release, landing } = timings.throw
    if (age < release) {
      move(p, (b.x + b.face * 106 - p.x) * 0.24, (b.y - p.y) * 0.24)
      p.z = 28 * age / release
    } else if (age < landing) {
      if (age === release) {
        start(p, 'thrown')
        this.releaseX = p.x
        // A corner toss goes across the boss, not into an invisible wall.
        const out = b.x + b.face * 320
        this.throwTo = clampX(out === clampX(out) ? out : b.x - b.face * 250)
        this.emit('release', 'boss')
      }
      const t = (age - release) / (landing - release)
      p.x = this.releaseX + (this.throwTo - this.releaseX) * t
      p.z = 28 * (1 - t) + 99 * arc(t)
    } else if (age === landing) {
      p.x = this.throwTo
      p.z = 0
      this.react('player', attacks.grab!)
      start(p, 'down', timings.down.landing)
      p.protected = true
      this.emit('landing', 'player')
    }
  }

  private contacts() {
    const p = this.player, b = this.boss
    // Snapshot both contacts before reacting so a trade can be a draw.
    const pHit = contact(p, b), bHit = contact(b, p)
    if (pHit) {
      p.spent = true
      if (b.action === 'guard' && (p.x - b.x) * b.face >= 0) {
        this.combo = 0
        this.link = undefined
        this.emit('block', 'boss')
      } else {
        if (p.action === 'burst') p.hp = Math.max(1, p.hp - 5)
        this.link = pHit.next
        this.linkUntil = this.ticks + 24
        this.react('boss', pHit)
      }
    }
    if (bHit) {
      if (bHit === attacks.grab) {
        if (!pHit) this.catchPlayer()
      } else {
        b.spent = true
        this.react('player', bHit)
      }
    }
    if (!p.spent && p.age === (timings[p.action] as Timing).end) this.combo = 0
  }

  private outcome() {
    const p = this.player, b = this.boss
    if (!p.hp || !b.hp) {
      this.result = !p.hp ? !b.hp ? 'draw' : 'loss' : 'win'
      start(p, p.hp ? 'victory' : 'defeat')
      start(b, b.hp ? 'victory' : 'defeat')
      p.z = b.z = 0
      p.protected = b.protected = false
      return
    }
    const phase = b.hp * 10 <= b.maxHp * 3 ? 3 : b.hp * 10 <= b.maxHp * 6 ? 2 : 1
    while (this.phase < phase) {
      this.phase++
      this.plan = 0
      this.emit('phase', 'boss')
    }
  }

  step(input: Input) {
    this.events = []
    if (this.result) return
    this.ticks++
    if (this.ticks > this.comboUntil) this.combo = 0
    const p = this.player, b = this.boss
    this.advance(b)
    if (b.action === 'throw' && b.age <= timings.throw.landing) {
      p.age++
      this.throwMotion()
    } else {
      this.advance(p)
      this.control(input)
      this.playerMotion()
      this.think()
      if (b.action === 'rush' && active(b) && !b.spent) move(b, 11.25 * b.face)
      this.separate()
      for (const side of ['player', 'boss'] as const) {
        const f = this[side], timing: Timing = timings[f.action]
        if (f.walking && !(f.age % 17)) this.emit('movement', side)
        if (f.age === timing.contact) this.emit('attack', side)
        if (f.action === 'down' && f.age === timing.landing) this.emit('landing', side)
      }
      this.contacts()
    }
    this.outcome()
  }
}
