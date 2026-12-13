// Huarong Road: an antiphony for plucked strings, bamboo flute and hide drums.
// Degrees of D minor pentatonic, with 0 = D4 (zither right hand starts two
// degrees lower). Each group is a beat; '-' sustains the previous note.
const hz = (n: number) => 293.665 * 2 ** (Math.floor(n / 5) + [0, 3, 5, 7, 10][(n % 5 + 5) % 5] / 12)
const score: [number, string, string][] = [
  // bass   zither                flute
  [-5, '...2 3... .5.. ..3.', '.... .... .... ....'],
  [-7, '.... ..2. .... 0...', '3--- ---2 1--- ----'],
  [-6, '..0. .2.. 3... 5.4.', '.... .... .... ....'],
  [-5, '.... .... ...0 ....', '2--1 0--- ---- ....'],
  [-3, '.... 3.5. .6.. ....', '.... .... .... .3-4'],
  [-6, '.... .... ..4. .2..', '5--- --4- 3--- 2-..'],
  [-7, '2..3 .2.. ...0 ....', '.... ..1- 2-3- 1---'],
  [-5, '.... .... 0... ....', '0--- ---- -... ....'],
  [-5, '.03. ...5 7... .5..', '.... .... .... ....'],
  [-2, '.... 2... .... 3.5.', '..3- --5- 4-3- --..'],
  [-6, '.... ...4 6... .4..', '2--- --.. .... ...2'],
  [-3, '.2.. .... .... ...3', '3--- ---- --2- 1-..'],
  [-4, '1..2 ..1. .... ....', '.... .... .1-2 3---'],
  [-6, '.... 4... ...2 ....', '5-4- ---3 2--- ----'],
  [-7, '..3. 2... .... .0..', '.... ..3- -2-1 --2-'],
  [-5, '.... .... .0.. ....', '0--- ---- .... ....'],
]
const rhythms = [
  ['D... .... .... ....', '.... ..h. D... ....', 'D... .... ..d. ....', '.... .... .... ..hh'],
  ['D... ..h. D... .d..', 'D... ...h ..d. h...', 'D... d... ..D. ..h.', 'd... .... D... .h.h'],
  ['D..h ..d. D..h .h..', 'D... d.hh ..D. d.h.', 'D.d. .h.. D... .hd.', 'D... .... d.hh dhhh'],
]
const vary = (spread: number) => 1 + (Math.random() * 2 - 1) * spread

/** A single audio clock, no fetches, timers, or permanently running oscillators. */
export class Soundscape {
  private band?: Ensemble
  private playing = false
  private ending = false
  private phase = 1
  private next = 0
  private step = 0

  unlock(): void {
    try {
      if (!this.band) this.band = new Ensemble(new AudioContext({ latencyHint: 'interactive' }))
      const ctx = this.band.ctx
      if (ctx.state !== 'running') void ctx.resume().catch(() => {})
    } catch { /* A disabled or unavailable audio device must not prevent play. */ }
  }

  update(active: boolean, muted: boolean, phase: number): void {
    const band = this.band
    if (!band) return
    // Use the absolute phase, not a count of 'phase' cues. A frame can span
    // multiple simulation ticks, and a muted player can miss a transition.
    const section = phase === 3 ? 3 : phase === 2 ? 2 : 1
    const changed = section !== this.phase
    if (changed && active) {
      this.phase = section
      this.step = (section - 1) * 64
    }
    if (!active || muted) {
      if (this.playing || (this.ending && muted)) {
        band.silence()
        this.playing = this.ending = false
      }
      return
    }
    const now = band.ctx.currentTime
    if (!this.playing) {
      band.open()
      this.next = now + .025
      this.playing = true
      this.ending = false
    }
    if (changed) {
      if (section > 1) band.threshold(now, section)
      this.next = now + .045
    }
    // Small lookahead keeps the meter steady between frames. Never play catch-up
    // after a stalled frame or browser suspension.
    const interval = 15 / [0, 70, 82, 98][section]
    if (this.next < now) this.next = now + 0.01
    while (this.next < now + 0.15) {
      band.pulse(this.next, this.step++, interval, section)
      this.next += interval
    }
  }

  cue(event: string, boss: boolean, action = ''): void {
    const band = this.band
    if (!band) return
    if (event === 'victory' || event === 'defeat' || event === 'draw') {
      if (this.playing) band.coda(event)
      this.ending = this.playing
      this.playing = false
      this.phase = 1
      this.step = 0
    } else if (this.playing && event !== 'phase') {
      band.foley(event, boss, action)
    }
  }

