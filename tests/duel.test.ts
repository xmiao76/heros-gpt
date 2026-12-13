import test from 'node:test'
import assert from 'node:assert/strict'
import { Duel, type Input } from '../src/duel.ts'
import { attacks, timings, type Action } from '../src/moves.ts'
import { practiced } from './policy.ts'

const none: Input = { x: 0, y: 0, j: false, k: false, tapX: 0 }
function step(d: Duel, input: Partial<Input> = {}, count = 1) {
  for (let i = 0; i < count; ++i) d.step({ ...none, ...input })
}

function until(d: Duel, when: () => boolean, limit = 150) {
  for (let i = 0; i < limit && !when(); i++) step(d)
  assert.ok(when(), `timeout on tick ${d.ticks}: ${d.player.action}, ${d.boss.action}`)
}

test('opening exchange: advance, strike, recover, then sidestep the committed rush in either direction', () => {
  for (const y of [-1, 1, 0]) {
    const d = new Duel()
    step(d, { x: 1 }, 21)
    step(d, { j: true })
    until(d, () => d.boss.hp < d.boss.maxHp)
    assert.equal(d.boss.action, 'hurt')
    assert.equal(d.player.age, timings.strike1.contact)
    assert.ok(d.events.some(e => e.type === 'hit' && e.fighter === 'boss'))
    until(d, () => d.boss.action === 'rush')
    assert.equal(d.player.action, 'idle')
    assert.ok(d.events.some(e => e.type === 'warning' && e.action === 'rush'))
    const line = d.boss.y
    step(d, { y }, timings.rush.contact + 20)
    assert.equal(d.boss.y, line)
    assert.equal(d.player.hp < d.player.maxHp, !y)
  }
})

function close(action: Action = 'idle', distance = 150) {
  const d = new Duel()
  d.boss.x = d.player.x + distance
  d.boss.action = action
  return d
}

test('stepping across lanes resolves an overlap gradually, even next to the wall', () => {
  for (const x of [166, 640, 1114]) {
    const d = close('guard', 0)
    d.player.x = d.boss.x = x
    d.player.y -= 35
    for (let t = 0; t < 15; t++) {
      const prior = [d.player.x, d.boss.x]
      step(d, { y: t ? 0 : 1 })
      assert.ok(Math.abs(d.player.x - prior[0]) <= 8)
      assert.ok(Math.abs(d.boss.x - prior[1]) <= 8)
    }
    assert.equal(Math.abs(d.player.x - d.boss.x), 112)
  }
})

function event(d: Duel, type: string) {
  return d.events.some(e => e.type === type)
}

test('horizontal facing and double-tap dash are symmetric; shoulder connects only once', () => {
  for (const x of [-1, 1]) {
    const d = new Duel()
    d.player.x = 620
    d.boss.x = 620 + 330 * x
    step(d, { x, tapX: x })
    assert.equal(d.player.face, x)
    step(d, {}, 7)
    step(d, { x, tapX: x })
    assert.equal(d.player.action, 'dash')
    assert.ok(event(d, 'dash'))
    step(d, {}, 4)
    step(d, { j: true })
    assert.equal(d.player.action, 'shoulder')
    until(d, () => event(d, 'hit'))
    assert.ok(d.player.age >= timings.shoulder.contact && d.player.age <= timings.shoulder.end)
    assert.equal(d.boss.action, 'down')
    step(d, {}, 24)
    assert.equal(d.boss.maxHp - d.boss.hp, attacks.shoulder!.damage)
  }
})

test('old taps, opposite taps and input cleared on pause cannot start a dash or chord', () => {
  for (const change of ['delay', 'opposite', 'pause']) {
    const d = new Duel()
    step(d, { x: 1, tapX: 1 })
    if (change === 'pause') d.clearInput()
    if (change === 'delay') step(d, {}, 20)
    const x = change === 'opposite' ? -1 : 1
    step(d, { x, tapX: x })
    assert.equal(d.player.action, 'idle')
  }
  const d = new Duel()
  step(d, { k: true })
  d.clearInput()
  step(d, { j: true })
  assert.notEqual(d.player.action, 'burst')
})

