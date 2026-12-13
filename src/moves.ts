// One simulation tick is 1/60 s. Ages and marker frames start at zero.
// Contact and end are both inclusive. Omit end for a single-frame marker.
export type Timing = {
  duration: number
  contact?: number
  end?: number
  release?: number
  landing?: number
}

export const timings = {
  idle: { duration: 60 },
  hurt: { duration: 27 },
  down: { duration: 69, landing: 15 },
  victory: { duration: 90 },
  defeat: { duration: 90 },
  strike1: { duration: 27, contact: 8, end: 11 },
  strike2: { duration: 28, contact: 9, end: 12 },
  strike3: { duration: 31, contact: 11, end: 14 },
  strike4: { duration: 44, contact: 15, end: 19 },
  dash: { duration: 19 },
  shoulder: { duration: 38, contact: 7, end: 18 },
  jump: { duration: 49, landing: 43 },
  kick: { duration: 30, contact: 6, end: 15 },
  burst: { duration: 56, contact: 8, end: 25 },
  grabbed: { duration: 20 },
  thrown: { duration: 28, landing: 28 },
  swing: { duration: 83, contact: 37, end: 44 },
  guard: { duration: 40 },
  rush: { duration: 107, contact: 33, end: 64 },
  grab: { duration: 86, contact: 26, end: 29 },
  throw: { duration: 82, release: 20, landing: 48 },
  spin: { duration: 120, contact: 46, end: 61 },
} satisfies Record<string, Timing>

export type Action = keyof typeof timings
export type Strike = 'strike1' | 'strike2' | 'strike3' | 'strike4'

export type Attack = {
  damage: number
  reach: number
  depth: number
  height: number
  around?: boolean
  down?: boolean
  next?: Strike
}

// Arena pixels, measured from feet to feet. Depth is a lane on the ground,
// independent of how high the target has jumped above that lane.
export const attacks: Partial<Record<Action, Attack>> = {
  strike1: { damage: 6, reach: 225, depth: 50, height: 115, next: 'strike2' },
  strike2: { damage: 7, reach: 230, depth: 54, height: 115, next: 'strike3' },
  strike3: { damage: 8, reach: 236, depth: 54, height: 115, next: 'strike4' },
  strike4: { damage: 13, reach: 248, depth: 60, height: 115, down: true },
  shoulder: { damage: 11, reach: 151, depth: 45, height: 75, down: true },
  kick: { damage: 10, reach: 208, depth: 49, height: 120 },
  burst: { damage: 14, reach: 227, depth: 69, height: 110, around: true, down: true },
  swing: { damage: 11, reach: 247, depth: 62, height: 93 },
  rush: { damage: 15, reach: 164, depth: 44, height: 75, down: true },
  grab: { damage: 19, reach: 159, depth: 40, height: 0 },
  spin: { damage: 17, reach: 255, depth: 86, height: 150, around: true, down: true },
}