  dispose(): void {
    if (this.band) void this.band.ctx.close().catch(() => {})
    this.band = undefined
    this.playing = this.ending = false
  }
}

class Ensemble {
  readonly ctx: AudioContext
  private readonly mix: GainNode
  private readonly room: ConvolverNode
  private readonly wind: AudioBuffer
  private readonly bamboo: PeriodicWave
  private readonly strings = new Map<number, AudioBuffer>()
  private gate!: GainNode

  constructor(ctx: AudioContext) {
    this.ctx = ctx
    this.wind = ctx.createBuffer(1, ctx.sampleRate * 7, ctx.sampleRate)
    const samples = this.wind.getChannelData(0)
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
    this.bamboo = ctx.createPeriodicWave(new Float32Array(8), new Float32Array([0, 1, .24, .14, .05, .045, .018, .009]))

    // Short, diffuse stereo reflections from the tree line. All voices share one IR.
    const ir = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.35), ctx.sampleRate)
    for (let side = 0; side < 2; side++) {
      const data = ir.getChannelData(side)
      for (let i = Math.floor(ctx.sampleRate * .026); i < data.length; i++) {
        data[i] = samples[i + side * data.length] * (1 - i / data.length) ** 5
      }
    }
    this.room = ctx.createConvolver()
    this.room.buffer = ir
    this.mix = ctx.createGain()
    const wet = ctx.createGain()
    wet.gain.value = .22
    this.room.connect(wet).connect(this.mix)
    const limit = ctx.createDynamicsCompressor()
    limit.threshold.value = -9
    limit.knee.value = 5
    limit.ratio.value = 8
    limit.release.value = .13
    // Leave headroom for trades and simultaneous throw + landing events.
    const output = ctx.createGain()
    output.gain.value = .72
    this.mix.connect(limit).connect(output).connect(ctx.destination)
  }

  // New gates isolate rapid retries from the preceding coda and kill queued notes
  // across a pause. All sources, including ambience, are finite and self-terminating.
  open(fade = .012) {
    const t = this.ctx.currentTime
    this.gate?.gain.setTargetAtTime(0, t, fade)
    this.gate = this.ctx.createGain()
    this.gate.connect(this.mix)
    this.gate.connect(this.room)
    this.mix.gain.setTargetAtTime(1, t, .008)
  }

  silence() {
    const t = this.ctx.currentTime
    this.gate.gain.setTargetAtTime(0, t, .008)
    this.mix.gain.setTargetAtTime(0, t, .008)
  }

  private envelope(t: number, length: number, level: number, pan: number, attack: number, hold = 0) {
    const amp = this.ctx.createGain()
    amp.gain.setValueAtTime(0, t)
    amp.gain.linearRampToValueAtTime(level, t + attack)
    if (hold) amp.gain.linearRampToValueAtTime(level * .8, t + hold)
    amp.gain.exponentialRampToValueAtTime(.00001, t + length)
    const place = this.ctx.createStereoPanner()
    place.pan.value = pan
    amp.connect(place).connect(this.gate)
    return amp
  }

  private tone(t: number, from: number, to: number, length: number, level: number, pan = 0, attack = .003) {
    const source = this.ctx.createOscillator()
    source.frequency.setValueAtTime(from, t)
    source.frequency.exponentialRampToValueAtTime(to, t + Math.min(length * .55, .16))
    source.connect(this.envelope(t, length, level, pan, attack))
    source.start(t)
    source.stop(t + length)
  }

  private air(t: number, from: number, to: number, length: number, level: number, pan: number, attack = .006, hold = 0) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.wind
    const filter = this.ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = 1.25
    filter.frequency.setValueAtTime(from, t)
    filter.frequency.exponentialRampToValueAtTime(to, t + length * .7)
    source.connect(filter).connect(this.envelope(t, length, level, pan, attack, hold))
    source.start(t, Math.random() * (this.wind.duration - length), length)
  }

  // A plucked string: recirculate a short excitation with a fractional delay,
  // taking a weighted average at each reflection so the high partials fade first.
  private string(degree: number) {
    const cached = this.strings.get(degree)
    if (cached) return cached
    const rate = this.ctx.sampleRate
    const wave = this.ctx.createBuffer(1, Math.floor(rate * 2.5), rate)
    const y = wave.getChannelData(0)
    const delay = rate / hz(degree) - .5
    const n = Math.floor(delay), fraction = delay - n
    const pick = Math.floor(n * .23)
    const excitation = this.wind.getChannelData(0)
    const loss = .999 - 2.6 / hz(degree)
    for (let i = 0; i < n; i++) y[i] = (excitation[i] - excitation[(i + pick) % n]) * .45
    let previous = 0
    for (let i = n; i < y.length; i++) {
      const sample = y[i - n] * (1 - fraction) + (y[i - n - 1] ?? 0) * fraction
      y[i] = (previous + sample) * .5 * loss
      previous = sample
    }
    this.strings.set(degree, wave)
    return wave
  }

  private pluck(t: number, degree: number, level: number, bend = false) {
    const source = this.ctx.createBufferSource()
    source.buffer = this.string(degree)
    const speed = vary(.002)
    source.playbackRate.setValueAtTime(speed * (bend ? .89 : 1.009), t)
    source.playbackRate.exponentialRampToValueAtTime(speed, t + (bend ? .14 : .032))
    const body = this.ctx.createBiquadFilter()
    body.type = 'lowpass'
    body.frequency.value = 2700 * vary(.18)
    source.connect(body).connect(this.envelope(t, 2.45, level, -.26, .002, 1.9))
    source.start(t)
  }

  private flute(t: number, degree: number, duration: number) {
    const f = hz(degree) * vary(.003)
    const voice = this.ctx.createOscillator()
    voice.setPeriodicWave(this.bamboo)
    voice.frequency.setValueAtTime(f * .972, t)
    voice.frequency.exponentialRampToValueAtTime(f, t + .075)
    // Delayed vibrato leaves the ornaments clean.
    const vibrato = this.ctx.createOscillator()
    const depth = this.ctx.createGain()
    vibrato.frequency.value = 5.1 * vary(.06)
    depth.gain.setValueAtTime(0, t)
    depth.gain.linearRampToValueAtTime(14, t + .56)
    vibrato.connect(depth).connect(voice.detune)
    voice.connect(this.envelope(t, duration + .23, .052 * vary(.1), .23, .074, duration))
    this.air(t, f * 3, f * 5, duration + .12, .035, .24, .036, duration)
    for (const osc of [voice, vibrato]) {
      osc.start(t)
      osc.stop(t + duration + .23)
    }
  }

  private drum(t: number, pitch: number, level: number) {
    const f = pitch * vary(.025)
    this.tone(t, f * 1.7, f, 1.48, level)
    this.tone(t, f * 1.92, f * 1.59, .92, level * .54)
    this.tone(t, f * 2.43, f * 2.15, .7, level * .32)
    this.air(t, 670, 220, .19, level * 1.7, -.07, .002)
  }

  private bronze(t: number, pitch: number, level: number, length: number, pan: number) {
    for (const [i, ratio] of [1, 1.023, 1.48, 2.39, 3.78, 5.22].entries()) {
      const f = pitch * ratio
      this.tone(t, f * .984, f, length / (1 + i * .24), level / (1 + i * .58), pan, length * .014)
    }
    this.air(t, pitch * 6, pitch * 3, length * .28, level * 1.3, pan)
  }

  private forest(t: number, bar: number) {
    const side = bar % 2 ? -.73 : .73
    this.air(t, 280, 660, 5.8, .073 * vary(.2), side, 1.3, 3.4)
    this.air(t + .4, 3900, 1650, 4.6, .012 * vary(.3), -side, .8, 2.8)
    if (bar % 5 === 1 || bar % 5 === 3) {
      const f = 2250 * vary(.24), call = t + Math.random() * 1.8
      this.tone(call, f * .78, f, .24, .008, side, .062)
      this.tone(call + .21, f, f * .67, .32, .007, side, .055)
    }
  }

  pulse(t: number, step: number, interval: number, phase: number) {
    const bar = Math.floor(step / 16), pulse = step % 16
    const i = pulse + Math.floor(pulse / 4) // skip beat separators
    const [root, hand, breath] = score[bar % score.length]
    const stroke = rhythms[phase - 1][bar % 4][i]
    if (!pulse) {
      this.forest(t, bar)
      this.pluck(t, root, .33)
    }
    if (stroke !== '.') {
      const level = stroke === 'D' ? .10 : stroke === 'd' ? .065 : .048
      this.drum(t, stroke === 'h' ? 108 : 61, level * vary(.12))
    }
    const touch = t + .014 * vary(.85)
    if (hand[i] !== '.') {
      this.pluck(touch, Number(hand[i]) - 2, .31 * vary(.18), pulse === 8 && bar % 3 === 2)
    } else if (phase > 1 && (pulse === 10 || (phase === 3 && pulse === 6))) {
      this.pluck(touch, root + (pulse === 10 ? 3 : 5), .24)
    }
    if (breath[i] !== '-' && breath[i] !== '.') {
      const sustain = breath.slice(i + 1).replaceAll(' ', '').match(/^-*/)?.[0].length ?? 0
      this.flute(touch, Number(breath[i]), interval * (1 + sustain) - .025)
    }
  }

  threshold(t: number, phase: number) {
    this.bronze(t, phase === 2 ? 147 : 220, .105, 3.3, .12)
    for (let i = 0; i < phase; i++) this.drum(t + .18 + i * .11, 94 - i * 12, .095)
  }

  coda(result: string) {
    this.open(.14) // let the last contact sound through the cadence
    const t = this.ctx.currentTime + .22
    this.drum(t, 56, .15)
    if (result === 'victory') {
      this.bronze(t, 147, .08, 3.4, .07)
      ;[-5, -2, 0, 2, 3, 5].forEach((n, i) => this.pluck(t + i * .103, n, .43))
      this.flute(t + .58, 3, .45)
      this.flute(t + 1.03, 5, 1.18)
    } else {
      this.bronze(t, 110, .078, 3, -.06)
      this.pluck(t + .34, -2, .44)
      this.pluck(t + .93, result === 'draw' ? -1 : -5, .5)
    }
  }

  foley(event: string, boss: boolean, action: string) {
    const t = this.ctx.currentTime, pan = boss ? .14 : -.14
    const f = vary(.1) * (boss ? .84 : 1)
    switch (event) {
      case 'movement':
        this.air(t, 380 * f, 145, .16, .43, pan)
        this.air(t + .024, 3400 * f, 1160, .19, .094, pan, .018)
        this.tone(t, 137 * f, 81 * f, .16, .068, pan)
        break
      case 'landing': {
        const weight = action === 'down' || action === 'thrown' ? 1.28 : 1
        this.tone(t, 128 * f, 59 * f, .51, .23 * weight, pan)
        this.air(t, 570, 142, .41, .89 * weight, pan, .003)
        this.air(t + .03, 4100, 680, .37, .23, pan, .023)
        break
      }
      case 'jump':
      case 'dash':
      case 'release':
        this.air(t, 245, event === 'jump' ? 1830 : 960, .37, .42, pan, .05)
        this.air(t, 2900, 640, .25, .12, -pan, .016)
        break
      case 'warning':
        if (action === 'rush') {
          for (const d of [0, .15, .25]) this.drum(t + d, 135, .105)
        } else if (action === 'grab') {
          this.air(t, 1500, 330, .39, .49, pan, .044)
          for (const d of [0, .11]) this.tone(t + d, 580, 425, .15, .11, pan)
        } else if (action === 'spin') {
          this.bronze(t, 345, .072, 1.02, pan)
          this.air(t, 440, 2600, .65, .24, pan, .26)
        } else {
          this.air(t, 760, 2400, .5, .27, pan, .09)
          this.bronze(t, 516, .063, .77, pan)
        }
        break
      case 'attack': {
        const spins = action === 'spin' || action === 'burst'
        const heavy = boss || action === 'strike4' || action === 'shoulder'
        const pitch = (heavy ? 780 : 1340) * f
        this.air(t, pitch, 167, heavy ? .47 : .32, .53, pan, .028)
        this.air(t, 3200 * f, 740, .21, .13, -pan, .019)
        if (spins) {
          this.air(t + .105, 1990, 330, .37, .43, -pan, .05)
          this.air(t + .23, 540, 1520, .41, .36, pan, .04)
        }
        break
      }
      case 'grab':
        this.air(t, 1210, 280, .3, .54, pan)
        this.tone(t, 170, 94, .18, .145, pan)
        break
      case 'hit':
        this.tone(t, 172 * f, 56 * f, .42, .3, pan)
        this.air(t, 630, 145, .32, .89, pan, .002)
        this.air(t, 3800 * f, 1070, .23, .36, pan, .002)
        this.bronze(t + .01, (boss ? 490 : 312) * f, .086, .42, pan)
        break
      case 'block':
        this.air(t, 4400, 1310, .21, .47, pan, .002)
        this.bronze(t, 811 * f, .132, 1.43, pan)
        break
    }
  }
}