test('only confirmed contacts link; the fourth hit knocks down, then both fighters can recover', () => {
  const d = close()
  let damage = 0
  for (const [i, action] of (['strike1', 'strike2', 'strike3', 'strike4'] as const).entries()) {
    step(d, { j: true })
    assert.equal(d.player.action, action)
    step(d, {}, timings[action].contact - 1)
    assert.equal(d.boss.maxHp - d.boss.hp, damage)
    step(d)
    damage += attacks[action]!.damage
    assert.equal(d.boss.maxHp - d.boss.hp, damage)
    assert.equal(d.combo, i + 1)
    assert.equal(d.boss.action, i < 3 ? 'hurt' : 'down')
    step(d, {}, 20 - d.player.age)
  }
  until(d, () => d.boss.action === 'idle')
  assert.equal(d.player.action, 'idle')
  assert.equal(d.combo, 0)
  assert.equal(d.bestCombo, 4)
  assert.ok(d.boss.protected)
  step(d, { j: true })
  step(d, {}, timings.strike1.end)
  assert.equal(d.boss.maxHp - d.boss.hp, damage)
  step(d, {}, 13)
  assert.ok(!d.boss.protected)
})

test('buffered J stays a single edge; misses and blocks break the chain', () => {
  for (const reason of ['miss', 'block']) {
    const d = close()
    step(d, { j: true })
    step(d, {}, timings.strike1.contact)
    step(d, { j: true })
    until(d, () => d.player.action === 'strike2')
    if (reason === 'miss') d.boss.y += 90
    else Object.assign(d.boss, { action: 'guard', age: 0 })
    step(d, {}, timings.strike2.contact)
    assert.equal(event(d, 'block'), reason === 'block')
    step(d, {}, timings.strike2.end - timings.strike2.contact)
    assert.equal(d.boss.maxHp - d.boss.hp, attacks.strike1!.damage)
    assert.equal(d.combo, 0)
    until(d, () => d.player.action === 'idle')
    step(d, { j: true })
    assert.equal(d.player.action, 'strike1')
  }
})

test('chord takes priority in either order; burst protection expires before recovery', () => {
  for (const first of [{ j: true }, { k: true }, { j: true, k: true }]) {
    const d = close('swing')
    d.boss.age = timings.swing.contact - 8
    step(d, first)
    if (!first.j || !first.k) {
      step(d, {}, 2)
      step(d, { j: !first.j, k: !first.k })
    }
    assert.equal(d.player.action, 'burst')
    assert.equal(d.player.z, 0)
    assert.ok(d.player.protected)
    step(d, {}, timings.burst.end)
    assert.ok(!d.player.protected)
    assert.equal(d.player.hp, 95)
    assert.equal(d.boss.maxHp - d.boss.hp, attacks.burst!.damage)
  }
})

test('burst charges once on hit only; cannot self-KO or charge on a guard/whiff', () => {
  for (const [reason, hp, remaining] of [['guard', 52, 52], ['miss', 67, 67], ['hit', 5, 1], ['hit', 1, 1]] as const) {
    const d = close(reason === 'guard' ? 'guard' : 'idle', reason === 'miss' ? 399 : 185)
    d.player.hp = hp
    step(d, { j: true, k: true })
    let blocks = 0
    for (let i = 1; i <= timings.burst.end; ++i) {
      step(d)
      if (event(d, 'block')) blocks++
      if (i < timings.burst.contact) assert.equal(d.player.hp, hp)
    }
    assert.equal(blocks, Number(reason === 'guard'))
    assert.equal(d.player.hp, remaining)
    assert.equal(d.boss.maxHp - d.boss.hp, reason === 'hit' ? attacks.burst!.damage : 0)
  }
})

test('moving and stationary jump kicks inherit one airborne arc, one hit and one landing', () => {
  for (const x of [0, 1]) {
    const d = close('idle', x ? 276 : 178)
    const origin = d.player.x
    step(d, { k: true, x })
    step(d, {}, 8)
    assert.ok(d.player.z > 0)
    step(d, { j: true })
    assert.equal(d.player.action, 'kick')
    step(d, {}, timings.kick.contact)
    assert.ok(event(d, 'hit'))
    assert.equal(d.player.x > origin, x === 1)
    until(d, () => event(d, 'landing'))
    assert.equal(d.ticks, timings.jump.landing + 1)
    assert.equal(d.player.z, 0)
    assert.equal(d.boss.maxHp - d.boss.hp, attacks.kick!.damage)
    step(d)
    assert.ok(!event(d, 'landing'))
  }
})

test('ground lane and jump height independently exclude contacts; no repeat damage on long windows', () => {
  for (const action of ['rush', 'spin', 'swing'] as const) {
    const { contact, end } = timings[action]
    for (const response of ['jump', 'step', 'stand']) {
      const d = close(action)
      d.boss.age = contact - 18
      if (response === 'step') d.player.y += 100
      step(d, { k: response === 'jump' })
      step(d, {}, 16)
      assert.equal(d.player.hp, d.player.maxHp)
      step(d)
      assert.equal(d.player.hp < d.player.maxHp, response === 'stand' || (action === 'spin' && response === 'jump'))
      step(d, {}, end - contact)
      const expected = response === 'step' || (response === 'jump' && action === 'swing') ? 0 : attacks[action]!.damage
      // A missed rush passes underneath and is still facing the original way.
      if (response !== 'jump' || action !== 'rush') assert.equal(d.player.maxHp - d.player.hp, expected)
      else assert.equal(d.player.hp, d.player.maxHp)
    }
  }
})

test('all four boss tells allow ten ticks of reaction time and a depth escape from every corner', () => {
  for (const action of ['rush', 'spin', 'swing', 'grab'] as const) {
    for (const x of [166, 1114]) for (const y of [387, 630]) {
      const d = close(action)
      const inward = y === 387 ? 1 : -1
      const face = x === 166 ? -1 : 1
      Object.assign(d.player, { x, y })
      Object.assign(d.boss, { face, x: x - face * 125, y: y + inward * (action === 'grab' ? 14 : 30) })
      const lane = d.boss.y
      step(d, {}, 10)
      step(d, { y: inward }, timings[action].end - 10)
      assert.equal(d.boss.y, lane)
      assert.equal(d.boss.face, face)
      assert.equal(d.player.hp, d.player.maxHp, `${action} ${x},${y}`)
      assert.equal(d.player.action, 'idle')
    }
  }
})

test('grab requires a vulnerable grounded target and stays punishable on a miss', () => {
  for (const response of ['step', 'jump', 'protected']) {
    const d = close('grab', 125)
    if (response === 'protected') d.player.wake = 40
    if (response === 'jump') step(d, { k: true })
    step(d, { x: response === 'step' ? -1 : 0 }, timings.grab.end)
    assert.equal(d.boss.action, 'grab')
    assert.equal(d.player.hp, d.player.maxHp)
    if (response === 'step') {
      step(d, { x: 1 }, 15)
      step(d, { j: true })
      step(d, {}, timings.strike1.contact)
      assert.equal(d.boss.action, 'hurt')
    }
  }
})

test('synchronized grab, release and landing damage once, with wake-up protection even at the wall', () => {
  for (const x of [166, 455, 1114]) {
    const d = close('grab')
    const p = d.player, b = d.boss
    p.x = x
    b.face = x === 1114 ? 1 : -1
    b.x = x - b.face * 122
    step(d, {}, timings.grab.contact)
    assert.equal(b.action, 'throw')
    assert.equal(p.action, 'grabbed')
    assert.ok(event(d, 'grab'))
    for (let i = 1; i < timings.throw.landing; i++) {
      step(d, { x: 1, j: true, k: true })
      assert.equal(b.age, i)
      assert.equal(p.action, i < timings.throw.release ? 'grabbed' : 'thrown')
      assert.equal(event(d, 'release'), i === timings.throw.release)
      assert.ok(p.z > 0 && p.x >= 166 && p.x <= 1114)
      assert.equal(p.hp, p.maxHp)
    }
    step(d)
    assert.equal(b.age, timings.throw.landing)
    assert.ok(event(d, 'landing') && event(d, 'hit'))
    assert.equal(p.z, 0)
    assert.equal(p.age, timings.down.landing)
    assert.equal(p.action, 'down')
    assert.equal(p.maxHp - p.hp, attacks.grab!.damage)
    until(d, () => p.action === 'idle')
    assert.ok(p.protected)
    assert.equal(p.maxHp - p.hp, attacks.grab!.damage)
  }
})

test('phase boundaries fire exactly once, on reaching 60% and 30%, without restarting moves', () => {
  const d = close('swing')
  for (const threshold of [0.6, 0.3]) {
    d.boss.hp = d.boss.maxHp * threshold + 1
    step(d)
    assert.equal(event(d, 'phase'), false)
    const age = d.boss.age
    d.boss.hp--
    step(d)
    assert.equal(d.phase, threshold === 0.6 ? 2 : 3)
    assert.equal(d.events.filter(e => e.type === 'phase').length, 1)
    assert.equal(d.boss.action, 'swing')
    assert.equal(d.boss.age, age + 1)
    step(d)
    assert.equal(event(d, 'phase'), false)
  }
})

test('same-tick trades can win, lose or draw; terminal states do not advance or emit attacks', () => {
  for (const result of ['win', 'loss', 'draw']) {
    const d = close('swing')
    d.boss.age = timings.swing.contact - 1
    d.player.action = 'strike1'
    d.player.age = timings.strike1.contact - 1
    if (result !== 'win') d.player.hp = 1
    if (result !== 'loss') d.boss.hp = 1
    step(d)
    assert.equal(d.result, result)
    assert.equal(d.events.filter(e => e.type === 'hit').length, 2)
    assert.equal(d.player.action, result === 'win' ? 'victory' : 'defeat')
    assert.equal(d.boss.action, result === 'loss' ? 'victory' : 'defeat')
    const state = [{ ...d.player }, { ...d.boss }]
    step(d, { x: 1, j: true, k: true }, 60)
    assert.equal(d.ticks, 1)
    assert.deepEqual(d.events, [])
    assert.deepEqual([d.player, d.boss], state)
  }
})

test('practiced input replay wins in 90–150 seconds; each phase uses its repertoire without triples', () => {
  const d = new Duel(), replay = new Duel()
  const decisions: string[] = []
  let x = 0, phases = 0
  const byPhase = [new Set<string>(), new Set<string>(), new Set<string>()]
  while (!d.result && d.ticks < 60 * 150) {
    const input = practiced(d, x)
    x = input.x
    d.step(input)
    replay.step(input)
    if (event(d, 'phase')) phases++
    if (d.boss.age === 0 && (d.boss.action === 'guard' || event(d, 'warning'))) {
      const action = d.boss.action
      assert.ok(decisions.at(-1) !== action || decisions.at(-2) !== action)
      decisions.push(action)
      byPhase[d.phase - 1].add(action)
    }
    if (!(d.ticks % 60)) assert.deepEqual(replay, d)
  }
  assert.deepEqual(replay, d)
  assert.equal(d.result, 'win')
  assert.ok(d.ticks >= 60 * 90 && d.ticks <= 60 * 150)
  assert.equal(phases, 2)
  assert.equal(d.bestCombo, 4)
  const base = ['rush', 'swing', 'guard']
  assert.deepEqual(byPhase, [new Set(base), new Set([...base, 'grab']), new Set([...base, 'grab', 'spin'])])
})

test('inaction loses; repeated new duels reset all state and input history', () => {
  for (let retry = 0; retry < 3; retry++) {
    const d = new Duel()
    assert.equal(d.ticks + d.combo + d.bestCombo, 0)
    assert.equal(d.player.hp, d.player.maxHp)
    assert.equal(d.boss.hp, d.boss.maxHp)
    assert.equal(d.phase, 1)
    assert.equal(d.result, null)
    step(d, { tapX: 1, x: 1 })
    assert.equal(d.player.action, 'idle')
    until(d, () => d.result !== null, 60 * 60)
    assert.equal(d.result, 'loss')
  }
})
